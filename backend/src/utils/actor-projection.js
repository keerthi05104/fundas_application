import { CLINICAL_STAFF_ROLES } from '../constants/clinical.js';

export function isClinicalStaffActor(user) {
  return Boolean(user?.roles?.some((r) => CLINICAL_STAFF_ROLES.includes(r)));
}

export function sanitizePatientRecordForActor(patient, user) {
  if (!patient || isClinicalStaffActor(user)) return patient;
  const {
    owner_user_id: _owner,
    deletion_requested_by: _delBy,
    deletion_reason: _delReason,
    archived_by: _archBy,
    ...permitted
  } = patient;
  return permitted;
}

export function sanitizeMedicalInfoForActor(medInfo, user) {
  if (!medInfo || isClinicalStaffActor(user)) return medInfo;
  const {
    recorded_by: _recBy,
    clinical_notes: _notes,
    additional_metadata: _extra,
    ...permitted
  } = medInfo;
  return permitted;
}

export function sanitizeConsentForActor(consent, user) {
  if (!consent || isClinicalStaffActor(user)) return consent;
  const {
    ip_address: _ip,
    user_agent: _ua,
    recorded_by: _recBy,
    ...permitted
  } = consent;
  if (permitted.user_id && permitted.user_id !== user?.id) {
    delete permitted.user_id;
  }
  return permitted;
}

export function sanitizeDoctorReviewForActor(review, user) {
  if (!review || isClinicalStaffActor(user)) return review;
  const {
    reviewed_by: _revBy,
    override_reason: _overrideReason,
    clinical_notes: _notes,
    ...permitted
  } = review;
  return permitted;
}

export function sanitizeExplanationForActor(explanation, user) {
  if (!explanation || isClinicalStaffActor(user)) return explanation;
  const {
    storage_bucket: _bucket,
    storage_path: _path,
    ...permitted
  } = explanation;
  return permitted;
}

export function sanitizePredictionForActor(prediction, user) {
  if (!prediction || isClinicalStaffActor(user)) return prediction;
  const {
    requested_by: _reqBy,
    raw_output: _raw,
    error_message: _err,
    explanations,
    prediction_explanations,
    ...permitted
  } = prediction;

  if (Array.isArray(explanations)) {
    permitted.explanations = explanations.map((e) => sanitizeExplanationForActor(e, user));
  }
  if (Array.isArray(prediction_explanations)) {
    permitted.prediction_explanations = prediction_explanations.map((e) =>
      sanitizeExplanationForActor(e, user)
    );
  }
  return permitted;
}

export function sanitizeImageForActor(image, user) {
  if (!image || isClinicalStaffActor(user)) return image;
  const {
    uploaded_by: _upBy,
    storage_bucket: _bucket,
    storage_path: _path,
    exif_metadata: _exif,
    predictions,
    ...permitted
  } = image;

  if (Array.isArray(predictions)) {
    permitted.predictions = predictions.map((p) => sanitizePredictionForActor(p, user));
  }
  return permitted;
}

export function sanitizeScreeningForActor(screening, user) {
  if (!screening || isClinicalStaffActor(user)) return screening;
  const {
    created_by: _createdBy,
    notes: _notes,
    clinical_context: _ctx,
    batch_id: _batchId,
    images,
    predictions,
    doctorReviews,
    ...permitted
  } = screening;

  if (Array.isArray(images)) {
    permitted.images = images.map((img) => sanitizeImageForActor(img, user));
  }
  if (Array.isArray(predictions)) {
    permitted.predictions = predictions.map((p) => sanitizePredictionForActor(p, user));
  }
  if (Array.isArray(doctorReviews)) {
    permitted.doctorReviews = doctorReviews.map((rev) => sanitizeDoctorReviewForActor(rev, user));
  }
  return permitted;
}

export function sanitizeReportForActor(report, user) {
  if (!report || isClinicalStaffActor(user)) return report;
  const {
    generated_by: _genBy,
    pdf_storage_bucket: _bucket,
    pdf_storage_path: _path,
    report_payload,
    ...permitted
  } = report;

  if (report_payload && typeof report_payload === 'object') {
    const cleanPayload = { ...report_payload };
    if (Array.isArray(cleanPayload.doctorReviews)) {
      cleanPayload.doctorReviews = cleanPayload.doctorReviews.map((rev) => {
        const {
          clinicalNotes: _cn,
          overrideReason: _or,
          reviewedBy: _rb,
          ...safeRev
        } = rev;
        return safeRev;
      });
    }
    permitted.report_payload = cleanPayload;
  }

  return permitted;
}
