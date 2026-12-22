import { z } from 'zod';
import { getAiConfig } from '../../config/ai.config.js';
import { SAFETY_DISCLAIMERS } from '../../constants/clinical.js';
import { ExternalServiceError, ServiceUnavailableError } from '../../utils/errors.js';

const ragEvidenceItemSchema = z.object({
  documentId: z.string().nullable().optional(),
  sourceTitle: z.string().min(1),
  sourceUrl: z.string().nullable().optional(),
  citationText: z.string().nullable().optional(),
  excerpt: z.string().min(1),
  relevanceScore: z.number().min(0).max(1).nullable().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const ragResponseSchema = z.object({
  results: z.array(ragEvidenceItemSchema),
  providerVersion: z.string().optional(),
});

/**
 * Reports RetinaRAG availability without fabricating documents.
 */
export async function getRagStatus() {
  const { rag, timeoutMs } = getAiConfig();
  if (!rag.enabled) {
    return {
      enabled: false,
      available: false,
      provider: 'RetinaRAG',
      status: 'disabled',
      message: 'RetinaRAG integration is disabled by default (RAG_ENABLED=false).',
    };
  }

  if (!rag.apiUrl) {
    return {
      enabled: true,
      available: false,
      provider: 'RetinaRAG',
      status: 'misconfigured',
      message: 'RAG_ENABLED=true but RAG_API_URL is not configured.',
    };
  }

  try {
    const headers = {};
    if (rag.apiKey) headers['Authorization'] = `Bearer ${rag.apiKey}`;
    const res = await fetch(`${rag.apiUrl}/health`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(Math.min(timeoutMs, 5000)),
    });
    return {
      enabled: true,
      available: res.ok,
      provider: 'RetinaRAG',
      status: res.ok ? 'available' : 'unavailable',
      httpStatus: res.status,
    };
  } catch (err) {
    return {
      enabled: true,
      available: false,
      provider: 'RetinaRAG',
      status: 'unavailable',
      error: err.message,
    };
  }
}

/**
 * Queries the external RetinaRAG API when explicitly enabled.
 * Throws ServiceUnavailableError if disabled or unreachable (used by /api/v1/rag/query).
 */
export async function queryRetinaRag({ query, topK = null, filters = {} }) {
  const { rag, timeoutMs } = getAiConfig();

  if (!rag.enabled) {
    throw new ServiceUnavailableError(
      'RetinaRAG integration is disabled (RAG_ENABLED=false). Configure RAG_ENABLED=true and RAG_API_URL when RetinaRAG is deployed.',
      'RAG_DISABLED'
    );
  }

  if (!rag.apiUrl) {
    throw new ServiceUnavailableError('RetinaRAG endpoint URL is not configured.', 'RAG_NOT_CONFIGURED');
  }

  const headers = {
    'Content-Type': 'application/json',
  };
  if (rag.apiKey) {
    headers['Authorization'] = `Bearer ${rag.apiKey}`;
  }

  let response;
  try {
    response = await fetch(`${rag.apiUrl}/query`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        query,
        top_k: topK || rag.topK,
        filters,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new ServiceUnavailableError(
      `RetinaRAG service is unreachable: ${err.message}`,
      'RAG_UNREACHABLE'
    );
  }

  if (!response.ok) {
    throw new ExternalServiceError(
      `RetinaRAG returned HTTP ${response.status}`,
      'RAG_PROVIDER_ERROR'
    );
  }

  const payload = await response.json().catch(() => null);
  const parsed = ragResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ExternalServiceError(
      'RetinaRAG returned an unexpected response structure',
      'RAG_SCHEMA_INVALID',
      parsed.error.issues
    );
  }

  return parsed.data;
}

/**
 * Used by the AI Analysis orchestration service: retrieves evidence only when RAG is enabled
 * and online; otherwise returns an empty list cleanly without fabricating documents.
 */
export async function retrieveEvidenceIfEnabled({ query, topK = null, filters = {} }) {
  const { rag } = getAiConfig();
  if (!rag.enabled) {
    return {
      ragStatus: 'disabled',
      evidence: [],
      note: 'RetinaRAG is disabled; explanation uses only supplied prediction and clinical context.',
    };
  }

  try {
    const data = await queryRetinaRag({ query, topK, filters });
    return {
      ragStatus: 'used',
      evidence: data.results,
      note: SAFETY_DISCLAIMERS.LLM_EXPLANATION,
    };
  } catch (err) {
    return {
      ragStatus: err.code === 'RAG_UNREACHABLE' ? 'unavailable' : 'error',
      evidence: [],
      note: `RetinaRAG could not be reached (${err.message}); operating strictly with supplied prediction context.`,
    };
  }
}
