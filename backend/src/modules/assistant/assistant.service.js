import { getAiConfig } from '../../config/ai.config.js';
import { SAFETY_DISCLAIMERS, USER_ROLES } from '../../constants/clinical.js';
import {
  buildAssistantSystemPrompt,
  checkLlmStatus,
  requestQwenCompletion,
  streamQwenChatCompletion,
} from '../../integrations/llm/qwen-llm.client.js';
import { ConflictError } from '../../utils/errors.js';
import { getLogger } from '../../utils/logger.js';
import { getLatestQualityAssessment } from '../images/images.repository.js';
import { listPredictionsByScreening } from '../predictions/predictions.repository.js';
import { getScreeningSessionById } from '../screenings/screenings.repository.js';
import {
  deleteConversationById,
  getConversationById,
  insertConversation,
  insertConversationMessage,
  listConversationMessages,
  listRecentCompletedMessages,
  listUserConversations,
  updateConversationMeta,
} from './assistant.repository.js';

const inFlightConversations = new Set();

function resolveDefaultAudience(roles = [], requestedAudience = 'clinician') {
  const hasClinicalOrResearch = roles.some((r) =>
    [USER_ROLES.CLINICIAN, USER_ROLES.DOCTOR, USER_ROLES.ADMIN, USER_ROLES.RESEARCHER].includes(r)
  );
  if (!hasClinicalOrResearch && roles.includes(USER_ROLES.UNAUTHORIZED_USER)) {
    return 'patient';
  }
  return requestedAudience || 'clinician';
}

function buildConversationTitleFromMessage(content) {
  const normalized = content.replace(/\s+/g, ' ').trim();
  if (!normalized) return 'New Conversation';
  return normalized.length > 64 ? `${normalized.slice(0, 61)}...` : normalized;
}

function trimHistoryToBudget(messages, maxMessages, maxChars) {
  const sliced = messages.slice(-maxMessages);
  const kept = [];
  let charTotal = 0;

  for (let i = sliced.length - 1; i >= 0; i -= 1) {
    const msg = sliced[i];
    const len = (msg.content || '').length;
    if (kept.length > 0 && charTotal + len > maxChars) {
      break;
    }
    kept.push({ role: msg.role, content: msg.content });
    charTotal += len;
  }

  return kept.reverse();
}

/**
 * Fetches authoritative screening context under caller RLS.
 * Strictly strips all patient-identifying information (name, email, phone, DOB, patient code).
 */
export async function buildScreeningContextForAssistant(supabase, screeningSessionId) {
  const screening = await getScreeningSessionById(supabase, screeningSessionId);
  const predictions = await listPredictionsByScreening(supabase, screening.id);

  const enrichedPredictions = await Promise.all(
    (predictions || []).map(async (p) => {
      const qa = p.image_id ? await getLatestQualityAssessment(supabase, p.image_id).catch(() => null) : null;
      const referral = Array.isArray(p.referral_recommendations)
        ? p.referral_recommendations[0] || null
        : null;

      return {
        predictionId: p.id,
        eyeSide: p.eye_side,
        status: p.status,
        predictedAt: p.predicted_at || null,
        modelMetadata: {
          versionTag: p.model_versions?.version_tag || null,
          backbone: p.model_versions?.backbone_name || null,
        },
        diabeticRetinopathy: {
          supported: Boolean(p.dr_supported),
          predictedGrade: p.dr_grade,
          predictedLabel: p.dr_label,
          uncalibratedConfidence: p.dr_confidence !== null ? Number(p.dr_confidence) : null,
          classProbabilities: (p.prediction_probabilities || [])
            .filter((prob) => prob.disease_task === 'diabetic_retinopathy')
            .sort((a, b) => a.class_index - b.class_index)
            .map((prob) => ({
              classIndex: prob.class_index,
              label: prob.class_label,
              probability: Number(prob.probability),
            })),
        },
        glaucoma: {
          supported: Boolean(p.glaucoma_supported),
          detected: p.glaucoma_detected,
          probability: p.glaucoma_probability !== null ? Number(p.glaucoma_probability) : null,
          threshold: p.glaucoma_threshold !== null ? Number(p.glaucoma_threshold) : null,
          caveat: SAFETY_DISCLAIMERS.GLAUCOMA_SCREENING,
        },
        uncertainty: {
          flagged: Boolean(p.uncertain_prediction),
          reason: p.uncertainty_reason || null,
          metrics: (p.prediction_uncertainties || []).map((u) => ({
            task: u.disease_task,
            entropy: u.entropy !== null ? Number(u.entropy) : null,
            normalizedEntropy: u.normalized_entropy !== null ? Number(u.normalized_entropy) : null,
            margin: u.margin_top2 !== null ? Number(u.margin_top2) : null,
            flaggedUncertain: Boolean(u.is_uncertain),
          })),
        },
        imageQuality: qa
          ? {
              grade: qa.quality_grade,
              score: qa.quality_score !== null ? Number(qa.quality_score) : null,
              notes: qa.notes || null,
            }
          : null,
        referralSupport: referral
          ? {
              level: referral.recommendation_level,
              urgency: referral.urgency,
              reasons: referral.reasons || [],
            }
          : null,
      };
    })
  );

  return {
    screeningId: screening.id,
    screeningDate: screening.screening_date,
    screeningType: screening.screening_type,
    screeningStatus: screening.status,
    predictionCount: enrichedPredictions.length,
    predictions: enrichedPredictions,
    note:
      enrichedPredictions.length === 0
        ? 'No retinal model prediction has been completed for this screening session yet.'
        : 'All values above are model-generated screening outputs (not confirmed diagnoses).',
  };
}

export async function getAssistantStatus() {
  const status = await checkLlmStatus();
  return {
    ...status,
    disclaimer: SAFETY_DISCLAIMERS.LLM_EXPLANATION,
  };
}

export async function createConversation(supabase, { userId, userRoles = [], payload }) {
  const { llm } = getAiConfig();
  let screeningSummary = null;

  if (payload.screeningSessionId) {
    // Verifies caller has RLS access to this screening and retrieves authoritative context
    screeningSummary = await buildScreeningContextForAssistant(supabase, payload.screeningSessionId);
  }

  const defaultTitle = payload.screeningSessionId
    ? `Screening Explanation (${payload.screeningSessionId.slice(0, 8)})`
    : 'New Conversation';

  const conversation = await insertConversation(supabase, {
    user_id: userId,
    screening_session_id: payload.screeningSessionId || null,
    title: payload.title || defaultTitle,
    audience: resolveDefaultAudience(userRoles, payload.audience),
    llm_provider: llm.provider,
    llm_model_name: llm.modelName,
    metadata: {
      hasScreeningContext: Boolean(payload.screeningSessionId),
    },
    last_message_at: new Date().toISOString(),
  });

  return {
    conversation,
    messages: [],
    screeningContext: screeningSummary,
  };
}

export async function listConversations(supabase, query) {
  return listUserConversations(supabase, query);
}

export async function getConversationDetail(supabase, conversationId) {
  const conversation = await getConversationById(supabase, conversationId);
  const messages = await listConversationMessages(supabase, conversationId);

  let screeningContext = null;
  if (conversation.screening_session_id) {
    try {
      screeningContext = await buildScreeningContextForAssistant(
        supabase,
        conversation.screening_session_id
      );
    } catch (err) {
      getLogger().warn(
        { conversationId, err: err?.message },
        'Unable to refresh screening context for conversation'
      );
      screeningContext = null;
    }
  }

  return {
    conversation,
    messages,
    screeningContext,
  };
}

export async function deleteConversation(supabase, conversationId) {
  return deleteConversationById(supabase, conversationId);
}

export async function sendConversationMessage(
  supabase,
  { userId, conversationId, content, stream = false, onEvent = null, signal = null }
) {
  if (inFlightConversations.has(conversationId)) {
    throw new ConflictError('A response is already being generated for this conversation.', {
      code: 'ASSISTANT_BUSY',
    });
  }

  const logger = getLogger();
  const { llm } = getAiConfig();
  inFlightConversations.add(conversationId);

  try {
    const conversation = await getConversationById(supabase, conversationId);

    // Retrieve recent completed history BEFORE inserting the current user message
    const recentHistory = await listRecentCompletedMessages(
      supabase,
      conversationId,
      llm.contextMaxMessages
    );

    let screeningContext = null;
    if (conversation.screening_session_id) {
      screeningContext = await buildScreeningContextForAssistant(
        supabase,
        conversation.screening_session_id
      );
    }

    const userMessage = await insertConversationMessage(supabase, {
      conversation_id: conversationId,
      user_id: userId,
      role: 'user',
      content,
      status: 'completed',
      is_ai_generated: false,
    });

    if (onEvent) {
      onEvent('user_message', { message: userMessage });
    }

    const systemPrompt = buildAssistantSystemPrompt({
      audience: conversation.audience,
      screeningContext,
    });
    const historyMessages = trimHistoryToBudget(
      recentHistory,
      llm.contextMaxMessages,
      llm.contextMaxChars
    );

    const promptMessages = [
      { role: 'system', content: systemPrompt },
      ...historyMessages,
      { role: 'user', content },
    ];

    const startedAt = Date.now();
    let completion;
    try {
      completion = stream
        ? await streamQwenChatCompletion({
            messages: promptMessages,
            signal,
            onChunk: (delta) => {
              if (onEvent) onEvent('delta', { content: delta });
            },
          })
        : await requestQwenCompletion({
            messages: promptMessages,
            signal,
          });
    } catch (err) {
      const failureStatus = signal?.aborted ? 'cancelled' : 'failed';
      logger.warn(
        {
          conversationId,
          userId,
          code: err?.code || 'LLM_ERROR',
          status: failureStatus,
          latencyMs: Date.now() - startedAt,
        },
        'Assistant message generation failed'
      );
      await updateConversationMeta(supabase, conversationId, {
        last_message_at: new Date().toISOString(),
      }).catch(() => {});
      throw err;
    }

    const latencyMs = Date.now() - startedAt;
    const assistantMessage = await insertConversationMessage(supabase, {
      conversation_id: conversationId,
      user_id: userId,
      role: 'assistant',
      content: completion.content,
      status: completion.interrupted ? 'cancelled' : 'completed',
      is_ai_generated: true,
      token_usage: completion.tokenUsage || {},
      latency_ms: latencyMs,
    });

    const isDefaultTitle =
      conversation.title === 'New Conversation' ||
      conversation.title.startsWith('Screening Explanation (');

    const updatedConversation = await updateConversationMeta(supabase, conversationId, {
      last_message_at: new Date().toISOString(),
      llm_provider: completion.provider,
      llm_model_name: completion.modelName,
      ...(isDefaultTitle && recentHistory.length === 0
        ? { title: buildConversationTitleFromMessage(content) }
        : {}),
    });

    return {
      conversation: updatedConversation,
      userMessage,
      assistantMessage,
      disclaimer: SAFETY_DISCLAIMERS.LLM_EXPLANATION,
      interrupted: Boolean(completion.interrupted),
    };
  } finally {
    inFlightConversations.delete(conversationId);
  }
}
