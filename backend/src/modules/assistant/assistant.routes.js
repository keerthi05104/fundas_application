import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { createInferenceRateLimiter } from '../../middleware/rate-limiter.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { recordAuditLog } from '../../middleware/audit-log.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendCreated, sendPaginated, sendSuccess } from '../../utils/api-response.js';
import { singleUuidParamSchema } from '../../validators/common.js';
import {
  createConversationSchema,
  listConversationsQuerySchema,
  sendMessageSchema,
} from './assistant.validator.js';
import {
  createConversation,
  deleteConversation,
  getAssistantStatus,
  getConversationDetail,
  listConversations,
  sendConversationMessage,
} from './assistant.service.js';

const router = Router();
const conversationIdParams = singleUuidParamSchema('conversationId');
const messageLimiter = createInferenceRateLimiter();

router.use(authenticate);

// Check LLM / Ollama availability and installed model status
router.get(
  '/status',
  asyncHandler(async (_req, res) => {
    const status = await getAssistantStatus();
    return sendSuccess(res, status);
  })
);

// Create a new general or screening-aware conversation
router.post(
  '/conversations',
  validateBody(createConversationSchema),
  asyncHandler(async (req, res) => {
    const result = await createConversation(req.supabase, {
      userId: req.user.id,
      userRoles: req.user.roles || [],
      payload: req.validatedBody,
    });
    await recordAuditLog({
      req,
      action: 'assistant.conversation_created',
      resourceType: 'assistant_conversations',
      resourceId: result.conversation.id,
      statusCode: 201,
      metadata: {
        hasScreeningContext: Boolean(result.conversation.screening_session_id),
      },
    });
    return sendCreated(res, result, 'Assistant conversation created');
  })
);

// List authenticated user's conversations
router.get(
  '/conversations',
  validateQuery(listConversationsQuerySchema),
  asyncHandler(async (req, res) => {
    const { items, total } = await listConversations(req.supabase, req.validatedQuery);
    return sendPaginated(res, items, {
      page: req.validatedQuery.page,
      limit: req.validatedQuery.limit,
      total,
    });
  })
);

// Retrieve a single conversation with ordered messages and authoritative screening context
router.get(
  '/conversations/:conversationId',
  validateParams(conversationIdParams),
  asyncHandler(async (req, res) => {
    const detail = await getConversationDetail(
      req.supabase,
      req.validatedParams.conversationId
    );
    return sendSuccess(res, detail);
  })
);

// Delete authenticated user's conversation (and cascaded messages)
router.delete(
  '/conversations/:conversationId',
  validateParams(conversationIdParams),
  asyncHandler(async (req, res) => {
    const deleted = await deleteConversation(
      req.supabase,
      req.validatedParams.conversationId
    );
    await recordAuditLog({
      req,
      action: 'assistant.conversation_deleted',
      resourceType: 'assistant_conversations',
      resourceId: deleted.id,
      statusCode: 200,
    });
    return sendSuccess(res, deleted, { message: 'Conversation deleted' });
  })
);

// Send a message and receive an AI response (JSON or Server-Sent Events streaming)
router.post(
  '/conversations/:conversationId/messages',
  messageLimiter,
  validateParams(conversationIdParams),
  validateBody(sendMessageSchema),
  asyncHandler(async (req, res) => {
    const wantStream = req.validatedBody.stream === true || req.query.stream === 'true';

    if (!wantStream) {
      const result = await sendConversationMessage(req.supabase, {
        userId: req.user.id,
        conversationId: req.validatedParams.conversationId,
        content: req.validatedBody.content,
        stream: false,
      });
      return sendCreated(res, result, 'Assistant response generated');
    }

    // SSE Streaming response
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const writeEvent = (event, data) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const result = await sendConversationMessage(req.supabase, {
        userId: req.user.id,
        conversationId: req.validatedParams.conversationId,
        content: req.validatedBody.content,
        stream: true,
        signal: abortController.signal,
        onEvent: (event, data) => writeEvent(event, data),
      });
      writeEvent('done', result);
    } catch (err) {
      writeEvent('error', {
        code: err?.code || 'INTERNAL_SERVER_ERROR',
        message: err?.message || 'Failed to generate AI response.',
        statusCode: err?.statusCode || 500,
      });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  })
);

export default router;
