import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { createImageUploadMiddleware } from '../../middleware/upload.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { recordAuditLog } from '../../middleware/audit-log.js';
import { CLINICAL_STAFF_ROLES, USER_ROLES } from '../../constants/clinical.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendCreated, sendPaginated, sendSuccess } from '../../utils/api-response.js';
import { singleUuidParamSchema } from '../../validators/common.js';
import {
  listImagesQuerySchema,
  qualityAssessmentSchema,
  uploadImageBodySchema,
} from './images.validator.js';
import {
  deleteRetinalImage,
  getRetinalImagesList,
  getRetinalImageWithSignedUrl,
  recordImageQualityAssessment,
  uploadRetinalImage,
} from './images.service.js';

const router = Router();
const imageIdParams = singleUuidParamSchema('imageId');
const singleUpload = createImageUploadMiddleware({ maxFiles: 1 });

router.use(authenticate);

router.get(
  '/',
  authorize(...CLINICAL_STAFF_ROLES, USER_ROLES.PATIENT),
  validateQuery(listImagesQuerySchema),
  asyncHandler(async (req, res) => {
    const { items, total } = await getRetinalImagesList(
      req.supabase,
      req.validatedQuery,
      req.user
    );
    return sendPaginated(res, items, {
      page: req.validatedQuery.page,
      limit: req.validatedQuery.limit,
      total,
    });
  })
);

router.post(
  '/upload',
  authorize(...CLINICAL_STAFF_ROLES),
  singleUpload,
  validateBody(uploadImageBodySchema),
  asyncHandler(async (req, res) => {
    const result = await uploadRetinalImage(req.supabase, {
      userId: req.user.id,
      file: req.file,
      metadata: req.validatedBody,
    });
    await recordAuditLog({
      req,
      action: 'image.uploaded',
      resourceType: 'retinal_images',
      resourceId: result.id,
      statusCode: 201,
      metadata: {
        patientId: result.patient_id,
        screeningSessionId: result.screening_session_id,
        eyeSide: result.eye_side,
      },
    });
    return sendCreated(res, result, 'Retinal image uploaded to private storage');
  })
);

router.get(
  '/:imageId',
  authorize(...CLINICAL_STAFF_ROLES, USER_ROLES.PATIENT),
  validateParams(imageIdParams),
  asyncHandler(async (req, res) => {
    const image = await getRetinalImageWithSignedUrl(
      req.supabase,
      req.validatedParams.imageId,
      req.user
    );
    return sendSuccess(res, image);
  })
);

router.post(
  '/:imageId/quality',
  authorize(...CLINICAL_STAFF_ROLES),
  validateParams(imageIdParams),
  validateBody(qualityAssessmentSchema),
  asyncHandler(async (req, res) => {
    const assessment = await recordImageQualityAssessment(req.supabase, {
      userId: req.user.id,
      imageId: req.validatedParams.imageId,
      payload: req.validatedBody,
    });
    return sendCreated(res, assessment, 'Image quality assessment recorded');
  })
);

router.delete(
  '/:imageId',
  authorize(...CLINICAL_STAFF_ROLES),
  validateParams(imageIdParams),
  asyncHandler(async (req, res) => {
    const deleted = await deleteRetinalImage(req.supabase, req.validatedParams.imageId);
    await recordAuditLog({
      req,
      action: 'image.deleted',
      resourceType: 'retinal_images',
      resourceId: deleted.id,
      statusCode: 200,
    });
    return sendSuccess(res, deleted, { message: 'Retinal image deleted securely' });
  })
);

export default router;
