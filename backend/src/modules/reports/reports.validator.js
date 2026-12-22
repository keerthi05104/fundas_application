import { z } from 'zod';

export const generateReportSchema = z.object({
  screeningSessionId: z.string().uuid('screeningSessionId must be a valid UUID'),
  format: z.enum(['json', 'pdf', 'json_and_pdf']).default('json_and_pdf'),
});
