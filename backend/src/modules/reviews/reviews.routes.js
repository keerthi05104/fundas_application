import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { recordAuditLog } from '../../middleware/audit-log.js';
import { CLINICAL_STAFF_ROLES, USER_ROLES } from '../../constants/clinical.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendCreated, sendSuccess } from '../../utils/api-response.js';
import { singleUuidParamSchema } from '../../validators/common.js';
import { createReviewSchema, updateReviewSchema } from './reviews.validator.js';
import {
  createDoctorReview,
  getDoctorReviewDetail,
  updateDoctorReview,
} from './reviews.service.js';

const router = Router();
const reviewIdParams = singleUuidParamSchema('reviewId');

router.use(authenticate);

router.post(
  '/',
  authorize(USER_ROLES.DOCTOR, USER_ROLES.ADMIN),
  validateBody(createReviewSchema),
  asyncHandler(async (req, res) => {
    const review = await createDoctorReview(req.supabase, {
      reviewerId: req.user.id,
      payload: req.validatedBody,
    });
    await recordAuditLog({
      req,
      action: 'doctor_review.created',
      resourceType: 'doctor_reviews',
      resourceId: review.id,
      statusCode: 201,
    });
    return sendCreated(res, review, 'Clinician review recorded');
  })
);

router.get(
  '/:reviewId',
  authorize(...CLINICAL_STAFF_ROLES, USER_ROLES.PATIENT),
  validateParams(reviewIdParams),
  asyncHandler(async (req, res) => {
    const review = await getDoctorReviewDetail(
      req.supabase,
      req.validatedParams.reviewId,
      req.user
    );
    return sendSuccess(res, review);
  })
);

router.patch(
  '/:reviewId',
  authorize(USER_ROLES.DOCTOR, USER_ROLES.ADMIN),
  validateParams(reviewIdParams),
  validateBody(updateReviewSchema),
  asyncHandler(async (req, res) => {
    const updated = await updateDoctorReview(req.supabase, {
      reviewId: req.validatedParams.reviewId,
      payload: req.validatedBody,
    });
    await recordAuditLog({
      req,
      action: 'doctor_review.updated',
      resourceType: 'doctor_reviews',
      resourceId: updated.id,
      statusCode: 200,
    });
    return sendSuccess(res, updated, { message: 'Clinician review updated' });
  })
);

export default router;
