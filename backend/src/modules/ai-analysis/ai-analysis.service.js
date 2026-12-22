import { getAiConfig } from '../../config/ai.config.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { SAFETY_DISCLAIMERS } from '../../constants/clinical.js';
import {
  buildAnalysisPrompt,
  buildSystemPrompt,
  requestQwenCompletion,
} from '../../integrations/llm/qwen-llm.client.js';
import { retrieveEvidenceIfEnabled } from '../../integrations/rag/retina-rag.client.js';
import { BadRequestError } from '../../utils/errors.js';
import { getLatestQualityAssessment } from '../images/images.repository.js';
import { getLatestMedicalInformation, getPatientById } from '../patients/patients.repository.js';
import { assertPatientIsWritable } from '../patients/patients.service.js';
import { getPredictionWithDetails } from '../predictions/predictions.repository.js';
import {
  getAnalysisSessionWithDetails,
  insertAnalysisEvidence,
  insertAnalysisMessages,
  insertAnalysisSession,
} from './ai-analysis.repository.js';

function buildStructuredPredictionContext(prediction) {
  return {
    predictionId: prediction.id,
    eyeSide: prediction.eye_side,
    isModelGenerated: true,
    modelVersion: prediction.model_versions?.version_tag || null,
    backbone: prediction.model_versions?.backbone_name || null,
    diabeticRetinopathy: {
      supported: prediction.dr_supported,
      grade: prediction.dr_grade,
      label: prediction.dr_label,
      confidence: prediction.dr_confidence,
    },
    glaucoma: {
      supported: prediction.glaucoma_supported,
      detected: prediction.glaucoma_detected,
      probability: prediction.glaucoma_probability,
      threshold: prediction.glaucoma_threshold,
      caveat: SAFETY_DISCLAIMERS.GLAUCOMA_SCREENING,
    },
    coexistingRiskFlag: prediction.coexisting_risk_flag,
    uncertainPrediction: prediction.uncertain_prediction,
    uncertaintyReason: prediction.uncertainty_reason,
    probabilities: (prediction.probabilities || []).map((p) => ({
      task: p.disease_task,
      label: p.class_label,
      probability: Number(p.probability),
    })),
  };
}

function buildDeterministicFallbackSummary(predictionSummary, ragResult, llmErrorMessage) {
  const drPart = predictionSummary.diabeticRetinopathy.supported
    ? `DR grade ${predictionSummary.diabeticRetinopathy.grade} (${predictionSummary.diabeticRetinopathy.label}), uncalibrated confidence ${predictionSummary.diabeticRetinopathy.confidence}`
    : 'DR output unavailable';
  const glPart = predictionSummary.glaucoma.supported
    ? `Glaucoma screen=${predictionSummary.glaucoma.detected ? 'positive' : 'negative'} (probability ${predictionSummary.glaucoma.probability} at threshold ${predictionSummary.glaucoma.threshold})`
    : 'Glaucoma output unavailable';

  return [
    `[Fallback Notice: LLM provider unavailable (${llmErrorMessage}). No LLM interpretation was generated.]`,
    `Model-generated outputs: ${drPart}; ${glPart}.`,
    `Uncertainty flag: ${predictionSummary.uncertainPrediction ? `Yes (${predictionSummary.uncertaintyReason})` : 'No'}.`,
    `RAG status: ${ragResult.ragStatus}.`,
    SAFETY_DISCLAIMERS.GLAUCOMA_SCREENING,
    SAFETY_DISCLAIMERS.MODEL_PREDICTION,
  ].join(' ');
}

export async function createAiAnalysis(supabase, { userId, payload }) {
  const admin = getSupabaseAdmin();
  const aiConfig = getAiConfig();

  // 1-2. Receive & validate completed model prediction via RLS
  const prediction = await getPredictionWithDetails(supabase, payload.predictionId);
  if (prediction.status !== 'completed') {
    throw new BadRequestError(
      `Cannot run AI analysis on prediction with status '${prediction.status}'. Prediction must be 'completed'.`
    );
  }

  const patient = await getPatientById(supabase, prediction.patient_id);
  assertPatientIsWritable(patient);

  const [qualityAssessment, medicalInfo] = await Promise.all([
    getLatestQualityAssessment(supabase, prediction.image_id),
    payload.includePatientContext
      ? getLatestMedicalInformation(supabase, prediction.patient_id)
      : Promise.resolve(null),
  ]);

  const predictionSummary = buildStructuredPredictionContext(prediction);

  // 3. Retrieve optional RAG evidence if enabled (never fabricated when disabled/offline)
  const defaultRagQuery =
    payload.ragQuery ||
    `Diabetic retinopathy grade ${prediction.dr_grade ?? 'screening'} and glaucoma screening referral guidelines`;
  const ragResult = await retrieveEvidenceIfEnabled({ query: defaultRagQuery });

  const patientContext = medicalInfo
    ? {
        diabetesStatus: medicalInfo.diabetes_status,
        diabetesDurationYears: medicalInfo.diabetes_duration_years,
        hba1cPercent: medicalInfo.hba1c_percent,
        hypertension: medicalInfo.hypertension,
        familyHistoryGlaucoma: medicalInfo.family_history_glaucoma,
      }
    : null;

  // 4. Prepare controlled prompt for Qwen2.5-3B-Instruct
  const systemPrompt = buildSystemPrompt({
    audience: payload.audience,
    ragAvailable: ragResult.evidence.length > 0,
  });
  const userPrompt = buildAnalysisPrompt({
    predictionSummary,
    patientContext,
    imageQuality: qualityAssessment
      ? {
          qualityGrade: qualityAssessment.quality_grade,
          notes: qualityAssessment.notes,
        }
      : null,
    referralRecommendation: prediction.referralRecommendation
      ? {
          level: prediction.referralRecommendation.recommendation_level,
          urgency: prediction.referralRecommendation.urgency,
          reasons: prediction.referralRecommendation.reasons,
        }
      : null,
    evidence: ragResult.evidence,
  });

  // 5-6. Request LLM completion & validate response (with honest fallback if offline)
  const startedAt = Date.now();
  let llmResponse = null;
  let sessionStatus = 'completed';
  let summaryText = '';
  let tokenUsage = {};

  try {
    llmResponse = await requestQwenCompletion({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    });
    summaryText = llmResponse.content;
    tokenUsage = llmResponse.tokenUsage || {};
  } catch (err) {
    sessionStatus = 'fallback';
    summaryText = buildDeterministicFallbackSummary(predictionSummary, ragResult, err.message);
  }
  const latencyMs = Date.now() - startedAt;

  // 7. Persist session, messages, and evidence
  const session = await insertAnalysisSession(admin, {
    screening_session_id: prediction.screening_session_id,
    prediction_id: prediction.id,
    patient_id: prediction.patient_id,
    created_by: userId,
    audience: payload.audience,
    llm_provider: aiConfig.llm.provider,
    llm_model_name: aiConfig.llm.modelName,
    rag_enabled: aiConfig.rag.enabled,
    rag_status: ragResult.ragStatus,
    is_ai_generated: true,
    structured_summary: {
      modelPredictionPreserved: predictionSummary,
      referralSupport: prediction.referralRecommendation || null,
      ragNote: ragResult.note,
    },
    summary_text: summaryText,
    safety_disclaimer: SAFETY_DISCLAIMERS.LLM_EXPLANATION,
    status: sessionStatus,
    latency_ms: latencyMs,
  });

  const savedMessages = await insertAnalysisMessages(admin, [
    {
      analysis_session_id: session.id,
      user_id: userId,
      role: 'user',
      content: userPrompt,
      is_ai_generated: false,
      rag_used: ragResult.evidence.length > 0,
      token_usage: {},
    },
    {
      analysis_session_id: session.id,
      user_id: null,
      role: 'assistant',
      content: summaryText,
      is_ai_generated: sessionStatus === 'completed',
      rag_used: ragResult.evidence.length > 0,
      token_usage: tokenUsage,
    },
  ]);

  const evidenceRows = ragResult.evidence.map((ev) => ({
    analysis_session_id: session.id,
    message_id: savedMessages[1]?.id || null,
    source_system: 'RetinaRAG',
    document_id: ev.documentId || null,
    source_title: ev.sourceTitle,
    source_url: ev.sourceUrl || null,
    citation_text: ev.citationText || null,
    excerpt: ev.excerpt,
    relevance_score: ev.relevanceScore ?? null,
    metadata: ev.metadata || {},
  }));

  const savedEvidence = await insertAnalysisEvidence(admin, evidenceRows);

  // 8. Return structured result distinguishing model output, evidence, and LLM explanation
  return {
    analysisSession: session,
    modelPrediction: predictionSummary,
    retrievedEvidence: savedEvidence,
    llmExplanation: {
      provider: aiConfig.llm.provider,
      modelName: aiConfig.llm.modelName,
      status: sessionStatus,
      isAiGenerated: sessionStatus === 'completed',
      text: summaryText,
      disclaimer: SAFETY_DISCLAIMERS.LLM_EXPLANATION,
    },
    messages: savedMessages,
  };
}

export async function getAiAnalysisDetail(supabase, analysisId) {
  return getAnalysisSessionWithDetails(supabase, analysisId);
}

export async function postAiAnalysisFollowUp(supabase, { userId, analysisId, payload }) {
  const admin = getSupabaseAdmin();
  const existing = await getAnalysisSessionWithDetails(supabase, analysisId);
  const prediction = await getPredictionWithDetails(supabase, existing.prediction_id);
  const patient = await getPatientById(supabase, prediction.patient_id);
  assertPatientIsWritable(patient);
  const predictionSummary = buildStructuredPredictionContext(prediction);

  const ragResult = payload.useRagIfEnabled
    ? await retrieveEvidenceIfEnabled({ query: payload.question })
    : { ragStatus: 'disabled', evidence: [] };

  const systemPrompt = buildSystemPrompt({
    audience: existing.audience,
    ragAvailable: ragResult.evidence.length > 0,
  });

  const prompt = buildAnalysisPrompt({
    predictionSummary,
    referralRecommendation: prediction.referralRecommendation || null,
    evidence: ragResult.evidence,
    userQuestion: payload.question,
  });

  const priorTurns = existing.messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .slice(-6)
    .map((m) => ({ role: m.role, content: m.content }));

  let replyText;
  let isAiGenerated = true;
  let tokenUsage = {};

  try {
    const llmResponse = await requestQwenCompletion({
      messages: [
        { role: 'system', content: systemPrompt },
        ...priorTurns,
        { role: 'user', content: prompt },
      ],
    });
    replyText = llmResponse.content;
    tokenUsage = llmResponse.tokenUsage || {};
  } catch (err) {
    isAiGenerated = false;
    replyText = `[Fallback Notice: LLM provider unavailable (${err.message}). Please refer directly to the stored model predictions and consult a qualified clinician.]`;
  }

  const savedMessages = await insertAnalysisMessages(admin, [
    {
      analysis_session_id: existing.id,
      user_id: userId,
      role: 'user',
      content: payload.question,
      is_ai_generated: false,
      rag_used: ragResult.evidence.length > 0,
      token_usage: {},
    },
    {
      analysis_session_id: existing.id,
      user_id: null,
      role: 'assistant',
      content: replyText,
      is_ai_generated: isAiGenerated,
      rag_used: ragResult.evidence.length > 0,
      token_usage: tokenUsage,
    },
  ]);

  const savedEvidence = await insertAnalysisEvidence(
    admin,
    ragResult.evidence.map((ev) => ({
      analysis_session_id: existing.id,
      message_id: savedMessages[1]?.id || null,
      source_system: 'RetinaRAG',
      document_id: ev.documentId || null,
      source_title: ev.sourceTitle,
      source_url: ev.sourceUrl || null,
      citation_text: ev.citationText || null,
      excerpt: ev.excerpt,
      relevance_score: ev.relevanceScore ?? null,
      metadata: ev.metadata || {},
    }))
  );

  return {
    analysisSessionId: existing.id,
    questionMessage: savedMessages[0],
    answerMessage: savedMessages[1],
    evidence: savedEvidence,
    ragStatus: ragResult.ragStatus,
    disclaimer: SAFETY_DISCLAIMERS.LLM_EXPLANATION,
  };
}
