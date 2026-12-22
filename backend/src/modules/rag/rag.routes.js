import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendSuccess } from '../../utils/api-response.js';
import { getRagStatus, queryRetinaRag } from '../../integrations/rag/retina-rag.client.js';

const router = Router();

const ragQuerySchema = z.object({
  query: z.string().trim().min(2).max(1000),
  topK: z.number().int().min(1).max(20).optional(),
  filters: z.record(z.unknown()).optional().default({}),
});

router.use(authenticate);

router.get(
  '/status',
  asyncHandler(async (_req, res) => {
    const status = await getRagStatus();
    return sendSuccess(res, status);
  })
);

router.post(
  '/query',
  validateBody(ragQuerySchema),
  asyncHandler(async (req, res) => {
    const result = await queryRetinaRag(req.validatedBody);
    return sendSuccess(res, result);
  })
);

export default router;
