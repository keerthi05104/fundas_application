import crypto from 'node:crypto';
import { getAiConfig } from '../../config/ai.config.js';
import { getStorageConfig } from '../../config/storage.config.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { SAFETY_DISCLAIMERS } from '../../constants/clinical.js';
import { runRetinalModelPrediction } from '../../integrations/retinal-model/retinal-model.client.js';
import {
  createSignedReadUrl,
  downloadPrivateFile,
  uploadPrivateFile,
} from '../../integrations/supabase/storage.service.js';
import { sanitizePredictionForActor } from '../../utils/actor-projection.js';
import { BadRequestError } from '../../utils/errors.js';
import { getPatientById } from '../patients/patients.repository.js';
import { assertPatientIsWritable } from '../patients/patients.service.js';
import {
  getLatestQualityAssessment,
  getRetinalImageById,
  linkImageToScreening,
  updateImageStatus,
} from '../images/images.repository.js';
import {
  getScreeningSessionById,
  updateScreeningSessionStatus,
} from '../screenings/screenings.repository.js';
import { evaluateReferralRules } from './referral-rules.service.js';
import {
  createInferenceJob,
  createPredictionRecord,
  findCompletedPredictionForSessionImage,
  getPredictionWithDetails,
  insertPredictionExplanations,
  insertPredictionProbabilities,
  insertPredictionUncertainties,
  insertReferralRecommendation,
  listPredictionsByScreening,
  resolveModelVersion,
  updateInferenceJob,
  updatePredictionRecord,
} from './predictions.repository.js';

async function attachSignedUrlsToExplanations(explanations) {
  return Promise.all(
    (explanations || []).map(async (exp) => {
      try {
        const signed = await createSignedReadUrl({
          bucket: exp.storage_bucket,
          path: exp.storage_path,
        });
        return {
          ...exp,
          signedUrl: signed.signedUrl,
          signedUrlExpiresInSeconds: signed.expiresInSeconds,
        };
      } catch {
        return { ...exp, signedUrl: null };
      }
    })
  );
}

export async function analyzeRetinalImagePrediction(
  supabase,
  {
    userId,
    screeningSessionId,
    imageId,
    modelVersionId = null,
    includeGradcam = true,
    glaucomaThreshold = null,
    forceRerun = false,
  }
) {
  const admin = getSupabaseAdmin();
  const aiConfig = getAiConfig();
  const storageConfig = getStorageConfig();

  // Verify access via user-scoped RLS client
  const [screening, image, qualityAssessment] = await Promise.all([
    getScreeningSessionById(supabase, screeningSessionId),
    getRetinalImageById(supabase, imageId),
    getLatestQualityAssessment(supabase, imageId),
  ]);

  if (screening.patient_id !== image.patient_id) {
    throw new BadRequestError('Retinal image does not belong to the screening session patient');
  }

  const patient = await getPatientById(supabase, screening.patient_id);
  assertPatientIsWritable(patient);

  // Ensure bidirectional link between image and screening session
  if (!image.screening_session_id) {
    await linkImageToScreening(admin, image.id, screening.id);
  }

  // Duplicate-processing prevention: reuse completed prediction unless forceRerun=true
  if (!forceRerun) {
    const existing = await findCompletedPredictionForSessionImage(
      supabase,
      screening.id,
      image.id
    );
    if (existing) {
      const existingFull = await getPredictionDetail(supabase, existing.id);
      return {
        ...existingFull,
        alreadyComputed: true,
      };
    }
  }

  const modelVersion = await resolveModelVersion(admin, modelVersionId);
  const effectiveThreshold = glaucomaThreshold ?? aiConfig.referralAndUncertainty.glaucomaThreshold;

  const job = await createInferenceJob(admin, {
    screening_session_id: screening.id,
    image_id: image.id,
    requested_by: userId,
    job_type: 'single_prediction',
    status: 'running',
    attempt_count: 1,
    started_at: new Date().toISOString(),
  });

  const predictionRow = await createPredictionRecord(admin, {
    screening_session_id: screening.id,
    image_id: image.id,
    patient_id: screening.patient_id,
    model_version_id: modelVersion.id,
    requested_by: userId,
    eye_side: image.eye_side,
    status: 'processing',
    is_model_generated: true,
    dr_supported: Boolean(modelVersion.ai_models?.supports_dr),
    glaucoma_supported: Boolean(modelVersion.ai_models?.supports_glaucoma),
    glaucoma_threshold: effectiveThreshold,
  });

  await updateInferenceJob(admin, job.id, { prediction_id: predictionRow.id });
  await updateScreeningSessionStatus(admin, screening.id, 'analyzing');

  try {
    const imageBuffer = await downloadPrivateFile({
      bucket: image.storage_bucket,
      path: image.storage_path,
    });

    const inferenceResult = await runRetinalModelPrediction({
      imageBuffer,
      filename: image.original_filename,
      mimeType: image.mime_type,
      includeGradcam,
      glaucomaThreshold: effectiveThreshold,
    });

    const referral = evaluateReferralRules({
      drSupported: inferenceResult.dr.supported,
      drGrade: inferenceResult.dr.predicted_grade,
      drConfidence: inferenceResult.dr.confidence,
      drNormalizedEntropy: inferenceResult.dr.uncertainty.normalized_entropy,
      glaucomaSupported: inferenceResult.glaucoma.supported,
      glaucomaProbability: inferenceResult.glaucoma.probability,
      glaucomaDetected: inferenceResult.glaucoma.detected,
      imageQualityGrade: qualityAssessment?.quality_grade || 'gradable',
      thresholdsOverride: { glaucomaThreshold: effectiveThreshold },
    });

    const coexistingRisk =
      Boolean(inferenceResult.dr.supported && inferenceResult.dr.predicted_grade >= 2) &&
      Boolean(inferenceResult.glaucoma.supported && inferenceResult.glaucoma.detected);

    const updatedPrediction = await updatePredictionRecord(admin, predictionRow.id, {
      status: 'completed',
      dr_supported: inferenceResult.dr.supported,
      dr_grade: inferenceResult.dr.predicted_grade,
      dr_label: inferenceResult.dr.predicted_label,
      dr_confidence: inferenceResult.dr.confidence,
      glaucoma_supported: inferenceResult.glaucoma.supported,
      glaucoma_detected: inferenceResult.glaucoma.detected,
      glaucoma_probability: inferenceResult.glaucoma.probability,
      glaucoma_threshold: inferenceResult.glaucoma.threshold,
      coexisting_risk_flag: coexistingRisk,
      uncertain_prediction: referral.isUncertain,
      uncertainty_reason: referral.uncertaintyReason,
      inference_duration_ms: inferenceResult.model_metadata.inference_duration_ms ?? null,
      raw_output: inferenceResult,
      predicted_at: new Date().toISOString(),
    });

    // Save normalized probabilities for DR (0..4) and Glaucoma (negative/positive)
    const probRows = [];
    if (inferenceResult.dr.supported) {
      for (const p of inferenceResult.dr.probabilities) {
        probRows.push({
          prediction_id: predictionRow.id,
          disease_task: 'diabetic_retinopathy',
          class_index: p.class_index,
          class_label: p.class_label,
          probability: p.probability,
          is_predicted_class: p.class_index === inferenceResult.dr.predicted_grade,
        });
      }
    }
    if (inferenceResult.glaucoma.supported && inferenceResult.glaucoma.probability !== null) {
      const glProb = inferenceResult.glaucoma.probability;
      probRows.push(
        {
          prediction_id: predictionRow.id,
          disease_task: 'glaucoma',
          class_index: 0,
          class_label: 'No Glaucoma (0)',
          probability: Number((1 - glProb).toFixed(6)),
          is_predicted_class: !inferenceResult.glaucoma.detected,
        },
        {
          prediction_id: predictionRow.id,
          disease_task: 'glaucoma',
          class_index: 1,
          class_label: 'Glaucoma Suspect/Positive (1)',
          probability: glProb,
          is_predicted_class: Boolean(inferenceResult.glaucoma.detected),
        }
      );
    }
    const savedProbabilities = await insertPredictionProbabilities(admin, probRows);

    // Save uncertainty metrics
    const uncertRows = [
      {
        prediction_id: predictionRow.id,
        disease_task: 'diabetic_retinopathy',
        entropy_score: inferenceResult.dr.uncertainty.entropy,
        normalized_entropy: inferenceResult.dr.uncertainty.normalized_entropy,
        margin_top2: inferenceResult.dr.uncertainty.margin_top2,
        max_probability: inferenceResult.dr.uncertainty.max_probability,
        is_calibrated: false,
        is_uncertain: referral.triggeredRules.includes('DR_HIGH_UNCERTAINTY'),
        uncertainty_threshold_used: aiConfig.referralAndUncertainty.drMaxProbThreshold,
        calibration_notes: SAFETY_DISCLAIMERS.CALIBRATION_NOTE,
      },
      {
        prediction_id: predictionRow.id,
        disease_task: 'glaucoma',
        entropy_score: inferenceResult.glaucoma.uncertainty.entropy,
        normalized_entropy: inferenceResult.glaucoma.uncertainty.normalized_entropy,
        margin_top2: inferenceResult.glaucoma.uncertainty.margin_from_threshold,
        max_probability: inferenceResult.glaucoma.probability,
        is_calibrated: false,
        is_uncertain: referral.triggeredRules.includes('GLAUCOMA_BORDERLINE_BAND'),
        uncertainty_threshold_used: effectiveThreshold,
        calibration_notes: SAFETY_DISCLAIMERS.CALIBRATION_NOTE,
      },
    ];
    const savedUncertainties = await insertPredictionUncertainties(admin, uncertRows);

    // Save Grad-CAM heatmaps to private storage if supplied
    const explanationRows = [];
    const heatmapBucket = storageConfig.buckets.heatmaps;
    const gradcamTasks = [
      {
        key: 'dr_heatmap_png_base64',
        task: 'diabetic_retinopathy',
        classIdx: inferenceResult.dr.predicted_grade ?? 0,
        classLabel: inferenceResult.dr.predicted_label || 'DR',
      },
      {
        key: 'glaucoma_heatmap_png_base64',
        task: 'glaucoma',
        classIdx: inferenceResult.glaucoma.detected ? 1 : 0,
        classLabel: inferenceResult.glaucoma.detected ? 'Glaucoma (1)' : 'No Glaucoma (0)',
      },
    ];

    for (const item of gradcamTasks) {
      const b64 = inferenceResult.gradcam?.[item.key];
      if (!b64) continue;
      const buf = Buffer.from(b64, 'base64');
      const heatmapPath = `${userId}/${screening.patient_id}/${predictionRow.id}_${item.task}_${crypto.randomUUID().slice(0, 8)}.png`;
      await uploadPrivateFile({
        bucket: heatmapBucket,
        path: heatmapPath,
        buffer: buf,
        contentType: 'image/png',
      });
      explanationRows.push({
        prediction_id: predictionRow.id,
        explanation_method: 'gradcam',
        target_task: item.task,
        target_class_index: item.classIdx,
        target_class_label: item.classLabel,
        target_layer: inferenceResult.gradcam?.target_layer || 'backbone.last_conv',
        storage_bucket: heatmapBucket,
        storage_path: heatmapPath,
        disclaimer: SAFETY_DISCLAIMERS.GRADCAM,
      });
    }

    const savedExplanations = await insertPredictionExplanations(admin, explanationRows);
    const explanationsWithUrls = await attachSignedUrlsToExplanations(savedExplanations);

    const savedReferral = await insertReferralRecommendation(admin, {
      screening_session_id: screening.id,
      prediction_id: predictionRow.id,
      patient_id: screening.patient_id,
      recommendation_level: referral.recommendationLevel,
      urgency: referral.urgency,
      triggered_rules: referral.triggeredRules,
      reasons: referral.reasons,
      rule_config_snapshot: referral.ruleConfigSnapshot,
      is_screening_support_only: true,
      disclaimer: referral.disclaimer,
    });

    await Promise.all([
      updateImageStatus(admin, image.id, 'processed'),
      updateScreeningSessionStatus(admin, screening.id, 'predicted'),
      updateInferenceJob(admin, job.id, {
        status: 'succeeded',
        finished_at: new Date().toISOString(),
      }),
    ]);

    return {
      ...updatedPrediction,
      safetyDisclaimer: SAFETY_DISCLAIMERS.MODEL_PREDICTION,
      glaucomaCaveat: SAFETY_DISCLAIMERS.GLAUCOMA_SCREENING,
      probabilities: savedProbabilities,
      uncertainties: savedUncertainties,
      explanations: explanationsWithUrls,
      referralRecommendation: savedReferral,
    };
  } catch (err) {
    await Promise.all([
      updatePredictionRecord(admin, predictionRow.id, {
        status: 'failed',
        error_message: err.message,
      }).catch(() => {}),
      updateInferenceJob(admin, job.id, {
        status: 'failed',
        error_code: err.code || 'INFERENCE_FAILED',
        error_message: err.message,
        finished_at: new Date().toISOString(),
      }).catch(() => {}),
      updateScreeningSessionStatus(admin, screening.id, 'failed').catch(() => {}),
    ]);
    throw err;
  }
}

export async function getPredictionDetail(supabase, predictionId, user = null) {
  const prediction = await getPredictionWithDetails(supabase, predictionId);
  const explanationsWithUrls = await attachSignedUrlsToExplanations(prediction.explanations);
  return sanitizePredictionForActor(
    {
      ...prediction,
      safetyDisclaimer: SAFETY_DISCLAIMERS.MODEL_PREDICTION,
      glaucomaCaveat: SAFETY_DISCLAIMERS.GLAUCOMA_SCREENING,
      explanations: explanationsWithUrls,
    },
    user
  );
}

export async function getScreeningPredictions(supabase, screeningSessionId, user = null) {
  await getScreeningSessionById(supabase, screeningSessionId);
  const rows = await listPredictionsByScreening(supabase, screeningSessionId);
  return Promise.all(
    rows.map(async (row) =>
      sanitizePredictionForActor(
        {
          ...row,
          prediction_explanations: await attachSignedUrlsToExplanations(row.prediction_explanations),
        },
        user
      )
    )
  );
}
