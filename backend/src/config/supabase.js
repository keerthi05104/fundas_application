import { createClient } from '@supabase/supabase-js';
import { getEnv } from './env.js';

let adminClient = null;
let authClient = null;

/**
 * Service-role Supabase client for privileged server operations (storage signed URLs,
 * background jobs, server-verified writes). Never expose this client or its key to any frontend.
 */
export function getSupabaseAdmin() {
  if (!adminClient) {
    const env = getEnv();
    adminClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return adminClient;
}

/**
 * Anon-key Supabase client used to verify incoming user JWTs via supabase.auth.getUser(token).
 */
export function getSupabaseAuthClient() {
  if (!authClient) {
    const env = getEnv();
    authClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return authClient;
}

/**
 * Creates a request-scoped Supabase client acting under the authenticated user's JWT
 * so PostgreSQL Row Level Security (RLS) policies are enforced at the database layer.
 */
export function getSupabaseUserClient(accessToken) {
  const env = getEnv();
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
