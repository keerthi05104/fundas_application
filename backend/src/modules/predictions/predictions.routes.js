import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { createInferenceRateLimiter } from '../../middleware/rate-limiter.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { recordAuditLog } from '../../middleware/audit-log.js';
import { CLINICAL_STAFF_ROLES, USER_ROLES } from '../../constants/clinical.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendCreated, sendSuccess } from '../../utils/api-response.js';
import { singleUuidParamSchema } from '../../validators/common.js';
import { analyzePredictionSchema } from './predictions.validator.js';
import {
  analyzeRetinalImagePrediction,
  getPredictionDetail,
} from './predictions.service.js';

const router = Router();
const predictionIdParams = singleUuidParamSchema('predictionId');
const inferenceLimiter = createInferenceRateLimiter();

router.use(authenticate);

router.post(
  '/analyze',
  authorize(...CLINICAL_STAFF_ROLES),
  inferenceLimiter,
  validateBody(analyzePredictionSchema),
  asyncHandler(async (req, res) => {
    const prediction = await analyzeRetinalImagePrediction(req.supabase, {
      userId: req.user.id,
      ...req.validatedBody,
    });
    await recordAuditLog({
      req,
      action: 'prediction.analyzed',
      resourceType: 'predictions',
      resourceId: prediction.id,
      statusCode: 201,
      metadata: {
        screeningSessionId: prediction.screening_session_id,
        drGrade: prediction.dr_grade,
        glaucomaDetected: prediction.glaucoma_detected,
        modelVersionId: prediction.model_version_id,
      },
    });
    return sendCreated(res, prediction, 'Retinal model prediction completed');
  })
);

router.get(
  '/:predictionId',
  authorize(...CLINICAL_STAFF_ROLES, USER_ROLES.PATIENT),
  validateParams(predictionIdParams),
  asyncHandler(async (req, res) => {
    const prediction = await getPredictionDetail(
      req.supabase,
      req.validatedParams.predictionId,
      req.user
    );
    return sendSuccess(res, prediction);
  })
);

export default router;
