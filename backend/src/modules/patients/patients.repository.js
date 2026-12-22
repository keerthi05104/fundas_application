import { getPaginationRange } from '../../utils/pagination.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';

/**
 * Strips PostgREST logic/operator metacharacters and escapes LIKE wildcards
 * so user search terms cannot alter `.or()` filter semantics.
 */
export function sanitizePostgrestSearch(rawSearch) {
  if (!rawSearch || typeof rawSearch !== 'string') return '';
  return rawSearch
    .trim()
    .replace(/[,().;:"'\\*]/g, ' ')
    .replace(/[%_]/g, '\\$&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

export async function insertPatient(supabase, row) {
  const { data, error } = await supabase
    .from('patients')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function listPatients(
  supabase,
  { page, limit, search, consentStatus, recordStatus = null }
) {
  const { from, to } = getPaginationRange(page, limit);
  let query = supabase
    .from('patients')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (recordStatus === 'active') {
    query = query.is('deleted_at', null).eq('record_status', 'active');
  } else if (recordStatus === 'deletion_requested') {
    query = query.is('deleted_at', null).eq('record_status', 'deletion_requested');
  } else if (recordStatus === 'archived') {
    query = query.eq('record_status', 'archived');
  } else if (recordStatus !== 'all') {
    // Default view keeps both active and read-only deletion-requested records visible
    query = query.is('deleted_at', null).in('record_status', ['active', 'deletion_requested']);
  }

  if (consentStatus) {
    query = query.eq('consent_status', consentStatus);
  }

  const safeSearch = sanitizePostgrestSearch(search);
  if (safeSearch) {
    const pattern = `"%${safeSearch}%"`;
    query = query.or(`full_name.ilike.${pattern},external_patient_code.ilike.${pattern}`);
  }

  const { data, error, count } = await query;
  if (error) throw error;
  return { items: data || [], total: count || 0 };
}

export async function getPatientById(supabase, patientId, { includeArchived = false } = {}) {
  let query = supabase
    .from('patients')
    .select('*')
    .eq('id', patientId);

  if (!includeArchived) {
    query = query.is('deleted_at', null);
  }

  const { data, error } = await query.maybeSingle();

  if (error) throw error;
  if (!data) throw new NotFoundError(`Patient not found: ${patientId}`);
  return data;
}

export async function updatePatientById(supabase, patientId, updates) {
  const { data, error } = await supabase
    .from('patients')
    .update(updates)
    .eq('id', patientId)
    .is('deleted_at', null)
    .select('*')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new NotFoundError(`Patient not found: ${patientId}`);
  return data;
}

export async function requestPatientDeletionById(
  supabase,
  patientId,
  { requestedBy, reason = null }
) {
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('patients')
    .update({
      record_status: 'deletion_requested',
      deletion_requested_at: nowIso,
      deletion_requested_by: requestedBy,
      deletion_reason: reason,
    })
    .eq('id', patientId)
    .is('deleted_at', null)
    .select(
      'id, external_patient_code, record_status, deletion_requested_at, retention_until'
    )
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new NotFoundError(`Patient not found or already archived: ${patientId}`);
  return data;
}

export async function archivePatientById(supabase, patientId, { archivedBy }) {
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('patients')
    .update({
      record_status: 'archived',
      archived_at: nowIso,
      archived_by: archivedBy,
      deleted_at: nowIso,
    })
    .eq('id', patientId)
    .is('deleted_at', null)
    .select('id, external_patient_code, record_status, archived_at, deleted_at, retention_until')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new NotFoundError(`Patient not found or already archived: ${patientId}`);
  return data;
}

export async function insertMedicalInformation(supabase, row) {
  const { data, error } = await supabase
    .from('patient_medical_information')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function getLatestMedicalInformation(supabase, patientId) {
  const { data, error } = await supabase
    .from('patient_medical_information')
    .select('*')
    .eq('patient_id', patientId)
    .order('recorded_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function listPatientTimelineRecords(supabase, patientId) {
  const { data: screenings, error: scrErr } = await supabase
    .from('screening_sessions')
    .select('id, screening_date, screening_type, status, left_eye_image_id, right_eye_image_id')
    .eq('patient_id', patientId)
    .order('screening_date', { ascending: true });
  if (scrErr) throw scrErr;

  const { data: preds, error: predErr } = await supabase
    .from('predictions')
    .select(
      'id, screening_session_id, eye_side, dr_grade, dr_label, dr_confidence, glaucoma_detected, glaucoma_probability, uncertain_prediction, predicted_at, model_version_id'
    )
    .eq('patient_id', patientId)
    .eq('status', 'completed')
    .order('predicted_at', { ascending: true });
  if (predErr) throw predErr;

  return { screenings: screenings || [], predictions: preds || [] };
}

export async function insertPatientLinkRequest(supabase, row) {
  const { data, error } = await supabase
    .from('patient_link_requests')
    .insert(row)
    .select('id, patient_id, initiated_by, target_email, status, expires_at, created_at')
    .single();
  if (error) throw error;
  return data;
}

export async function listPatientLinkRequests(supabase, patientId) {
  const { data, error } = await supabase
    .from('patient_link_requests')
    .select('id, patient_id, initiated_by, target_email, target_user_id, status, expires_at, responded_at, created_at')
    .eq('patient_id', patientId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function listPendingLinkRequestsByEmail(supabase, targetEmail) {
  const { data, error } = await supabase
    .from('patient_link_requests')
    .select('id, patient_id, target_email, status, expires_at, created_at')
    .ilike('target_email', targetEmail)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function revokePendingLinkRequestsByPatient(supabase, patientId) {
  const { error } = await supabase
    .from('patient_link_requests')
    .update({ status: 'revoked' })
    .eq('patient_id', patientId)
    .eq('status', 'pending');
  if (error) throw error;
}

export async function revokePatientLinkRequestById(supabase, patientId, linkId) {
  const { data, error } = await supabase
    .from('patient_link_requests')
    .update({ status: 'revoked' })
    .eq('id', linkId)
    .eq('patient_id', patientId)
    .eq('status', 'pending')
    .select('id, patient_id, status, updated_at')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new NotFoundError(`Pending link request not found: ${linkId}`);
  return data;
}

export async function acceptPatientLinkRequestRpc(
  supabase,
  { linkId, codeHash, externalPatientCode, dateOfBirth = null }
) {
  const { data, error } = await supabase.rpc('accept_patient_link_request', {
    p_link_id: linkId,
    p_code_hash: codeHash,
    p_external_patient_code: externalPatientCode,
    p_date_of_birth: dateOfBirth || null,
  });
  if (error) throw error;

  const result = Array.isArray(data) ? data[0] : data;
  if (!result) {
    throw new NotFoundError(`Patient link request not found: ${linkId}`);
  }
  if (result.status === 'expired') {
    throw new ConflictError('Patient link request has expired', {
      code: 'LINK_REQUEST_EXPIRED',
    });
  }
  if (result.status === 'locked') {
    throw new ForbiddenError(
      'Too many failed verification attempts; patient link invitation has been revoked',
      { code: 'LINK_REQUEST_LOCKED' }
    );
  }
  if (result.status === 'invalid_verification') {
    throw new ForbiddenError(
      'Invalid verification code or patient identity details',
      { code: 'INVALID_LINK_VERIFICATION' }
    );
  }
  if (result.status !== 'accepted') {
    throw new BadRequestError('Unable to complete patient link request');
  }

  return result;
}

export async function declinePatientLinkRequestRpc(supabase, { linkId }) {
  const { data, error } = await supabase.rpc('decline_patient_link_request', {
    p_link_id: linkId,
  });
  if (error) throw error;
  return Array.isArray(data) ? data[0] : data;
}

export async function clearPatientUserLinkById(supabase, patientId) {
  const { data, error } = await supabase
    .from('patients')
    .update({ patient_user_id: null })
    .eq('id', patientId)
    .is('deleted_at', null)
    .select('id, external_patient_code, patient_user_id, updated_at')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError(`Patient not found: ${patientId}`);
  return data;
}

export async function listConsentsForPatient(supabase, patientId) {
  const { data, error } = await supabase
    .from('user_consents')
    .select('*')
    .eq('patient_id', patientId)
    .in('consent_subject', ['patient_clinical', 'research_participation'])
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}
