import { ApiClientError, getAccessToken, getApiBaseUrl, httpClient } from '../api/httpClient.js';

export const assistantService = {
  async getStatus(signal) {
    const res = await httpClient.get('/assistant/status', { signal });
    return res.data.data;
  },

  async listConversations({ page = 1, limit = 30, screeningSessionId = '' } = {}, signal) {
    const params = { page, limit };
    if (screeningSessionId) params.screeningSessionId = screeningSessionId;
    const res = await httpClient.get('/assistant/conversations', { params, signal });
    return {
      items: res.data.data || [],
      pagination: res.data.meta?.pagination || {
        page,
        limit,
        total: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    };
  },

  async createConversation({ title, screeningSessionId = null, audience = 'clinician' } = {}) {
    const payload = { audience };
    if (title) payload.title = title;
    if (screeningSessionId) payload.screeningSessionId = screeningSessionId;
    const res = await httpClient.post('/assistant/conversations', payload);
    return res.data.data;
  },

  async getConversation(conversationId, signal) {
    const res = await httpClient.get(`/assistant/conversations/${conversationId}`, { signal });
    return res.data.data;
  },

  async deleteConversation(conversationId) {
    const res = await httpClient.delete(`/assistant/conversations/${conversationId}`);
    return res.data.data;
  },

  async sendMessage(conversationId, content, signal) {
    const res = await httpClient.post(
      `/assistant/conversations/${conversationId}/messages`,
      { content, stream: false },
      { timeout: 120000, signal }
    );
    return res.data.data;
  },

  /**
   * Sends a message using Server-Sent Events (SSE) for progressive streaming.
   * Reuses the existing backend URL and AuthContext Bearer token.
   */
  async streamMessage(
    conversationId,
    content,
    { signal, onUserMessage, onDelta, onDone, onError } = {}
  ) {
    const token = getAccessToken();
    if (!token) {
      throw new ApiClientError('Authentication required to use the AI Assistant.', {
        status: 401,
        code: 'UNAUTHORIZED',
      });
    }

    const url = `${getApiBaseUrl()}/assistant/conversations/${conversationId}/messages?stream=true`;
    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ content, stream: true }),
        signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw new ApiClientError('Generation stopped.', { status: 0, code: 'REQUEST_CANCELLED' });
      }
      throw new ApiClientError('Unable to reach backend AI assistant endpoint.', {
        status: 0,
        code: 'NETWORK_ERROR',
      });
    }

    if (!response.ok) {
      const errJson = await response.json().catch(() => null);
      throw new ApiClientError(
        errJson?.error?.message || `AI request failed (HTTP ${response.status})`,
        {
          status: response.status,
          code: errJson?.error?.code || `HTTP_${response.status}`,
          details: errJson?.error?.details || null,
        }
      );
    }

    if (!response.body) {
      throw new ApiClientError('Streaming response body unavailable.', {
        status: 502,
        code: 'STREAM_UNAVAILABLE',
      });
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let currentEvent = 'message';
    let finalPayload = null;
    let streamError = null;

    const dispatchBlock = (block) => {
      const lines = block.split(/\r?\n/);
      let eventName = 'message';
      const dataLines = [];
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (!dataLines.length) return;
      let parsed;
      try {
        parsed = JSON.parse(dataLines.join('\n'));
      } catch {
        return;
      }

      currentEvent = eventName;
      if (currentEvent === 'user_message' && onUserMessage) {
        onUserMessage(parsed.message);
      } else if (currentEvent === 'delta' && onDelta) {
        onDelta(parsed.content || '');
      } else if (currentEvent === 'done') {
        finalPayload = parsed;
        if (onDone) onDone(parsed);
      } else if (currentEvent === 'error') {
        streamError = new ApiClientError(parsed.message || 'AI generation failed.', {
          status: parsed.statusCode || 500,
          code: parsed.code || 'LLM_ERROR',
        });
        if (onError) onError(streamError);
      }
    };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundaryIdx = buffer.indexOf('\n\n');
        while (boundaryIdx !== -1) {
          const block = buffer.slice(0, boundaryIdx).trim();
          buffer = buffer.slice(boundaryIdx + 2);
          if (block) dispatchBlock(block);
          boundaryIdx = buffer.indexOf('\n\n');
        }
      }
      if (buffer.trim()) {
        dispatchBlock(buffer.trim());
      }
    } finally {
      reader.releaseLock();
    }

    if (streamError) {
      throw streamError;
    }

    return finalPayload;
  },
};
