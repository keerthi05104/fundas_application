import crypto from 'node:crypto';
import { getEnv } from '../../config/env.js';
import { CLINICAL_STAFF_ROLES, SAFETY_DISCLAIMERS, USER_ROLES } from '../../constants/clinical.js';
import {
  sanitizeConsentForActor,
  sanitizeMedicalInfoForActor,
  sanitizePatientRecordForActor,
} from '../../utils/actor-projection.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import {
  acceptPatientLinkRequestRpc,
  archivePatientById,
  clearPatientUserLinkById,
  declinePatientLinkRequestRpc,
  getLatestMedicalInformation,
  getPatientById,
  insertMedicalInformation,
  insertPatient,
  insertPatientLinkRequest,
  listConsentsForPatient,
  listPatientLinkRequests,
  listPatients,
  listPatientTimelineRecords,
  listPendingLinkRequestsByEmail,
  requestPatientDeletionById,
  revokePatientLinkRequestById,
  revokePendingLinkRequestsByPatient,
  updatePatientById,
} from './patients.repository.js';

function isAdminUser(user) {
  return Boolean(user?.roles?.includes(USER_ROLES.ADMIN));
}

function isClinicalStaffUser(user) {
  return Boolean(user?.roles?.some((r) => CLINICAL_STAFF_ROLES.includes(r)));
}

function isOwnerOrAdmin(user, patient) {
  return isAdminUser(user) || patient.owner_user_id === user?.id;
}

/**
 * Enforces read-only mode when a patient has an active deletion request or has been archived.
 * Must be called before any write/clinical processing operation for that patient.
 */
export function assertPatientIsWritable(patient) {
  if (!patient || patient.deleted_at !== null || patient.record_status !== 'active') {
    throw new ConflictError(
      'Patient record is in read-only mode due to an active deletion request or archival; new clinical processing is blocked.',
      { code: 'PATIENT_READ_ONLY' }
    );
  }
}

export async function createPatient(supabase, ownerUserId, payload) {
  const env = getEnv();
  const retentionDays = payload.retentionDays ?? env.DEFAULT_PATIENT_RETENTION_DAYS;
  const retentionUntil = new Date(Date.now() + retentionDays * 86400000).toISOString();

  return insertPatient(supabase, {
    owner_user_id: ownerUserId,
    external_patient_code: payload.externalPatientCode,
    full_name: payload.fullName,
    date_of_birth: payload.dateOfBirth || null,
    sex_at_birth: payload.sexAtBirth || 'unknown',
    demographic_group: payload.demographicGroup || null,
    contact_phone: payload.contactPhone || null,
    contact_email: payload.contactEmail || null,
    consent_status: payload.consentStatus || 'pending',
    retention_until: retentionUntil,
    record_status: 'active',
  });
}

export async function getPatients(supabase, query, user) {
  if (
    (query.recordStatus === 'archived' || query.recordStatus === 'all') &&
    !isAdminUser(user)
  ) {
    throw new ForbiddenError('Only administrators may query archived patient records');
  }

  const res = await listPatients(supabase, query);
  return {
    items: res.items.map((row) => sanitizePatientRecordForActor(row, user)),
    total: res.total,
  };
}

export async function getPatientDetail(supabase, patientId, user) {
  const [patient, latestMedicalInfo] = await Promise.all([
    getPatientById(supabase, patientId, { includeArchived: isAdminUser(user) }),
    getLatestMedicalInformation(supabase, patientId),
  ]);

  return {
    ...sanitizePatientRecordForActor(patient, user),
    latestMedicalInformation: sanitizeMedicalInfoForActor(latestMedicalInfo, user),
  };
}

export async function getConsentsForPatient(supabase, patientId, user) {
  await getPatientById(supabase, patientId, { includeArchived: isAdminUser(user) });
  const rows = await listConsentsForPatient(supabase, patientId);
  return rows.map((row) => sanitizeConsentForActor(row, user));
}

export async function updatePatient(supabase, patientId, payload, user) {
  const existing = await getPatientById(supabase, patientId);

  if (!isOwnerOrAdmin(user, existing)) {
    throw new ForbiddenError('Only the patient owner or an administrator may update this patient record');
  }

  assertPatientIsWritable(existing);

  const updates = {};
  if (payload.externalPatientCode !== undefined) updates.external_patient_code = payload.externalPatientCode;
  if (payload.fullName !== undefined) updates.full_name = payload.fullName;
  if (payload.dateOfBirth !== undefined) updates.date_of_birth = payload.dateOfBirth;
  if (payload.sexAtBirth !== undefined) updates.sex_at_birth = payload.sexAtBirth;
  if (payload.demographicGroup !== undefined) updates.demographic_group = payload.demographicGroup;
  if (payload.contactPhone !== undefined) updates.contact_phone = payload.contactPhone;
  if (payload.contactEmail !== undefined) updates.contact_email = payload.contactEmail;
  if (payload.consentStatus !== undefined) updates.consent_status = payload.consentStatus;

  if (payload.retentionDays !== undefined) {
    const newRetentionMs = Date.now() + payload.retentionDays * 86400000;
    const existingRetentionMs = existing.retention_until
      ? new Date(existing.retention_until).getTime()
      : 0;

    if (!isAdminUser(user) && existingRetentionMs && newRetentionMs < existingRetentionMs) {
      throw new ForbiddenError('Only administrators may shorten an existing patient retention period');
    }

    updates.retention_until = new Date(newRetentionMs).toISOString();
  }

  return updatePatientById(supabase, patientId, updates);
}

/**
 * Initiates a patient deletion request: transitions the record to read-only
 * (`deletion_requested`) while preserving clinical history and auditability.
 */
export async function requestPatientDeletion(supabase, patientId, { user, reason = null }) {
  const existing = await getPatientById(supabase, patientId);

  if (!isOwnerOrAdmin(user, existing)) {
    throw new ForbiddenError('Only the patient owner or an administrator may request patient deletion');
  }

  if (existing.record_status === 'deletion_requested') {
    throw new ConflictError('A deletion request has already been recorded for this patient');
  }

  return requestPatientDeletionById(supabase, patientId, {
    requestedBy: user.id,
    reason,
  });
}

/**
 * Admin-only archival after retention expires (or with mandatory overrideRetentionReason).
 * Never executes physical DELETE on clinical records.
 */
export async function archivePatient(supabase, patientId, { user, overrideRetentionReason = null }) {
  if (!isAdminUser(user)) {
    throw new ForbiddenError('Only administrators may archive patient records');
  }

  const existing = await getPatientById(supabase, patientId);
  const retentionUntilMs = existing.retention_until
    ? new Date(existing.retention_until).getTime()
    : 0;

  if (retentionUntilMs > Date.now() && !overrideRetentionReason) {
    throw new ConflictError(
      'Patient record is still within its retention window; provide overrideRetentionReason to archive early'
    );
  }

  return archivePatientById(supabase, patientId, { archivedBy: user.id });
}

export async function recordPatientMedicalInfo(supabase, { patientId, user, payload }) {
  const existing = await getPatientById(supabase, patientId);

  if (!isOwnerOrAdmin(user, existing)) {
    throw new ForbiddenError(
      'Only the patient owner or an administrator may record medical information for this patient'
    );
  }

  assertPatientIsWritable(existing);

  return insertMedicalInformation(supabase, {
    patient_id: patientId,
    recorded_by: user.id,
    diabetes_status: payload.diabetesStatus || null,
    diabetes_duration_years: payload.diabetesDurationYears ?? null,
    hba1c_percent: payload.hba1cPercent ?? null,
    hypertension: payload.hypertension ?? null,
    family_history_glaucoma: payload.familyHistoryGlaucoma ?? null,
    intraocular_pressure_left_mmhg: payload.intraocularPressureLeftMmhg ?? null,
    intraocular_pressure_right_mmhg: payload.intraocularPressureRightMmhg ?? null,
    visual_acuity_left: payload.visualAcuityLeft || null,
    visual_acuity_right: payload.visualAcuityRight || null,
    prior_ocular_treatments: payload.priorOcularTreatments || null,
    clinical_notes: payload.clinicalNotes || null,
    additional_metadata: payload.additionalMetadata || {},
  });
}

export async function getPatientLongitudinalTimeline(supabase, patientId, user) {
  const patient = await getPatientById(supabase, patientId, { includeArchived: isAdminUser(user) });
  const { screenings, predictions } = await listPatientTimelineRecords(supabase, patientId);

  const timeline = screenings.map((scr) => {
    const scrPredictions = predictions.filter((p) => p.screening_session_id === scr.id);
    const leftEye = scrPredictions.find((p) => p.eye_side === 'left') || null;
    const rightEye = scrPredictions.find((p) => p.eye_side === 'right') || null;
    return {
      screeningId: scr.id,
      screeningDate: scr.screening_date,
      screeningType: scr.screening_type,
      status: scr.status,
      leftEyePrediction: leftEye,
      rightEyePrediction: rightEye,
      allPredictions: scrPredictions,
    };
  });

  return {
    patientId: patient.id,
    externalPatientCode: patient.external_patient_code,
    comparisonType: 'longitudinal_screening_comparison',
    disclaimer: SAFETY_DISCLAIMERS.LONGITUDINAL_COMPARISON,
    totalScreenings: timeline.length,
    timeline,
  };
}

// ============================================================================
// VERIFIED PATIENT-ACCOUNT LINKING WORKFLOW
// ============================================================================

export async function initiatePatientLink(
  supabase,
  { patientId, user, targetEmail, expiresInHours = null }
) {
  const env = getEnv();
  const patient = await getPatientById(supabase, patientId);

  if (!isOwnerOrAdmin(user, patient)) {
    throw new ForbiddenError('Only the patient owner or an administrator may initiate account linking');
  }

  assertPatientIsWritable(patient);

  if (patient.patient_user_id) {
    throw new ConflictError('Patient record is already linked to a user account');
  }

  const normalizedEmail = targetEmail.trim().toLowerCase();
  if (!patient.contact_email || !patient.contact_email.trim()) {
    throw new BadRequestError(
      'Patient contact_email must be recorded before initiating a patient account link invitation'
    );
  }

  if (patient.contact_email.trim().toLowerCase() !== normalizedEmail) {
    throw new BadRequestError(
      'targetEmail does not match the patient contact_email on record'
    );
  }

  // Never allow insecure clinician-relayed code linking in production without out-of-band delivery
  if (env.NODE_ENV === 'production') {
    throw new ServiceUnavailableError(
      'Out-of-band patient verification code delivery is not configured for production linking',
      'LINK_DELIVERY_NOT_CONFIGURED'
    );
  }

  // Enforce one active pending invitation per patient by revoking stale pending requests first
  await revokePendingLinkRequestsByPatient(supabase, patient.id);

  const rawCode = crypto.randomBytes(12).toString('hex');
  const codeHash = crypto.createHash('sha256').update(rawCode).digest('hex');
  const ttlHours = expiresInHours ?? env.PATIENT_LINK_EXPIRY_HOURS;
  const expiresAt = new Date(Date.now() + ttlHours * 3600000).toISOString();

  const linkRequest = await insertPatientLinkRequest(supabase, {
    patient_id: patient.id,
    initiated_by: user.id,
    target_email: normalizedEmail,
    verification_code_hash: codeHash,
    status: 'pending',
    expires_at: expiresAt,
  });

  return {
    linkRequest,
    verificationCode: rawCode,
  };
}

export async function getPatientLinkRequestsForOwner(supabase, patientId, user) {
  const patient = await getPatientById(supabase, patientId, { includeArchived: isAdminUser(user) });
  if (!isOwnerOrAdmin(user, patient)) {
    throw new ForbiddenError('Only the patient owner or an administrator may view link requests');
  }
  return listPatientLinkRequests(supabase, patientId);
}

export async function getMyPendingPatientLinks(supabase, user) {
  if (!user?.email) {
    throw new ForbiddenError('Authenticated user email is required to view link invitations');
  }
  return listPendingLinkRequestsByEmail(supabase, user.email.trim().toLowerCase());
}

export async function acceptPatientLink(
  supabase,
  { linkId, verificationCode, externalPatientCode, dateOfBirth = null }
) {
  const codeHash = crypto.createHash('sha256').update(verificationCode.trim()).digest('hex');
  return acceptPatientLinkRequestRpc(supabase, {
    linkId,
    codeHash,
    externalPatientCode,
    dateOfBirth,
  });
}

export async function declinePatientLink(supabase, { linkId }) {
  return declinePatientLinkRequestRpc(supabase, { linkId });
}

export async function revokePatientLink(supabase, { patientId, linkId, user }) {
  const patient = await getPatientById(supabase, patientId);
  if (!isOwnerOrAdmin(user, patient)) {
    throw new ForbiddenError('Only the patient owner or an administrator may revoke link requests');
  }
  return revokePatientLinkRequestById(supabase, patientId, linkId);
}

export async function unlinkPatientAccount(supabase, { patientId, user }) {
  if (!isAdminUser(user)) {
    throw new ForbiddenError('Only administrators may unlink a verified patient account');
  }
  return clearPatientUserLinkById(supabase, patientId);
}
