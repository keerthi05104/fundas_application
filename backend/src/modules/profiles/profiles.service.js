import { USER_ROLES } from '../../constants/clinical.js';
import { sanitizeConsentForActor } from '../../utils/actor-projection.js';
import { ForbiddenError } from '../../utils/errors.js';
import { getPatientById } from '../patients/patients.repository.js';
import {
  getProfileById,
  getUserRoles,
  insertUserConsent,
  listLinkedPatientConsents,
  listUserConsents,
  updateProfileById,
} from './profiles.repository.js';

export async function fetchMyProfile(supabase, userId) {
  const [profile, roles] = await Promise.all([
    getProfileById(supabase, userId),
    getUserRoles(supabase, userId),
  ]);

  const activeRoles = roles.map((r) => r.role);
  return {
    ...profile,
    roles: activeRoles.length > 0 ? activeRoles : [USER_ROLES.UNAUTHORIZED_USER],
  };
}

export async function patchMyProfile(supabase, userId, payload) {
  const dbUpdates = {};
  if (payload.fullName !== undefined) dbUpdates.full_name = payload.fullName;
  if (payload.phone !== undefined) dbUpdates.phone = payload.phone;
  if (payload.organization !== undefined) dbUpdates.organization = payload.organization;
  if (payload.licenseNumber !== undefined) dbUpdates.license_number = payload.licenseNumber;
  if (payload.specialization !== undefined) dbUpdates.specialization = payload.specialization;
  if (payload.avatarUrl !== undefined) dbUpdates.avatar_url = payload.avatarUrl;

  return updateProfileById(supabase, userId, dbUpdates);
}

export async function recordConsent(supabase, { user, payload, ipAddress, userAgent }) {
  const consentSubject =
    payload.consentSubject || (payload.patientId ? 'patient_clinical' : 'user_platform');

  if (payload.patientId) {
    // Verify caller has RLS access to this patient before linking any consent record
    const patient = await getPatientById(supabase, payload.patientId);
    const isAdmin = Boolean(user?.roles?.includes(USER_ROLES.ADMIN));
    const isAuthorizedSubject = isAdmin || patient.owner_user_id === user.id;

    if (!isAuthorizedSubject) {
      throw new ForbiddenError('You are not authorized to record consent for this patient');
    }
  }

  const nowIso = new Date().toISOString();
  return insertUserConsent(supabase, {
    user_id: user.id,
    recorded_by: user.id,
    patient_id: payload.patientId || null,
    consent_subject: consentSubject,
    consent_type: payload.consentType,
    consent_version: payload.consentVersion,
    granted: payload.granted,
    granted_at: payload.granted ? nowIso : null,
    revoked_at: payload.granted ? null : nowIso,
    ip_address: ipAddress || null,
    user_agent: userAgent || null,
    metadata: payload.metadata || {},
  });
}

export async function fetchMyConsents(supabase, user) {
  const [ownConsents, linkedConsents] = await Promise.all([
    listUserConsents(supabase, user.id),
    listLinkedPatientConsents(supabase, user.id),
  ]);

  const mergedMap = new Map();
  for (const row of [...ownConsents, ...linkedConsents]) {
    mergedMap.set(row.id, sanitizeConsentForActor(row, user));
  }

  return Array.from(mergedMap.values()).sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  );
}
