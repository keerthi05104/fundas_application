import { z } from 'zod';
import { getAiConfig } from '../../config/ai.config.js';
import { ExternalServiceError, ServiceUnavailableError } from '../../utils/errors.js';

const retinalPredictionResponseSchema = z.object({
  status: z.literal('completed'),
  model_metadata: z.object({
    architecture: z.string(),
    backbone: z.string(),
    input_size: z.number().int().positive(),
    git_repository: z.string(),
    git_ref: z.string(),
    commit_sha: z.string().nullable().optional(),
    checkpoint_filename: z.string().nullable().optional(),
    checkpoint_epoch: z.number().int().nullable().optional(),
    checkpoint_sha256: z.string().nullable().optional(),
    inference_duration_ms: z.number().int().nonnegative().optional(),
  }),
  dr: z.object({
    supported: z.boolean(),
    predicted_grade: z.number().int().min(0).max(4).nullable(),
    predicted_label: z.string().nullable(),
    confidence: z.number().min(0).max(1).nullable(),
    probabilities: z.array(
      z.object({
        class_index: z.number().int().min(0).max(4),
        class_label: z.string(),
        probability: z.number().min(0).max(1),
      })
    ),
    uncertainty: z.object({
      entropy: z.number().min(0),
      normalized_entropy: z.number().min(0).max(1),
      margin_top2: z.number().min(0).max(1),
      max_probability: z.number().min(0).max(1),
    }),
  }),
  glaucoma: z.object({
    supported: z.boolean(),
    probability: z.number().min(0).max(1).nullable(),
    threshold: z.number().min(0).max(1),
    detected: z.boolean().nullable(),
    uncertainty: z.object({
      entropy: z.number().min(0),
      normalized_entropy: z.number().min(0).max(1),
      margin_from_threshold: z.number().min(0).max(1),
    }),
  }),
  gradcam: z
    .object({
      dr_heatmap_png_base64: z.string().nullable().optional(),
      glaucoma_heatmap_png_base64: z.string().nullable().optional(),
      target_layer: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

function buildHeaders(apiKey) {
  const headers = {};
  if (apiKey) {
    headers['X-API-Key'] = apiKey;
  }
  return headers;
}

export async function getRetinalModelHealth() {
  const { retinalModel, timeoutMs } = getAiConfig();
  try {
    const res = await fetch(`${retinalModel.apiUrl}/health`, {
      method: 'GET',
      headers: buildHeaders(retinalModel.apiKey),
      signal: AbortSignal.timeout(Math.min(timeoutMs, 5000)),
    });
    const body = await res.json().catch(() => ({}));
    return {
      reachable: res.ok,
      httpStatus: res.status,
      ...body,
    };
  } catch (err) {
    return {
      reachable: false,
      error: err.message,
    };
  }
}

export async function getRetinalModelStatus() {
  const { retinalModel, timeoutMs } = getAiConfig();
  try {
    const res = await fetch(`${retinalModel.apiUrl}/status`, {
      method: 'GET',
      headers: buildHeaders(retinalModel.apiKey),
      signal: AbortSignal.timeout(Math.min(timeoutMs, 5000)),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        reachable: true,
        ready: false,
        httpStatus: res.status,
        detail: body,
      };
    }
    return {
      reachable: true,
      ...body,
    };
  } catch (err) {
    return {
      reachable: false,
      ready: false,
      configuredUrl: retinalModel.apiUrl,
      error: err.message,
    };
  }
}

/**
 * Calls the external Python retinal inference service to run the actual
 * RetinalMultiTaskModel checkpoint. Never fabricates predictions if unavailable.
 */
export async function runRetinalModelPrediction({
  imageBuffer,
  filename,
  mimeType,
  includeGradcam = true,
  glaucomaThreshold = 0.5,
}) {
  const { retinalModel, timeoutMs } = getAiConfig();

  const formData = new FormData();
  const blob = new Blob([imageBuffer], { type: mimeType });
  formData.append('image', blob, filename || 'fundus.png');
  formData.append('include_gradcam', String(Boolean(includeGradcam)));
  formData.append('glaucoma_threshold', String(glaucomaThreshold));

  let response;
  try {
    response = await fetch(`${retinalModel.apiUrl}/predict`, {
      method: 'POST',
      headers: buildHeaders(retinalModel.apiKey),
      body: formData,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new ServiceUnavailableError(
      `Retinal inference service is unreachable at ${retinalModel.apiUrl}: ${err.message}`,
      'RETINAL_INFERENCE_UNREACHABLE'
    );
  }

  const rawBody = await response.json().catch(() => null);

  if (response.status === 503) {
    throw new ServiceUnavailableError(
      rawBody?.detail || 'Retinal inference service is not ready (checkpoint not loaded)',
      'RETINAL_INFERENCE_NOT_READY',
      rawBody
    );
  }

  if (!response.ok) {
    throw new ExternalServiceError(
      rawBody?.detail || `Retinal inference service returned HTTP ${response.status}`,
      'RETINAL_INFERENCE_ERROR',
      rawBody
    );
  }

  const parsed = retinalPredictionResponseSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ExternalServiceError(
      'Retinal inference service returned an invalid prediction schema',
      'RETINAL_INFERENCE_SCHEMA_INVALID',
      parsed.error.issues
    );
  }

  return parsed.data;
}
