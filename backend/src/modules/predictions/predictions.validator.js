import { z } from 'zod';

export const analyzePredictionSchema = z.object({
  screeningSessionId: z.string().uuid('screeningSessionId must be a valid UUID'),
  imageId: z.string().uuid('imageId must be a valid UUID'),
  modelVersionId: z.string().uuid('modelVersionId must be a valid UUID').optional(),
  includeGradcam: z.boolean().optional().default(true),
  glaucomaThreshold: z.number().min(0.05).max(0.95).optional(),
  forceRerun: z.boolean().optional().default(false),
});
