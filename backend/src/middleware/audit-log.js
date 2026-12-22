import { getSupabaseAdmin } from '../config/supabase.js';
import { getLogger } from '../utils/logger.js';

/**
 * Records an immutable audit event in `audit_logs`. Failures are logged without
 * breaking the primary request unless strict mode is needed.
 */
export async function recordAuditLog({
  req,
  action,
  resourceType,
  resourceId = null,
  statusCode = 200,
  metadata = {},
}) {
  const logger = getLogger();
  try {
    const admin = getSupabaseAdmin();
    await admin.from('audit_logs').insert({
      actor_user_id: req?.user?.id || null,
      actor_role: req?.user?.roles?.[0] || null,
      action,
      resource_type: resourceType,
      resource_id: resourceId ? String(resourceId) : null,
      request_method: req?.method || null,
      request_path: req?.originalUrl || null,
      status_code: statusCode,
      ip_address: req?.ip || null,
      user_agent: req?.headers?.['user-agent'] || null,
      metadata,
    });
  } catch (err) {
    logger.warn({ err: err?.message, action, resourceType }, 'Failed to write audit log');
  }
}
