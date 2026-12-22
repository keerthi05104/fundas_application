import { z } from 'zod';

export const createReviewSchema = z.object({
  screeningSessionId: z.string().uuid('screeningSessionId must be a valid UUID'),
  predictionId: z.string().uuid('predictionId must be a valid UUID').nullable().optional(),
  reviewStatus: z
    .enum(['pending', 'in_progress', 'completed', 'needs_retest', 'escalated'])
    .default('completed'),
  clinicianDrGrade: z.number().int().min(0).max(4).nullable().optional(),
  clinicianGlaucomaAssessment: z
    .enum(['negative', 'suspect', 'positive', 'indeterminate', 'not_assessed'])
    .optional()
    .default('not_assessed'),
  overrideReason: z.string().trim().max(1000).nullable().optional(),
  clinicalFindings: z.string().trim().max(4000).nullable().optional(),
  clinicalNotes: z.string().trim().max(4000).nullable().optional(),
  followUpPlan: z.string().trim().max(2000).nullable().optional(),
  referralConfirmed: z.boolean().nullable().optional(),
});

export const updateReviewSchema = createReviewSchema
  .omit({ screeningSessionId: true, predictionId: true })
  .partial()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one review field must be provided for update',
  });
