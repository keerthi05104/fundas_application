import { getSupabaseAdmin } from '../../config/supabase.js';
import { sanitizeDoctorReviewForActor } from '../../utils/actor-projection.js';
import { BadRequestError } from '../../utils/errors.js';
import { getPatientById } from '../patients/patients.repository.js';
import { assertPatientIsWritable } from '../patients/patients.service.js';
import { getPredictionWithDetails } from '../predictions/predictions.repository.js';
import {
  getScreeningSessionById,
  updateScreeningSessionStatus,
} from '../screenings/screenings.repository.js';
import {
  getDoctorReviewById,
  insertDoctorReview,
  updateDoctorReviewById,
} from './reviews.repository.js';

function computeAiComparison(prediction, clinicianDrGrade, clinicianGlaucomaAssessment) {
  if (!prediction) {
    return { agreesWithAiDr: null, agreesWithAiGlaucoma: null };
  }

  let agreesWithAiDr = null;
  if (
    clinicianDrGrade !== null &&
    clinicianDrGrade !== undefined &&
    prediction.dr_grade !== null &&
    prediction.dr_grade !== undefined
  ) {
    agreesWithAiDr = clinicianDrGrade === prediction.dr_grade;
  }

  let agreesWithAiGlaucoma = null;
  if (
    clinicianGlaucomaAssessment &&
    clinicianGlaucomaAssessment !== 'not_assessed' &&
    clinicianGlaucomaAssessment !== 'indeterminate' &&
    prediction.glaucoma_detected !== null &&
    prediction.glaucoma_detected !== undefined
  ) {
    const clinicianPositive =
      clinicianGlaucomaAssessment === 'positive' || clinicianGlaucomaAssessment === 'suspect';
    agreesWithAiGlaucoma = clinicianPositive === Boolean(prediction.glaucoma_detected);
  }

  return { agreesWithAiDr, agreesWithAiGlaucoma };
}

export async function createDoctorReview(supabase, { reviewerId, payload }) {
  const admin = getSupabaseAdmin();
  const screening = await getScreeningSessionById(supabase, payload.screeningSessionId);
  const patient = await getPatientById(supabase, screening.patient_id);
  assertPatientIsWritable(patient);

  let prediction = null;
  if (payload.predictionId) {
    prediction = await getPredictionWithDetails(supabase, payload.predictionId);
    if (prediction.screening_session_id !== screening.id) {
      throw new BadRequestError('predictionId does not belong to the specified screeningSessionId');
    }
  }

  const { agreesWithAiDr, agreesWithAiGlaucoma } = computeAiComparison(
    prediction,
    payload.clinicianDrGrade,
    payload.clinicianGlaucomaAssessment
  );

  const review = await insertDoctorReview(supabase, {
    screening_session_id: screening.id,
    prediction_id: prediction?.id || null,
    patient_id: screening.patient_id,
    reviewed_by: reviewerId,
    review_status: payload.reviewStatus,
    clinician_dr_grade: payload.clinicianDrGrade ?? null,
    clinician_glaucoma_assessment: payload.clinicianGlaucomaAssessment || 'not_assessed',
    agrees_with_ai_dr: agreesWithAiDr,
    agrees_with_ai_glaucoma: agreesWithAiGlaucoma,
    override_reason: payload.overrideReason || null,
    clinical_findings: payload.clinicalFindings || null,
    clinical_notes: payload.clinicalNotes || null,
    follow_up_plan: payload.followUpPlan || null,
    referral_confirmed: payload.referralConfirmed ?? null,
    reviewed_at: payload.reviewStatus === 'completed' ? new Date().toISOString() : null,
  });

  if (payload.reviewStatus === 'completed') {
    await updateScreeningSessionStatus(admin, screening.id, 'reviewed');
  } else if (payload.reviewStatus === 'in_progress') {
    await updateScreeningSessionStatus(admin, screening.id, 'under_review');
  }

  return {
    ...review,
    aiVsClinicalComparison: {
      aiDrGrade: prediction?.dr_grade ?? null,
      clinicianDrGrade: review.clinician_dr_grade,
      agreesWithAiDr: review.agrees_with_ai_dr,
      aiGlaucomaDetected: prediction?.glaucoma_detected ?? null,
      clinicianGlaucomaAssessment: review.clinician_glaucoma_assessment,
      agreesWithAiGlaucoma: review.agrees_with_ai_glaucoma,
    },
  };
}

export async function getDoctorReviewDetail(supabase, reviewId, user = null) {
  const review = await getDoctorReviewById(supabase, reviewId);
  const safeReview = sanitizeDoctorReviewForActor(review, user);
  return {
    ...safeReview,
    aiVsClinicalComparison: review.predictions
      ? {
          aiDrGrade: review.predictions.dr_grade,
          clinicianDrGrade: review.clinician_dr_grade,
          agreesWithAiDr: review.agrees_with_ai_dr,
          aiGlaucomaDetected: review.predictions.glaucoma_detected,
          clinicianGlaucomaAssessment: review.clinician_glaucoma_assessment,
          agreesWithAiGlaucoma: review.agrees_with_ai_glaucoma,
        }
      : null,
  };
}

export async function updateDoctorReview(supabase, { reviewId, payload }) {
  const admin = getSupabaseAdmin();
  const existing = await getDoctorReviewById(supabase, reviewId);
  const screening = await getScreeningSessionById(supabase, existing.screening_session_id);
  const patient = await getPatientById(supabase, screening.patient_id);
  assertPatientIsWritable(patient);
  const nextDrGrade =
    payload.clinicianDrGrade !== undefined
      ? payload.clinicianDrGrade
      : existing.clinician_dr_grade;
  const nextGlaucoma =
    payload.clinicianGlaucomaAssessment !== undefined
      ? payload.clinicianGlaucomaAssessment
      : existing.clinician_glaucoma_assessment;

  const { agreesWithAiDr, agreesWithAiGlaucoma } = computeAiComparison(
    existing.predictions,
    nextDrGrade,
    nextGlaucoma
  );

  const updates = {
    agrees_with_ai_dr: agreesWithAiDr,
    agrees_with_ai_glaucoma: agreesWithAiGlaucoma,
  };
  if (payload.reviewStatus !== undefined) {
    updates.review_status = payload.reviewStatus;
    if (payload.reviewStatus === 'completed') {
      updates.reviewed_at = new Date().toISOString();
    }
  }
  if (payload.clinicianDrGrade !== undefined) updates.clinician_dr_grade = payload.clinicianDrGrade;
  if (payload.clinicianGlaucomaAssessment !== undefined) {
    updates.clinician_glaucoma_assessment = payload.clinicianGlaucomaAssessment;
  }
  if (payload.overrideReason !== undefined) updates.override_reason = payload.overrideReason;
  if (payload.clinicalFindings !== undefined) updates.clinical_findings = payload.clinicalFindings;
  if (payload.clinicalNotes !== undefined) updates.clinical_notes = payload.clinicalNotes;
  if (payload.followUpPlan !== undefined) updates.follow_up_plan = payload.followUpPlan;
  if (payload.referralConfirmed !== undefined) updates.referral_confirmed = payload.referralConfirmed;

  const updated = await updateDoctorReviewById(supabase, reviewId, updates);
  if (updated.review_status === 'completed') {
    await updateScreeningSessionStatus(admin, existing.screening_session_id, 'reviewed');
  }
  return updated;
}
