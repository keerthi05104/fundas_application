import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendCreated, sendSuccess } from '../../utils/api-response.js';
import { recordAuditLog } from '../../middleware/audit-log.js';
import { consentSchema, updateProfileSchema } from './profiles.validator.js';
import {
  fetchMyConsents,
  fetchMyProfile,
  patchMyProfile,
  recordConsent,
} from './profiles.service.js';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const profile = await fetchMyProfile(req.supabase, req.user.id);
    return sendSuccess(res, profile);
  })
);

router.patch(
  '/',
  validateBody(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const updated = await patchMyProfile(req.supabase, req.user.id, req.validatedBody);
    await recordAuditLog({
      req,
      action: 'profile.updated',
      resourceType: 'profiles',
      resourceId: req.user.id,
      statusCode: 200,
    });
    return sendSuccess(res, updated, { message: 'Profile updated successfully' });
  })
);

router.get(
  '/consents',
  asyncHandler(async (req, res) => {
    const consents = await fetchMyConsents(req.supabase, req.user);
    return sendSuccess(res, consents);
  })
);

router.post(
  '/consents',
  validateBody(consentSchema),
  asyncHandler(async (req, res) => {
    const consent = await recordConsent(req.supabase, {
      user: req.user,
      payload: req.validatedBody,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    await recordAuditLog({
      req,
      action: 'consent.recorded',
      resourceType: 'user_consents',
      resourceId: consent.id,
      statusCode: 201,
      metadata: {
        consentSubject: consent.consent_subject,
        patientId: consent.patient_id,
        consentType: consent.consent_type,
        granted: consent.granted,
      },
    });
    return sendCreated(res, consent, 'Consent preference recorded');
  })
);

export default router;
