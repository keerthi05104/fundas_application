import { z } from 'zod';

export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(1).max(150).optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    organization: z.string().trim().max(150).nullable().optional(),
    licenseNumber: z.string().trim().max(80).nullable().optional(),
    specialization: z.string().trim().max(120).nullable().optional(),
    avatarUrl: z.string().url().nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one profile field must be provided',
  });

export const consentSchema = z
  .object({
    patientId: z.string().uuid().nullable().optional(),
    consentSubject: z
      .enum(['user_platform', 'patient_clinical', 'research_participation'])
      .optional(),
    consentType: z.enum([
      'screening_processing',
      'ai_assisted_analysis',
      'research_evaluation',
      'longitudinal_storage',
      'data_sharing',
    ]),
    consentVersion: z.string().trim().min(1).max(20).default('1.0'),
    granted: z.boolean(),
    metadata: z.record(z.unknown()).optional().default({}),
  })
  .superRefine((val, ctx) => {
    const inferredSubject =
      val.consentSubject || (val.patientId ? 'patient_clinical' : 'user_platform');

    if (inferredSubject === 'user_platform' && val.patientId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['patientId'],
        message: 'user_platform consent cannot be attached to a patientId',
      });
    }

    if (inferredSubject === 'patient_clinical' && !val.patientId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['patientId'],
        message: 'patient_clinical consent requires a valid patientId',
      });
    }
  });
