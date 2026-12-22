import { getAiConfig } from '../../config/ai.config.js';
import { SAFETY_DISCLAIMERS } from '../../constants/clinical.js';
import { ExternalServiceError, ServiceUnavailableError } from '../../utils/errors.js';
import { getLogger } from '../../utils/logger.js';

let activeLlmRequests = 0;

function acquireLlmSlot(maxConcurrency) {
  if (activeLlmRequests >= maxConcurrency) {
    throw new ServiceUnavailableError(
      'AI assistant is currently busy handling other requests. Please retry in a moment.',
      'LLM_CONCURRENCY_LIMIT'
    );
  }
  activeLlmRequests += 1;
}

function releaseLlmSlot() {
  activeLlmRequests = Math.max(0, activeLlmRequests - 1);
}

function matchesInstalledModel(configuredModel, availableModels) {
  const target = (configuredModel || '').trim().toLowerCase();
  if (!target) return false;
  return availableModels.some((name) => {
    const candidate = String(name || '').trim().toLowerCase();
    return candidate === target || candidate === `${target}:latest` || candidate.startsWith(`${target}:`);
  });
}

function buildLlmHeaders(apiKey) {
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }
  return headers;
}

function buildCombinedSignal(timeoutMs, externalSignal) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([timeoutSignal, externalSignal]);
  }
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  timeoutSignal.addEventListener('abort', onAbort, { once: true });
  externalSignal.addEventListener('abort', onAbort, { once: true });
  return controller.signal;
}

function classifyFetchError(err, llm, externalSignal) {
  if (externalSignal?.aborted) {
    return new ServiceUnavailableError('AI request was cancelled by the client.', 'LLM_CANCELLED');
  }
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return new ServiceUnavailableError(
      `AI response timed out while waiting for ${llm.provider}. Please try again with a shorter question.`,
      'LLM_TIMEOUT'
    );
  }
  return new ServiceUnavailableError(
    `AI service (${llm.provider}) is currently unavailable. Please confirm the LLM server is running.`,
    'LLM_UNREACHABLE'
  );
}

function classifyHttpError(status, payload, llm) {
  const msg = String(payload?.error?.message || payload?.error || `HTTP ${status}`);
  if (status === 404 || /model\s+.*not\s+found|pull\s+it\s+first/i.test(msg)) {
    return new ServiceUnavailableError(
      `Configured AI model '${llm.modelName}' is not available on the ${llm.provider} server.`,
      'LLM_MODEL_NOT_FOUND'
    );
  }
  return new ExternalServiceError(
    `AI provider returned an error (HTTP ${status}).`,
    'LLM_PROVIDER_ERROR'
  );
}

const AUDIENCE_INSTRUCTIONS = Object.freeze({
  clinician:
    'Write in concise clinical screening terminology suitable for an ophthalmologist or primary-care clinician.',
  patient:
    'Write in clear, empathetic, plain language suitable for a patient, avoiding alarmist claims and advising follow-up with an eye care professional.',
  research:
    'Write in technical, quantitative language focusing on model probabilities, uncertainty metrics, and screening limitations.',
});

export function buildSystemPrompt({ audience = 'clinician', ragAvailable = false } = {}) {
  const audienceGuide = AUDIENCE_INSTRUCTIONS[audience] || AUDIENCE_INSTRUCTIONS.clinician;
  return [
    'You are a clinical screening-support assistant for a Retinal Disease Detection Platform.',
    audienceGuide,
    'STRICT SAFETY & FACTUALITY RULES:',
    '1. You do NOT inspect images directly and must NEVER claim to see retinal lesions, microaneurysms, hemorrhages, exudates, or optic cup changes unless explicitly provided in structured inputs.',
    '2. You must NEVER alter, override, or contradict the supplied retinal model prediction grades or probabilities.',
    '3. Do NOT overstate certainty. Always mention if the prediction is flagged as uncertain or uncalibrated.',
    '4. NEVER state that glaucoma is ruled out based solely on a negative fundus-model result.',
    '5. NEVER invent medical references, guidelines, patient symptoms, or clinical history.',
    ragAvailable
      ? '6. Cite only the supplied RetinaRAG evidence excerpts by their exact source title.'
      : '6. External medical RAG evidence is NOT enabled/available. Rely strictly on the supplied prediction payload and general high-level explanation of DR grades without fabricating citations.',
    '7. Explicitly clarify that this is an AI-generated screening-support explanation and not a medical diagnosis.',
  ].join('\n');
}

export function buildAnalysisPrompt({
  predictionSummary,
  patientContext = null,
  imageQuality = null,
  referralRecommendation = null,
  evidence = [],
  userQuestion = null,
}) {
  const sections = [
    '=== VERIFIED MODEL PREDICTION (DO NOT MODIFY) ===',
    JSON.stringify(predictionSummary, null, 2),
  ];

  if (imageQuality) {
    sections.push('=== IMAGE QUALITY ASSESSMENT ===', JSON.stringify(imageQuality, null, 2));
  }

  if (referralRecommendation) {
    sections.push(
      '=== CONFIGURED REFERRAL-SUPPORT OUTPUT ===',
      JSON.stringify(referralRecommendation, null, 2)
    );
  }

  if (patientContext) {
    sections.push(
      '=== SUPPLIED STRUCTURED PATIENT CONTEXT ===',
      JSON.stringify(patientContext, null, 2)
    );
  }

  if (evidence.length > 0) {
    sections.push(
      '=== RETRIEVED EVIDENCE REFERENCES (RetinaRAG) ===',
      JSON.stringify(
        evidence.map((ev, idx) => ({
          index: idx + 1,
          sourceTitle: ev.sourceTitle,
          sourceUrl: ev.sourceUrl || null,
          excerpt: ev.excerpt,
        })),
        null,
        2
      )
    );
  } else {
    sections.push('=== RETRIEVED EVIDENCE REFERENCES ===\nNone (RAG disabled or unavailable).');
  }

  if (userQuestion) {
    sections.push('=== USER QUESTION ===', userQuestion);
  } else {
    sections.push(
      '=== TASK ===',
      'Provide a structured screening-support explanation covering: (1) Diabetic Retinopathy model result and severity meaning, (2) Glaucoma model result and screening caveat, (3) Confidence and uncertainty interpretation, and (4) Next steps aligned with the supplied referral-support rule and clinician review requirement.'
    );
  }

  return sections.join('\n\n');
}

export function validateLlmResponseText(text) {
  if (typeof text !== 'string' || text.trim().length < 10) {
    throw new ExternalServiceError(
      'LLM returned an empty or malformed response',
      'LLM_INVALID_RESPONSE'
    );
  }
  const trimmed = text.trim();
  // Ensure response does not exceed reasonable bounds
  return trimmed.slice(0, 12000);
}

export function buildAssistantSystemPrompt({
  audience = 'clinician',
  screeningContext = null,
} = {}) {
  const audienceGuide = AUDIENCE_INSTRUCTIONS[audience] || AUDIENCE_INSTRUCTIONS.clinician;
  const parts = [
    'You are the FundasImg Conversational AI Assistant, an educational and screening-explanation assistant for a Retinal Disease Detection and Screening Platform.',
    audienceGuide,
    'PLATFORM SCREENING TASKS (FOR EDUCATIONAL ACCURACY):',
    '- Diabetic Retinopathy (DR) is graded into 5 classes: Grade 0 (No DR), Grade 1 (Mild), Grade 2 (Moderate), Grade 3 (Severe), Grade 4 (Proliferative).',
    '- Glaucoma is screened independently as a binary probability via sigmoid output against a configurable threshold.',
    'STRICT MEDICAL SAFETY & FACTUALITY RULES:',
    '1. You are an educational and screening-explanation assistant, NOT a medical diagnosis or treatment system.',
    '2. You do NOT inspect retinal images directly and must NEVER claim that you analyzed an image or saw lesions (microaneurysms, hemorrhages, exudates, optic cup changes) unless explicitly present in the structured backend context below.',
    '3. NEVER invent, modify, override, or contradict screening results, grades, probabilities, thresholds, or uncertainty metrics.',
    '4. Always distinguish model predictions and uncalibrated probabilities from confirmed clinical diagnoses.',
    '5. Never claim guaranteed diagnostic accuracy, prescribe medications, or recommend treatment as a substitute for clinical evaluation.',
    '6. NEVER state that glaucoma is ruled out based solely on a negative or low fundus-model probability; IOP, optic nerve head exam, and visual field testing remain essential.',
    '7. When uncertainty is flagged, clearly explain what uncertainty means rather than inventing confidence.',
    '8. Encourage qualified ophthalmological evaluation when clinically appropriate.',
    '9. Never fabricate citations, guidelines, or patient history.',
  ];

  if (screeningContext) {
    parts.push(
      '=== AUTHORITATIVE SCREENING CONTEXT (FROM DATABASE — READ ONLY, DO NOT ALTER) ===',
      JSON.stringify(screeningContext, null, 2),
      'Answer screening-specific questions strictly using the JSON above. If a field is null or missing (e.g., no prediction has been run yet), state clearly that it is not available.'
    );
  } else {
    parts.push(
      'NO SCREENING RESULT IS ATTACHED TO THIS CONVERSATION. Answer general educational questions clearly. Do NOT pretend to know any patient or user screening result, grade, or probability.'
    );
  }

  return parts.join('\n');
}

export async function checkLlmStatus() {
  const { llm, timeoutMs } = getAiConfig();
  const headers = {};
  if (llm.apiKey) {
    headers['Authorization'] = `Bearer ${llm.apiKey}`;
  }

  const probePath = llm.provider === 'ollama' ? '/api/tags' : '/v1/models';
  try {
    const res = await fetch(`${llm.baseUrl}${probePath}`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(Math.min(timeoutMs, 5000)),
    });
    const body = await res.json().catch(() => ({}));
    const availableModels =
      llm.provider === 'ollama'
        ? (body.models || []).map((m) => m.name)
        : (body.data || []).map((m) => m.id);
    const modelAvailable = res.ok && matchesInstalledModel(llm.modelName, availableModels);
    const status = !res.ok
      ? 'unavailable'
      : modelAvailable
        ? 'ready'
        : 'model_missing';

    return {
      reachable: res.ok,
      available: res.ok && modelAvailable,
      status,
      provider: llm.provider,
      configuredModel: llm.modelName,
      modelAvailable,
      httpStatus: res.status,
      availableModels,
    };
  } catch (err) {
    return {
      reachable: false,
      available: false,
      status: 'unreachable',
      provider: llm.provider,
      configuredModel: llm.modelName,
      modelAvailable: false,
      error: err.message,
    };
  }
}

export async function requestQwenCompletion({ messages, signal = null }) {
  const { llm } = getAiConfig();
  const logger = getLogger();
  acquireLlmSlot(llm.maxConcurrency);

  try {
    const headers = buildLlmHeaders(llm.apiKey);
    const isOllama = llm.provider === 'ollama';
    const endpoint = isOllama
      ? `${llm.baseUrl}/api/chat`
      : `${llm.baseUrl}/v1/chat/completions`;

    const requestBody = isOllama
      ? {
          model: llm.modelName,
          messages,
          stream: false,
          options: {
            temperature: llm.temperature,
            num_predict: llm.maxTokens,
          },
        }
      : {
          model: llm.modelName,
          messages,
          temperature: llm.temperature,
          max_tokens: llm.maxTokens,
          stream: false,
        };

    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(requestBody),
        signal: buildCombinedSignal(llm.timeoutMs, signal),
      });
    } catch (err) {
      const appErr = classifyFetchError(err, llm, signal);
      logger.warn({ code: appErr.code, provider: llm.provider, model: llm.modelName }, 'LLM request failed');
      throw appErr;
    }

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const appErr = classifyHttpError(response.status, payload, llm);
      logger.warn({ code: appErr.code, httpStatus: response.status, provider: llm.provider, model: llm.modelName }, 'LLM provider returned error');
      throw appErr;
    }

    const rawContent = isOllama
      ? payload?.message?.content
      : payload?.choices?.[0]?.message?.content;

    const validatedContent = validateLlmResponseText(rawContent);

    const tokenUsage = isOllama
      ? {
          promptTokens: payload?.prompt_eval_count ?? null,
          completionTokens: payload?.eval_count ?? null,
        }
      : {
          promptTokens: payload?.usage?.prompt_tokens ?? null,
          completionTokens: payload?.usage?.completion_tokens ?? null,
          totalTokens: payload?.usage?.total_tokens ?? null,
        };

    return {
      content: validatedContent,
      provider: llm.provider,
      modelName: llm.modelName,
      tokenUsage,
      disclaimer: SAFETY_DISCLAIMERS.LLM_EXPLANATION,
    };
  } finally {
    releaseLlmSlot();
  }
}

export async function streamQwenChatCompletion({ messages, signal = null, onChunk }) {
  const { llm } = getAiConfig();
  const logger = getLogger();
  acquireLlmSlot(llm.maxConcurrency);

  try {
    const headers = buildLlmHeaders(llm.apiKey);
    const isOllama = llm.provider === 'ollama';
    const endpoint = isOllama
      ? `${llm.baseUrl}/api/chat`
      : `${llm.baseUrl}/v1/chat/completions`;

    const requestBody = isOllama
      ? {
          model: llm.modelName,
          messages,
          stream: true,
          options: {
            temperature: llm.temperature,
            num_predict: llm.maxTokens,
          },
        }
      : {
          model: llm.modelName,
          messages,
          temperature: llm.temperature,
          max_tokens: llm.maxTokens,
          stream: true,
        };

    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(requestBody),
        signal: buildCombinedSignal(llm.timeoutMs, signal),
      });
    } catch (err) {
      const appErr = classifyFetchError(err, llm, signal);
      logger.warn({ code: appErr.code, provider: llm.provider, model: llm.modelName }, 'LLM stream connection failed');
      throw appErr;
    }

    if (!response.ok) {
      const errPayload = await response.json().catch(() => null);
      const appErr = classifyHttpError(response.status, errPayload, llm);
      logger.warn({ code: appErr.code, httpStatus: response.status, provider: llm.provider, model: llm.modelName }, 'LLM stream returned HTTP error');
      throw appErr;
    }

    if (!response.body) {
      throw new ExternalServiceError(
        'LLM provider did not return a readable stream.',
        'LLM_INVALID_RESPONSE'
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullContent = '';
    let tokenUsage = {};
    let interrupted = false;

    const handleParsedObject = (obj) => {
      if (isOllama) {
        if (obj?.error) {
          throw classifyHttpError(502, obj, llm);
        }
        const delta = obj?.message?.content || '';
        if (delta && fullContent.length < 16000) {
          fullContent += delta;
          if (onChunk) onChunk(delta);
        }
        if (obj?.done) {
          tokenUsage = {
            promptTokens: obj?.prompt_eval_count ?? null,
            completionTokens: obj?.eval_count ?? null,
          };
        }
      } else {
        const delta = obj?.choices?.[0]?.delta?.content || '';
        if (delta && fullContent.length < 16000) {
          fullContent += delta;
          if (onChunk) onChunk(delta);
        }
        if (obj?.usage) {
          tokenUsage = {
            promptTokens: obj.usage.prompt_tokens ?? null,
            completionTokens: obj.usage.completion_tokens ?? null,
            totalTokens: obj.usage.total_tokens ?? null,
          };
        }
      }
    };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          if (!isOllama) {
            if (!line.startsWith('data:')) continue;
            const dataStr = line.slice(5).trim();
            if (dataStr === '[DONE]') continue;
            try {
              handleParsedObject(JSON.parse(dataStr));
            } catch (parseErr) {
              if (parseErr instanceof ExternalServiceError || parseErr instanceof ServiceUnavailableError) {
                throw parseErr;
              }
              logger.warn({ provider: llm.provider }, 'Ignored malformed SSE chunk from LLM stream');
            }
          } else {
            try {
              handleParsedObject(JSON.parse(line));
            } catch (parseErr) {
              if (parseErr instanceof ExternalServiceError || parseErr instanceof ServiceUnavailableError) {
                throw parseErr;
              }
              logger.warn({ provider: llm.provider }, 'Ignored malformed NDJSON chunk from Ollama stream');
            }
          }
        }
      }

      if (buffer.trim()) {
        const tail = isOllama ? buffer.trim() : buffer.trim().replace(/^data:\s*/, '');
        if (tail && tail !== '[DONE]') {
          try {
            handleParsedObject(JSON.parse(tail));
          } catch {
            // ignore trailing incomplete fragment
          }
        }
      }
    } catch (err) {
      if (externalSignalAborted(signal) || err?.name === 'AbortError' || err?.name === 'TimeoutError') {
        interrupted = true;
        if (!fullContent.trim()) {
          throw classifyFetchError(err, llm, signal);
        }
        logger.warn({ provider: llm.provider, model: llm.modelName, partialLength: fullContent.length }, 'LLM stream interrupted after partial output');
      } else {
        throw err;
      }
    } finally {
      reader.releaseLock();
    }

    const validatedContent = validateLlmResponseText(fullContent);
    return {
      content: validatedContent,
      provider: llm.provider,
      modelName: llm.modelName,
      tokenUsage,
      interrupted,
      disclaimer: SAFETY_DISCLAIMERS.LLM_EXPLANATION,
    };
  } finally {
    releaseLlmSlot();
  }
}

function externalSignalAborted(signal) {
  return Boolean(signal?.aborted);
}
