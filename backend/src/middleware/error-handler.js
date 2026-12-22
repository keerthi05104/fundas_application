import multer from 'multer';
import { getLogger } from '../utils/logger.js';
import { AppError, NotFoundError } from '../utils/errors.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { recordAuditLog } from './audit-log.js';

export function notFoundHandler(req, _res, next) {
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
}

export async function errorHandler(err, req, res, _next) {
  const logger = getLogger();

  let statusCode = err instanceof AppError ? err.statusCode : 500;
  let code = err instanceof AppError ? err.code : 'INTERNAL_SERVER_ERROR';
  let message = err instanceof AppError ? err.message : 'An unexpected internal error occurred';
  let details = err instanceof AppError ? err.details : null;

  if (err instanceof multer.MulterError) {
    statusCode = 400;
    code = 'FILE_UPLOAD_ERROR';
    message = err.code === 'LIMIT_FILE_SIZE'
      ? 'Uploaded file exceeds maximum allowed size'
      : err.message;
  }

  // Handle Postgres / PostgREST error structures safely without leaking internals
  if (err?.code === '23505') {
    statusCode = 409;
    code = 'DUPLICATE_RECORD';
    message = 'A record with this unique identifier already exists';
  } else if (err?.code === '23503') {
    statusCode = 400;
    code = 'FOREIGN_KEY_VIOLATION';
    message = 'Referenced entity does not exist or cannot be linked';
  } else if (err?.code === '23514') {
    statusCode = 422;
    code = 'CONSTRAINT_VIOLATION';
    message = 'Input values violate data integrity constraints';
  } else if (err?.code === '22P02') {
    statusCode = 400;
    code = 'INVALID_IDENTIFIER';
    message = 'Malformed identifier or invalid input syntax';
  } else if (err?.code === 'PGRST116' || err?.code === 'P0002') {
    statusCode = 404;
    code = 'NOT_FOUND';
    message = 'Requested resource was not found';
  } else if (err?.code === '42501') {
    statusCode = 403;
    code = 'RLS_POLICY_DENIED';
    message = 'Access denied by database security policy';
  }

  if (statusCode === 403 && code === 'RLS_POLICY_DENIED') {
    recordAuditLog({
      req,
      action: 'authz.rls_denied',
      resourceType: 'database_rls',
      resourceId: req.params?.patientId || null,
      statusCode: 403,
    }).catch(() => {});
  }

  logger.error(
    {
      err: {
        name: err?.name,
        message: err?.message,
        code,
        statusCode,
      },
      method: req.method,
      path: req.originalUrl,
      userId: req.user?.id || null,
    },
    'Request error'
  );

  // Persist unexpected 5xx server errors asynchronously (best-effort)
  if (statusCode >= 500) {
    try {
      const admin = getSupabaseAdmin();
      await admin.from('system_error_logs').insert({
        correlation_id: req.id || null,
        service_name: 'express-backend',
        severity: 'error',
        error_code: code,
        message: err?.message || message,
        stack_trace: process.env.NODE_ENV === 'production' ? null : err?.stack || null,
        context: {
          method: req.method,
          path: req.originalUrl,
        },
        user_id: req.user?.id || null,
      });
    } catch (logErr) {
      logger.warn({ err: logErr?.message }, 'Failed to persist system_error_logs entry');
    }
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
  });
}
