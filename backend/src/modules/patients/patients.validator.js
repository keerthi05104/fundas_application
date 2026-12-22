import { z } from 'zod';
import { getEnv } from '../../config/env.js';
import { paginationQuerySchema } from '../../utils/pagination.js';

function isValidPastOrPresentCalendarDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [yearStr, monthStr, dayStr] = dateStr.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return false;
  }

  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return parsed.getTime() <= todayUtc;
}

const dateOfBirthSchema = z
  .string()
  .trim()
  .refine(isValidPastOrPresentCalendarDate, {
    message:
      'dateOfBirth must be a valid YYYY-MM-DD calendar date on or before today (and >= 1900-01-01)',
  })
  .nullable()
  .optional();

const retentionDaysSchema = z
  .number()
  .int()
  .superRefine((val, ctx) => {
    const env = getEnv();
    if (val < env.MIN_PATIENT_RETENTION_DAYS || val > env.MAX_PATIENT_RETENTION_DAYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `retentionDays must be between ${env.MIN_PATIENT_RETENTION_DAYS} and ${env.MAX_PATIENT_RETENTION_DAYS}`,
      });
    }
  })
  .optional();

export const createPatientSchema = z.object({
  externalPatientCode: z.string().trim().min(1).max(64),
  fullName: z.string().trim().min(1).max(150),
  dateOfBirth: dateOfBirthSchema,
  sexAtBirth: z
    .enum(['female', 'male', 'intersex', 'unknown', 'prefer_not_to_say'])
    .optional()
    .default('unknown'),
  demographicGroup: z.string().trim().max(100).nullable().optional(),
  contactPhone: z.string().trim().max(30).nullable().optional(),
  contactEmail: z.string().email().nullable().optional(),
  consentStatus: z.enum(['pending', 'granted', 'revoked']).optional().default('pending'),
  retentionDays: retentionDaysSchema,
});

export const updatePatientSchema = createPatientSchema
  .partial()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one patient field must be provided for update',
  });

export const deletePatientRequestSchema = z
  .object({
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .optional()
  .default({});

export const archivePatientSchema = z
  .object({
    overrideRetentionReason: z.string().trim().min(5).max(500).optional(),
  })
  .optional()
  .default({});

export const listPatientsQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  consentStatus: z.enum(['pending', 'granted', 'revoked']).optional(),
  recordStatus: z.enum(['active', 'deletion_requested', 'archived', 'all']).optional(),
});

export const initiatePatientLinkSchema = z.object({
  targetEmail: z.string().trim().email('A valid patient email address is required'),
  expiresInHours: z.number().int().min(1).max(720).optional(),
});

export const acceptPatientLinkSchema = z.object({
  verificationCode: z.string().trim().min(6).max(128),
  externalPatientCode: z.string().trim().min(1, 'externalPatientCode is required for identity confirmation').max(64),
  dateOfBirth: dateOfBirthSchema,
});

const optionalTrimmedString = (maxLen) =>
  z
    .string()
    .trim()
    .min(1, 'Field cannot be an empty string when provided')
    .max(maxLen)
    .nullable()
    .optional();

export const upsertMedicalInfoSchema = z
  .object({
    diabetesStatus: z.enum(['none', 'type_1', 'type_2', 'gestational', 'unknown']).optional(),
    diabetesDurationYears: z.number().finite().min(0).max(120).nullable().optional(),
    hba1cPercent: z.number().finite().min(0).max(30).nullable().optional(),
    hypertension: z.boolean().nullable().optional(),
    familyHistoryGlaucoma: z.boolean().nullable().optional(),
    intraocularPressureLeftMmhg: z.number().finite().min(0).max(100).nullable().optional(),
    intraocularPressureRightMmhg: z.number().finite().min(0).max(100).nullable().optional(),
    visualAcuityLeft: optionalTrimmedString(40),
    visualAcuityRight: optionalTrimmedString(40),
    priorOcularTreatments: optionalTrimmedString(2000),
    clinicalNotes: optionalTrimmedString(4000),
    additionalMetadata: z
      .record(z.unknown())
      .refine((obj) => Object.keys(obj).length <= 50, {
        message: 'additionalMetadata cannot exceed 50 keys',
      })
      .optional(),
  })
  .refine(
    (obj) => {
      const clinicalKeys = [
        'diabetesStatus',
        'diabetesDurationYears',
        'hba1cPercent',
        'hypertension',
        'familyHistoryGlaucoma',
        'intraocularPressureLeftMmhg',
        'intraocularPressureRightMmhg',
        'visualAcuityLeft',
        'visualAcuityRight',
        'priorOcularTreatments',
        'clinicalNotes',
      ];
      const hasClinicalField = clinicalKeys.some((k) => obj[k] !== undefined);
      const hasMetadata =
        obj.additionalMetadata !== undefined && Object.keys(obj.additionalMetadata).length > 0;
      return hasClinicalField || hasMetadata;
    },
    {
      message: 'At least one medical information field must be provided',
    }
  );
