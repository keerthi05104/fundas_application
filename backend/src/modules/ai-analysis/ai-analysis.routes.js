import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { createInferenceRateLimiter } from '../../middleware/rate-limiter.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { SCREENING_ALLOWED_ROLES } from '../../constants/clinical.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendCreated, sendSuccess } from '../../utils/api-response.js';
import { singleUuidParamSchema } from '../../validators/common.js';
import {
  createAiAnalysisSchema,
  postAnalysisMessageSchema,
} from './ai-analysis.validator.js';
import {
  createAiAnalysis,
  getAiAnalysisDetail,
  postAiAnalysisFollowUp,
} from './ai-analysis.service.js';

const router = Router();
const analysisIdParams = singleUuidParamSchema('analysisId');
const limiter = createInferenceRateLimiter();

router.use(authenticate);

router.post(
  '/',
  authorize(...SCREENING_ALLOWED_ROLES),
  limiter,
  validateBody(createAiAnalysisSchema),
  asyncHandler(async (req, res) => {
    const result = await createAiAnalysis(req.supabase, {
      userId: req.user.id,
      payload: req.validatedBody,
    });
    return sendCreated(res, result, 'AI screening explanation session created');
  })
);

router.get(
  '/:analysisId',
  authorize(...SCREENING_ALLOWED_ROLES),
  validateParams(analysisIdParams),
  asyncHandler(async (req, res) => {
    const result = await getAiAnalysisDetail(
      req.supabase,
      req.validatedParams.analysisId
    );
    return sendSuccess(res, result);
  })
);

router.post(
  '/:analysisId/messages',
  authorize(...SCREENING_ALLOWED_ROLES),
  limiter,
  validateParams(analysisIdParams),
  validateBody(postAnalysisMessageSchema),
  asyncHandler(async (req, res) => {
    const result = await postAiAnalysisFollowUp(req.supabase, {
      userId: req.user.id,
      analysisId: req.validatedParams.analysisId,
      payload: req.validatedBody,
    });
    return sendCreated(res, result, 'Follow-up response recorded');
  })
);

export default router;
