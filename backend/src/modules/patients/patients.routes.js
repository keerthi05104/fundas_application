import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { recordAuditLog } from '../../middleware/audit-log.js';
import { CLINICAL_STAFF_ROLES, SCREENING_ALLOWED_ROLES, USER_ROLES } from '../../constants/clinical.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendCreated, sendPaginated, sendSuccess } from '../../utils/api-response.js';
import { singleUuidParamSchema, uuidSchema } from '../../validators/common.js';
import { z } from 'zod';
import {
  acceptPatientLinkSchema,
  archivePatientSchema,
  createPatientSchema,
  deletePatientRequestSchema,
  initiatePatientLinkSchema,
  listPatientsQuerySchema,
  updatePatientSchema,
  upsertMedicalInfoSchema,
} from './patients.validator.js';
import { getPatientById } from './patients.repository.js';
import {
  acceptPatientLink,
  archivePatient,
  createPatient,
  declinePatientLink,
  getConsentsForPatient,
  getMyPendingPatientLinks,
  getPatientDetail,
  getPatientLinkRequestsForOwner,
  getPatientLongitudinalTimeline,
  getPatients,
  initiatePatientLink,
  recordPatientMedicalInfo,
  requestPatientDeletion,
  revokePatientLink,
  unlinkPatientAccount,
  updatePatient,
} from './patients.service.js';
import { getScreeningsForPatient } from '../screenings/screenings.service.js';
import { getReportsForPatient } from '../reports/reports.service.js';
import { getRetinalImagesList } from '../images/images.service.js';

const router = Router();
const patientIdParams = singleUuidParamSchema('patientId');
const linkIdParams = singleUuidParamSchema('linkId');
const patientAndLinkParams = z.object({
  patientId: uuidSchema,
  linkId: uuidSchema,
});
const READ_ALLOWED_ROLES = [...SCREENING_ALLOWED_ROLES];

router.use(authenticate);

// ============================================================================
// PATIENT-SIDE LINK INVITATION ACCEPTANCE / DECLINE (authenticated user email)
// ============================================================================

router.get(
  '/link-requests/mine',
  asyncHandler(async (req, res) => {
    const requests = await getMyPendingPatientLinks(req.supabase, req.user);
    return sendSuccess(res, requests);
  })
);

router.post(
  '/link-requests/:linkId/accept',
  validateParams(linkIdParams),
  validateBody(acceptPatientLinkSchema),
  asyncHandler(async (req, res) => {
    const result = await acceptPatientLink(req.supabase, {
      linkId: req.validatedParams.linkId,
      verificationCode: req.validatedBody.verificationCode,
      externalPatientCode: req.validatedBody.externalPatientCode,
      dateOfBirth: req.validatedBody.dateOfBirth ?? null,
    });
    await recordAuditLog({
      req,
      action: 'patient.link_accepted',
      resourceType: 'patient_link_requests',
      resourceId: req.validatedParams.linkId,
      statusCode: 200,
      metadata: { patientId: result?.patient_id || null },
    });
    return sendSuccess(res, result, { message: 'Patient account link accepted' });
  })
);

router.post(
  '/link-requests/:linkId/decline',
  validateParams(linkIdParams),
  asyncHandler(async (req, res) => {
    const result = await declinePatientLink(req.supabase, {
      linkId: req.validatedParams.linkId,
    });
    await recordAuditLog({
      req,
      action: 'patient.link_declined',
      resourceType: 'patient_link_requests',
      resourceId: req.validatedParams.linkId,
      statusCode: 200,
      metadata: { patientId: result?.patient_id || null },
    });
    return sendSuccess(res, result, { message: 'Patient account link declined' });
  })
);

// ============================================================================
// PATIENT CRUD & LIFECYCLE
// ============================================================================

router.post(
  '/',
  authorize(...SCREENING_ALLOWED_ROLES),
  validateBody(createPatientSchema),
  asyncHandler(async (req, res) => {
    const patient = await createPatient(req.supabase, req.user.id, req.validatedBody);
    await recordAuditLog({
      req,
      action: 'patient.created',
      resourceType: 'patients',
      resourceId: patient.id,
      statusCode: 201,
      metadata: {
        consentStatus: patient.consent_status,
        retentionUntil: patient.retention_until,
      },
    });
    return sendCreated(res, patient, 'Patient profile created');
  })
);

router.get(
  '/',
  authorize(...READ_ALLOWED_ROLES),
  validateQuery(listPatientsQuerySchema),
  asyncHandler(async (req, res) => {
    const { items, total } = await getPatients(req.supabase, req.validatedQuery, req.user);
    return sendPaginated(res, items, {
      page: req.validatedQuery.page,
      limit: req.validatedQuery.limit,
      total,
    });
  })
);

router.get(
  '/:patientId',
  authorize(...READ_ALLOWED_ROLES),
  validateParams(patientIdParams),
  asyncHandler(async (req, res) => {
    const patient = await getPatientDetail(
      req.supabase,
      req.validatedParams.patientId,
      req.user
    );
    return sendSuccess(res, patient);
  })
);

router.patch(
  '/:patientId',
  authorize(...CLINICAL_STAFF_ROLES),
  validateParams(patientIdParams),
  validateBody(updatePatientSchema),
  asyncHandler(async (req, res) => {
    try {
      const updated = await updatePatient(
        req.supabase,
        req.validatedParams.patientId,
        req.validatedBody,
        req.user
      );
      await recordAuditLog({
        req,
        action: 'patient.updated',
        resourceType: 'patients',
        resourceId: updated.id,
        statusCode: 200,
        metadata: {
          updatedFields: Object.keys(req.validatedBody),
        },
      });
      return sendSuccess(res, updated, { message: 'Patient profile updated' });
    } catch (err) {
      if (err?.statusCode === 403 || err?.code === '42501') {
        await recordAuditLog({
          req,
          action: 'patient.unauthorized_update_attempt',
          resourceType: 'patients',
          resourceId: req.validatedParams.patientId,
          statusCode: 403,
        });
      }
      throw err;
    }
  })
);

router.delete(
  '/:patientId',
  authorize(...CLINICAL_STAFF_ROLES),
  validateParams(patientIdParams),
  validateBody(deletePatientRequestSchema),
  asyncHandler(async (req, res) => {
    try {
      const requested = await requestPatientDeletion(
        req.supabase,
        req.validatedParams.patientId,
        {
          user: req.user,
          reason: req.validatedBody?.reason || null,
        }
      );
      await recordAuditLog({
        req,
        action: 'patient.deletion_requested',
        resourceType: 'patients',
        resourceId: requested.id,
        statusCode: 200,
        metadata: {
          recordStatus: requested.record_status,
          retentionUntil: requested.retention_until,
        },
      });
      return sendSuccess(res, requested, {
        message:
          'Patient deletion request recorded; record is now read-only and clinical history is preserved under retention policy',
      });
    } catch (err) {
      if (err?.statusCode === 403 || err?.code === '42501') {
        await recordAuditLog({
          req,
          action: 'patient.unauthorized_deletion_attempt',
          resourceType: 'patients',
          resourceId: req.validatedParams.patientId,
          statusCode: 403,
        });
      }
      throw err;
    }
  })
);

router.post(
  '/:patientId/archive',
  authorize(USER_ROLES.ADMIN),
  validateParams(patientIdParams),
  validateBody(archivePatientSchema),
  asyncHandler(async (req, res) => {
    const archived = await archivePatient(req.supabase, req.validatedParams.patientId, {
      user: req.user,
      overrideRetentionReason: req.validatedBody?.overrideRetentionReason || null,
    });
    await recordAuditLog({
      req,
      action: 'patient.archived',
      resourceType: 'patients',
      resourceId: archived.id,
      statusCode: 200,
      metadata: {
        patientId: archived.id,
        externalPatientCode: archived.external_patient_code,
        archivedBy: req.user.id,
        archivedAt: archived.archived_at,
        retentionUntil: archived.retention_until,
        retentionOverrideUsed: Boolean(
          archived.retention_until && new Date(archived.retention_until).getTime() > Date.now()
        ),
        overrideRetentionReason: req.validatedBody?.overrideRetentionReason || null,
      },
    });
    return sendSuccess(res, archived, {
      message: 'Patient record archived without physical deletion',
    });
  })
);

// ============================================================================
// OWNER/ADMIN LINK INITIATION, REVOCATION & ADMIN UNLINK
// ============================================================================

router.get(
  '/:patientId/link-requests',
  authorize(...CLINICAL_STAFF_ROLES),
  validateParams(patientIdParams),
  asyncHandler(async (req, res) => {
    const requests = await getPatientLinkRequestsForOwner(
      req.supabase,
      req.validatedParams.patientId,
      req.user
    );
    return sendSuccess(res, requests);
  })
);

router.post(
  '/:patientId/link-requests',
  authorize(...CLINICAL_STAFF_ROLES),
  validateParams(patientIdParams),
  validateBody(initiatePatientLinkSchema),
  asyncHandler(async (req, res) => {
    const result = await initiatePatientLink(req.supabase, {
      patientId: req.validatedParams.patientId,
      user: req.user,
      targetEmail: req.validatedBody.targetEmail,
      expiresInHours: req.validatedBody.expiresInHours,
    });
    await recordAuditLog({
      req,
      action: 'patient.link_initiated',
      resourceType: 'patient_link_requests',
      resourceId: result.linkRequest.id,
      statusCode: 201,
      metadata: { patientId: req.validatedParams.patientId },
    });
    return sendCreated(res, result, 'Patient account link invitation created');
  })
);

router.post(
  '/:patientId/link-requests/:linkId/revoke',
  authorize(...CLINICAL_STAFF_ROLES),
  validateParams(patientAndLinkParams),
  asyncHandler(async (req, res) => {
    const revoked = await revokePatientLink(req.supabase, {
      patientId: req.validatedParams.patientId,
      linkId: req.validatedParams.linkId,
      user: req.user,
    });
    await recordAuditLog({
      req,
      action: 'patient.link_revoked',
      resourceType: 'patient_link_requests',
      resourceId: revoked.id,
      statusCode: 200,
      metadata: { patientId: req.validatedParams.patientId },
    });
    return sendSuccess(res, revoked, { message: 'Patient account link invitation revoked' });
  })
);

router.delete(
  '/:patientId/link',
  authorize(USER_ROLES.ADMIN),
  validateParams(patientIdParams),
  asyncHandler(async (req, res) => {
    const unlinked = await unlinkPatientAccount(req.supabase, {
      patientId: req.validatedParams.patientId,
      user: req.user,
    });
    await recordAuditLog({
      req,
      action: 'patient.link_removed_by_admin',
      resourceType: 'patients',
      resourceId: unlinked.id,
      statusCode: 200,
    });
    return sendSuccess(res, unlinked, { message: 'Patient account link removed' });
  })
);

// ============================================================================
// MEDICAL INFORMATION & RELATED PATIENT CLINICAL RECORDS
// ============================================================================

router.put(
  '/:patientId/medical-info',
  authorize(...CLINICAL_STAFF_ROLES),
  validateParams(patientIdParams),
  validateBody(upsertMedicalInfoSchema),
  asyncHandler(async (req, res) => {
    try {
      const record = await recordPatientMedicalInfo(req.supabase, {
        patientId: req.validatedParams.patientId,
        user: req.user,
        payload: req.validatedBody,
      });
      await recordAuditLog({
        req,
        action: 'patient.medical_info_recorded',
        resourceType: 'patient_medical_information',
        resourceId: record.id,
        statusCode: 200,
        metadata: {
          patientId: req.validatedParams.patientId,
          recordedFields: Object.keys(req.validatedBody),
        },
      });
      return sendSuccess(res, record, { message: 'Patient medical metadata recorded' });
    } catch (err) {
      if (err?.statusCode === 403 || err?.code === '42501') {
        await recordAuditLog({
          req,
          action: 'patient.unauthorized_medical_info_attempt',
          resourceType: 'patient_medical_information',
          resourceId: req.validatedParams.patientId,
          statusCode: 403,
        });
      }
      throw err;
    }
  })
);

router.get(
  '/:patientId/timeline',
  authorize(...READ_ALLOWED_ROLES),
  validateParams(patientIdParams),
  asyncHandler(async (req, res) => {
    const timeline = await getPatientLongitudinalTimeline(
      req.supabase,
      req.validatedParams.patientId,
      req.user
    );
    return sendSuccess(res, timeline);
  })
);

router.get(
  '/:patientId/screenings',
  authorize(...READ_ALLOWED_ROLES),
  validateParams(patientIdParams),
  asyncHandler(async (req, res) => {
    const screenings = await getScreeningsForPatient(
      req.supabase,
      req.validatedParams.patientId,
      req.user
    );
    return sendSuccess(res, screenings);
  })
);

router.get(
  '/:patientId/images',
  authorize(...READ_ALLOWED_ROLES),
  validateParams(patientIdParams),
  asyncHandler(async (req, res) => {
    await getPatientById(req.supabase, req.validatedParams.patientId, {
      includeArchived: req.user.roles.includes(USER_ROLES.ADMIN),
    });
    const { items, total } = await getRetinalImagesList(
      req.supabase,
      {
        patientId: req.validatedParams.patientId,
        page: 1,
        limit: 100,
      },
      req.user
    );
    return sendSuccess(res, items, { meta: { total } });
  })
);

router.get(
  '/:patientId/consents',
  authorize(...READ_ALLOWED_ROLES),
  validateParams(patientIdParams),
  asyncHandler(async (req, res) => {
    const consents = await getConsentsForPatient(
      req.supabase,
      req.validatedParams.patientId,
      req.user
    );
    return sendSuccess(res, consents);
  })
);

router.get(
  '/:patientId/reports',
  authorize(...READ_ALLOWED_ROLES),
  validateParams(patientIdParams),
  asyncHandler(async (req, res) => {
    const reports = await getReportsForPatient(
      req.supabase,
      req.validatedParams.patientId,
      req.user
    );
    return sendSuccess(res, reports);
  })
);

export default router;
