import { getSupabaseAuthClient, getSupabaseUserClient } from '../config/supabase.js';
import { UnauthorizedError } from '../utils/errors.js';
import { USER_ROLES } from '../constants/clinical.js';

/**
 * Verifies the Bearer JWT with Supabase Auth and attaches a request-scoped
 * Supabase client (`req.supabase`) so PostgreSQL RLS policies remain active.
 */
export async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or malformed Bearer authorization header');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedError('Empty Bearer token');
    }

    const authClient = getSupabaseAuthClient();
    const { data, error } = await authClient.auth.getUser(token);

    if (error || !data?.user) {
      throw new UnauthorizedError('Invalid or expired Supabase authentication token');
    }

    const userClient = getSupabaseUserClient(token);

    const { data: roleRows, error: roleError } = await userClient
      .from('user_roles')
      .select('role')
      .eq('user_id', data.user.id)
      .eq('is_active', true)
      .is('revoked_at', null);

    if (roleError) {
      throw new UnauthorizedError('Unable to resolve user roles');
    }

    const activeRoles = (roleRows || []).map((r) => r.role);
    const roles =
      activeRoles.length > 0 ? activeRoles : [USER_ROLES.UNAUTHORIZED_USER];

    req.user = {
      id: data.user.id,
      email: data.user.email,
      roles,
      accessToken: token,
    };
    req.supabase = userClient;
    next();
  } catch (err) {
    next(err);
  }
}
