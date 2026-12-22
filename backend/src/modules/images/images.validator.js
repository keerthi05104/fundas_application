import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination.js';

export const uploadImageBodySchema = z.object({
  patientId: z.string().uuid('patientId must be a valid UUID'),
  screeningSessionId: z.string().uuid('screeningSessionId must be a valid UUID').optional(),
  eyeSide: z.enum(['left', 'right', 'unknown']).default('unknown'),
  cameraModel: z.string().trim().max(120).optional(),
  fieldOfView: z.string().trim().max(60).optional(),
  dilationStatus: z.enum(['dilated', 'undilated', 'unknown']).optional().default('unknown'),
  captureTimestamp: z.string().datetime().optional(),
});

export const listImagesQuerySchema = paginationQuerySchema.extend({
  patientId: z.string().uuid().optional(),
  screeningSessionId: z.string().uuid().optional(),
});

export const qualityAssessmentSchema = z.object({
  assessmentSource: z.enum(['automated', 'clinician', 'model_preprocessor']).default('clinician'),
  qualityGrade: z.enum(['gradable', 'borderline', 'ungradable']),
  qualityScore: z.number().min(0).max(1).nullable().optional(),
  blurScore: z.number().min(0).max(1000).nullable().optional(),
  illuminationScore: z.number().min(0).max(1000).nullable().optional(),
  foregroundRatio: z.number().min(0).max(1).nullable().optional(),
  artifactFlags: z.array(z.string().max(60)).optional().default([]),
  notes: z.string().trim().max(1000).optional(),
});
