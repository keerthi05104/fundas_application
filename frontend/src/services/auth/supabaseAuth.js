import { createClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

const hasValidConfig =
  Boolean(supabaseUrl) &&
  Boolean(supabaseAnonKey) &&
  !supabaseUrl.includes('your-project-ref') &&
  !supabaseAnonKey.includes('your-supabase-anon-key');

let client = null;

function getAuthClient() {
  if (!hasValidConfig) return null;
  if (!client) {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}

export function isSupabaseAuthConfigured() {
  return hasValidConfig;
}

export async function getCurrentSession() {
  const authClient = getAuthClient();
  if (!authClient) return null;
  const { data, error } = await authClient.auth.getSession();
  if (error) throw error;
  return data.session;
}

export function subscribeAuthState(callback) {
  const authClient = getAuthClient();
  if (!authClient) return () => {};
  const { data } = authClient.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return () => data.subscription.unsubscribe();
}

export async function signInWithEmailPassword({ email, password }) {
  const authClient = getAuthClient();
  if (!authClient) {
    throw new Error(
      'Supabase Auth is not configured in frontend/.env (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY).'
    );
  }
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signUpWithEmailPassword({ email, password, fullName }) {
  const authClient = getAuthClient();
  if (!authClient) {
    throw new Error(
      'Supabase Auth is not configured in frontend/.env (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY).'
    );
  }
  const { data, error } = await authClient.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      emailRedirectTo: `${window.location.origin}/login`,
    },
  });
  if (error) throw error;
  return data;
}

export async function sendPasswordResetEmail(email) {
  const authClient = getAuthClient();
  if (!authClient) {
    throw new Error(
      'Supabase Auth is not configured in frontend/.env (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY).'
    );
  }
  const { error } = await authClient.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  });
  if (error) throw error;
}

export async function updateUserPassword(newPassword) {
  const authClient = getAuthClient();
  if (!authClient) {
    throw new Error(
      'Supabase Auth is not configured in frontend/.env (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY).'
    );
  }
  const { data, error } = await authClient.auth.updateUser({ password: newPassword });
  if (error) throw error;
  return data;
}

export async function signOutAuth() {
  const authClient = getAuthClient();
  if (!authClient) return;
  const { error } = await authClient.auth.signOut();
  if (error) throw error;
}
