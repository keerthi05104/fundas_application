import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { recordAuditLog } from '../../middleware/audit-log.js';
import { CLINICAL_STAFF_ROLES, USER_ROLES } from '../../constants/clinical.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendCreated, sendPaginated, sendSuccess } from '../../utils/api-response.js';
import { singleUuidParamSchema } from '../../validators/common.js';
import {
  createBatchScreeningSchema,
  createScreeningSchema,
  listBatchesQuerySchema,
  listScreeningsQuerySchema,
  retryBatchSchema,
  validateCsvMappingSchema,
} from './screenings.validator.js';
import {
  createAndProcessBatchScreening,
  createScreeningSession,
  getBatchesList,
  getBatchScreeningStatus,
  getScreeningDetail,
  getScreeningSessions,
  retryFailedBatchItems,
  validateCsvPatientMapping,
} from './screenings.service.js';
import { getScreeningPredictions } from '../predictions/predictions.service.js';

const router = Router();
const screeningIdParams = singleUuidParamSchema('screeningId');
const batchIdParams = singleUuidParamSchema('batchId');

router.use(authenticate);

router.post(
  '/',
  authorize(...CLINICAL_STAFF_ROLES),
  validateBody(createScreeningSchema),
  asyncHandler(async (req, res) => {
    const screening = await createScreeningSession(req.supabase, {
      userId: req.user.id,
      payload: req.validatedBody,
    });
    await recordAuditLog({
      req,
      action: 'screening.created',
      resourceType: 'screening_sessions',
      resourceId: screening.id,
      statusCode: 201,
    });
    return sendCreated(res, screening, 'Screening session created');
  })
);

router.get(
  '/',
  authorize(...CLINICAL_STAFF_ROLES, USER_ROLES.PATIENT),
  validateQuery(listScreeningsQuerySchema),
  asyncHandler(async (req, res) => {
    const { items, total } = await getScreeningSessions(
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

router.get(
  '/batches',
  authorize(...CLINICAL_STAFF_ROLES),
  validateQuery(listBatchesQuerySchema),
  asyncHandler(async (req, res) => {
    const { items, total } = await getBatchesList(req.supabase, req.validatedQuery);
    return sendPaginated(res, items, {
      page: req.validatedQuery.page,
      limit: req.validatedQuery.limit,
      total,
    });
  })
);

router.post(
  '/batches/validate-mapping',
  authorize(...CLINICAL_STAFF_ROLES),
  validateBody(validateCsvMappingSchema),
  asyncHandler(async (req, res) => {
    const validation = await validateCsvPatientMapping(
      req.supabase,
      req.validatedBody.rows
    );
    return sendSuccess(res, validation);
  })
);

router.post(
  '/batches',
  authorize(...CLINICAL_STAFF_ROLES),
  validateBody(createBatchScreeningSchema),
  asyncHandler(async (req, res) => {
    const batch = await createAndProcessBatchScreening(req.supabase, {
      userId: req.user.id,
      payload: req.validatedBody,
    });
    await recordAuditLog({
      req,
      action: 'screening_batch.processed',
      resourceType: 'screening_batches',
      resourceId: batch.id,
      statusCode: 201,
      metadata: {
        totalImages: batch.total_images,
        processedImages: batch.processed_images,
        failedImages: batch.failed_images,
      },
    });
    return sendCreated(res, batch, 'Batch screening processed');
  })
);

router.post(
  '/batches/:batchId/retry',
  authorize(...CLINICAL_STAFF_ROLES),
  validateParams(batchIdParams),
  validateBody(retryBatchSchema),
  asyncHandler(async (req, res) => {
    const batch = await retryFailedBatchItems(req.supabase, {
      userId: req.user.id,
      batchId: req.validatedParams.batchId,
      payload: req.validatedBody,
    });
    await recordAuditLog({
      req,
      action: 'screening_batch.retried',
      resourceType: 'screening_batches',
      resourceId: batch.id,
      statusCode: 200,
    });
    return sendSuccess(res, batch, { message: 'Failed batch items retried' });
  })
);

router.get(
  '/batches/:batchId',
  authorize(...CLINICAL_STAFF_ROLES),
  validateParams(batchIdParams),
  asyncHandler(async (req, res) => {
    const batch = await getBatchScreeningStatus(
      req.supabase,
      req.validatedParams.batchId
    );
    return sendSuccess(res, batch);
  })
);

router.get(
  '/:screeningId',
  authorize(...CLINICAL_STAFF_ROLES, USER_ROLES.PATIENT),
  validateParams(screeningIdParams),
  asyncHandler(async (req, res) => {
    const detail = await getScreeningDetail(
      req.supabase,
      req.validatedParams.screeningId,
      req.user
    );
    return sendSuccess(res, detail);
  })
);

router.get(
  '/:screeningId/predictions',
  authorize(...CLINICAL_STAFF_ROLES, USER_ROLES.PATIENT),
  validateParams(screeningIdParams),
  asyncHandler(async (req, res) => {
    const predictions = await getScreeningPredictions(
      req.supabase,
      req.validatedParams.screeningId,
      req.user
    );
    return sendSuccess(res, predictions);
  })
);

export default router;
