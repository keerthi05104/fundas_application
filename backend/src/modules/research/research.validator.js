import { z } from 'zod';

export const registerModelVersionSchema = z.object({
  modelKey: z.string().trim().min(2).max(100),
  displayName: z.string().trim().min(2).max(150).optional(),
  architecture: z.string().trim().min(2).max(150).optional(),
  taskType: z
    .enum(['multi_task_dr_glaucoma', 'dr_grading', 'glaucoma_binary', 'foundation_candidate'])
    .optional(),
  isFoundationCandidate: z.boolean().optional().default(false),
  versionTag: z.string().trim().min(1).max(100),
  gitRef: z.string().trim().max(100).optional(),
  commitSha: z.string().trim().max(64).optional(),
  backboneName: z.string().trim().min(2).max(80),
  inputSize: z.number().int().min(64).max(2048).default(288),
  dropoutRate: z.number().min(0).max(0.9).optional().default(0.3),
  checkpointFilename: z.string().trim().max(255).optional(),
  checkpointSha256: z.string().trim().max(128).optional(),
  checkpointEpoch: z.number().int().min(0).optional(),
  trainingConfig: z.record(z.unknown()).optional().default({}),
  supportedOutputs: z.record(z.unknown()).optional().default({}),
});

export const registerDatasetSchema = z.object({
  datasetKey: z.string().trim().min(2).max(100),
  name: z.string().trim().min(2).max(150),
  sourceName: z.string().trim().min(2).max(120),
  sourceUrl: z.string().url().nullable().optional(),
  version: z.string().trim().min(1).max(40).default('1.0'),
  splitRole: z.enum(['training', 'validation', 'internal_test', 'external_validation']),
  isLockedExternal: z.boolean().default(false),
  totalSamples: z.number().int().min(0).optional(),
  drLabeledSamples: z.number().int().min(0).optional(),
  glaucomaLabeledSamples: z.number().int().min(0).optional(),
  leakageCheckNotes: z.string().trim().max(1000).optional(),
  metadata: z.record(z.unknown()).optional().default({}),
});

export const createEvaluationRunSchema = z.object({
  modelVersionId: z.string().uuid(),
  datasetId: z.string().uuid(),
  runName: z.string().trim().min(2).max(150),
  evaluationScope: z.enum([
    'internal_validation',
    'internal_test',
    'external_validation',
    'imbalance_experiment',
    'fine_tuning',
  ]),
  sampleCount: z.number().int().min(1),
  trainingConfig: z.record(z.unknown()).optional().default({}),
  imbalanceStrategy: z.record(z.unknown()).optional().default({}),
  drAccuracy: z.number().min(0).max(1).nullable().optional(),
  drMacroF1: z.number().min(0).max(1).nullable().optional(),
  drWeightedF1: z.number().min(0).max(1).nullable().optional(),
  drQwk: z.number().min(-1).max(1).nullable().optional(),
  drMacroRocAuc: z.number().min(0).max(1).nullable().optional(),
  glaucomaAccuracy: z.number().min(0).max(1).nullable().optional(),
  glaucomaSensitivity: z.number().min(0).max(1).nullable().optional(),
  glaucomaSpecificity: z.number().min(0).max(1).nullable().optional(),
  glaucomaPrecision: z.number().min(0).max(1).nullable().optional(),
  glaucomaF1: z.number().min(0).max(1).nullable().optional(),
  glaucomaRocAuc: z.number().min(0).max(1).nullable().optional(),
  glaucomaPrAuc: z.number().min(0).max(1).nullable().optional(),
  perClassMetrics: z.array(z.record(z.unknown())).optional().default([]),
  confusionMatrix: z.array(z.array(z.number().int().min(0))).nullable().optional(),
  calibrationMetrics: z.record(z.unknown()).optional().default({}),
  notes: z.string().trim().max(2000).optional(),
});

export const createComparisonSchema = z.object({
  comparisonName: z.string().trim().min(2).max(150),
  baselineModelVersionId: z.string().uuid(),
  candidateModelVersionId: z.string().uuid(),
  datasetId: z.string().uuid().nullable().optional(),
  metricDeltas: z.record(z.unknown()),
  statisticalTests: z.record(z.unknown()).optional().default({}),
  notes: z.string().trim().max(2000).optional(),
});

export const createFairnessEvaluationSchema = z.object({
  datasetEvaluationId: z.string().uuid().nullable().optional(),
  modelVersionId: z.string().uuid(),
  groupingAttribute: z.string().trim().min(2).max(80),
  groupValue: z.string().trim().min(1).max(120),
  sampleCount: z.number().int().min(0),
  missingMetadataCount: z.number().int().min(0).default(0),
  drMacroF1: z.number().min(0).max(1).nullable().optional(),
  drSensitivityReferable: z.number().min(0).max(1).nullable().optional(),
  glaucomaSensitivity: z.number().min(0).max(1).nullable().optional(),
  glaucomaSpecificity: z.number().min(0).max(1).nullable().optional(),
  falseNegativeRate: z.number().min(0).max(1).nullable().optional(),
  falsePositiveRate: z.number().min(0).max(1).nullable().optional(),
  metricsDetail: z.record(z.unknown()).optional().default({}),
});
