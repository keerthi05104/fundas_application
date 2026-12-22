import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination.js';

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  screeningSessionId: z.string().uuid('screeningSessionId must be a valid UUID').nullable().optional(),
  audience: z.enum(['clinician', 'patient', 'research']).optional().default('clinician'),
});

export const listConversationsQuerySchema = paginationQuerySchema.extend({
  screeningSessionId: z.string().uuid('screeningSessionId must be a valid UUID').optional(),
});

export const sendMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(4000, 'Message exceeds the 4000 character limit'),
  stream: z.boolean().optional().default(false),
});
