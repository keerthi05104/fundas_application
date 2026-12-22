import { z } from 'zod';

export const createAiAnalysisSchema = z.object({
  predictionId: z.string().uuid('predictionId must be a valid UUID'),
  audience: z.enum(['clinician', 'patient', 'research']).default('clinician'),
  includePatientContext: z.boolean().optional().default(true),
  ragQuery: z.string().trim().max(500).optional(),
});

export const postAnalysisMessageSchema = z.object({
  question: z.string().trim().min(2).max(2000),
  useRagIfEnabled: z.boolean().optional().default(true),
});
