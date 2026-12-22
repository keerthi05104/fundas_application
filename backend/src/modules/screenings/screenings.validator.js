import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination.js';

export const createScreeningSchema = z.object({
  patientId: z.string().uuid('patientId must be a valid UUID'),
  screeningType: z.enum(['routine', 'follow_up', 'batch', 'research']).default('routine'),
  screeningDate: z.string().datetime().optional(),
  leftEyeImageId: z.string().uuid().nullable().optional(),
  rightEyeImageId: z.string().uuid().nullable().optional(),
  clinicalContext: z.record(z.unknown()).optional().default({}),
  notes: z.string().trim().max(2000).optional(),
});

export const listScreeningsQuerySchema = paginationQuerySchema.extend({
  patientId: z.string().uuid().optional(),
  status: z
    .enum([
      'created',
      'images_uploaded',
      'analyzing',
      'predicted',
      'under_review',
      'reviewed',
      'completed',
      'failed',
    ])
    .optional(),
});

export const listBatchesQuerySchema = paginationQuerySchema;

export const createBatchScreeningSchema = z.object({
  batchName: z.string().trim().min(1).max(120),
  items: z
    .array(
      z.object({
        patientId: z.string().uuid(),
        imageId: z.string().uuid(),
        screeningSessionId: z.string().uuid().optional(),
      })
    )
    .min(1)
    .max(50),
  runPredictions: z.boolean().optional().default(true),
  includeGradcam: z.boolean().optional().default(false),
  modelVersionId: z.string().uuid().optional(),
  mappingMetadata: z.record(z.unknown()).optional().default({}),
});

export const validateCsvMappingSchema = z.object({
  rows: z
    .array(
      z.object({
        patientIdentifier: z.string().trim().min(1).max(100),
        filename: z.string().trim().min(1).max(255),
        eyeSide: z.enum(['left', 'right', 'unknown']).optional().default('unknown'),
      })
    )
    .min(1)
    .max(200),
});

export const retryBatchSchema = z.object({
  includeGradcam: z.boolean().optional().default(false),
  modelVersionId: z.string().uuid().optional(),
});
