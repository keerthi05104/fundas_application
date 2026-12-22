import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validateBody } from '../../middleware/validate.js';
import { CLINICAL_STAFF_ROLES, USER_ROLES } from '../../constants/clinical.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendCreated, sendSuccess } from '../../utils/api-response.js';
import {
  createComparisonSchema,
  createEvaluationRunSchema,
  createFairnessEvaluationSchema,
  registerDatasetSchema,
  registerModelVersionSchema,
} from './research.validator.js';
import {
  createComparison,
  createResearchDataset,
  listComparisons,
  listEvaluations,
  listFairnessEvaluations,
  listRegisteredModels,
  listResearchDatasets,
  recordEvaluationRun,
  recordFairnessEvaluation,
  registerModelAndVersion,
} from './research.service.js';

const router = Router();

router.use(authenticate);
router.use(authorize(...CLINICAL_STAFF_ROLES, USER_ROLES.RESEARCHER));

router.get(
  '/models',
  asyncHandler(async (req, res) => {
    const models = await listRegisteredModels(req.supabase);
    return sendSuccess(res, models);
  })
);

router.post(
  '/models',
  authorize(USER_ROLES.RESEARCHER, USER_ROLES.ADMIN),
  validateBody(registerModelVersionSchema),
  asyncHandler(async (req, res) => {
    const result = await registerModelAndVersion(req.validatedBody);
    return sendCreated(res, result, 'Model version registered (inactive by default)');
  })
);

router.get(
  '/datasets',
  asyncHandler(async (req, res) => {
    const datasets = await listResearchDatasets(req.supabase);
    return sendSuccess(res, datasets);
  })
);

router.post(
  '/datasets',
  authorize(USER_ROLES.RESEARCHER, USER_ROLES.ADMIN),
  validateBody(registerDatasetSchema),
  asyncHandler(async (req, res) => {
    const dataset = await createResearchDataset(req.validatedBody);
    return sendCreated(res, dataset, 'Research dataset registered');
  })
);

router.get(
  '/evaluations',
  asyncHandler(async (req, res) => {
    const evaluations = await listEvaluations(req.supabase, {
      modelVersionId: req.query.modelVersionId || null,
      externalOnly: req.query.externalOnly === 'true',
    });
    return sendSuccess(res, evaluations);
  })
);

router.post(
  '/evaluations',
  authorize(USER_ROLES.RESEARCHER, USER_ROLES.ADMIN),
  validateBody(createEvaluationRunSchema),
  asyncHandler(async (req, res) => {
    const result = await recordEvaluationRun(req.user.id, req.validatedBody);
    return sendCreated(res, result, 'Evaluation run recorded');
  })
);

router.get(
  '/comparisons',
  asyncHandler(async (req, res) => {
    const comparisons = await listComparisons(req.supabase);
    return sendSuccess(res, comparisons);
  })
);

router.post(
  '/comparisons',
  authorize(USER_ROLES.RESEARCHER, USER_ROLES.ADMIN),
  validateBody(createComparisonSchema),
  asyncHandler(async (req, res) => {
    const comparison = await createComparison(req.user.id, req.validatedBody);
    return sendCreated(res, comparison, 'Model comparison recorded');
  })
);

router.get(
  '/fairness',
  asyncHandler(async (req, res) => {
    const rows = await listFairnessEvaluations(req.supabase, {
      modelVersionId: req.query.modelVersionId || null,
    });
    return sendSuccess(res, rows);
  })
);

router.post(
  '/fairness',
  authorize(USER_ROLES.RESEARCHER, USER_ROLES.ADMIN),
  validateBody(createFairnessEvaluationSchema),
  asyncHandler(async (req, res) => {
    const row = await recordFairnessEvaluation(req.validatedBody);
    return sendCreated(res, row, 'Fairness evaluation summary recorded');
  })
);

export default router;
