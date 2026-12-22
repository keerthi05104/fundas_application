import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { registerAuthHooks, registerDevDemoHandler } from '../services/api/httpClient.js';
import { systemService } from '../services/api/systemService.js';
import {
  getCurrentSession,
  isSupabaseAuthConfigured,
  signInWithEmailPassword,
  signOutAuth,
  signUpWithEmailPassword,
  subscribeAuthState,
} from '../services/auth/supabaseAuth.js';

const AuthContext = createContext(null);
const DEMO_STORAGE_KEY = 'retinal_dev_demo_session';

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState('');
  const tokenRef = useRef(null);

  const authConfigured = isSupabaseAuthConfigured();

  const loadBackendProfile = useCallback(async (activeSession) => {
    if (!activeSession?.access_token) {
      setProfile(null);
      return null;
    }
    try {
      const data = await systemService.getProfile();
      setProfile(data);
      return data;
    } catch {
      setProfile(null);
      return null;
    }
  }, []);

  const handleUnauthorized = useCallback(() => {
    if (tokenRef.current) {
      tokenRef.current = null;
      setSession(null);
      setProfile(null);
      setSessionExpiredMessage('Your session has expired. Please sign in again.');
      signOutAuth().catch(() => {});
    }
  }, []);

  useEffect(() => {
    registerAuthHooks({
      getAccessToken: () => tokenRef.current,
      onUnauthorized: handleUnauthorized,
    });
  }, [handleUnauthorized]);

  useEffect(() => {
    let mounted = true;

    async function init() {
      // Demo login is deactivated; clear any stale demo session flag and handler
      window.sessionStorage.removeItem(DEMO_STORAGE_KEY);
      registerDevDemoHandler(null);

      if (authConfigured) {
        try {
          const current = await getCurrentSession();
          if (!mounted) return;
          if (current?.access_token) {
            tokenRef.current = current.access_token;
            setSession(current);
            await loadBackendProfile(current);
            if (mounted) setLoading(false);
            return;
          }
        } catch {
          if (mounted) {
            tokenRef.current = null;
            setSession(null);
            setProfile(null);
          }
        }
      }

      if (mounted) setLoading(false);
    }

    init();

    const unsubscribe = subscribeAuthState(async (_event, nextSession) => {
      if (nextSession?.access_token) {
        window.sessionStorage.removeItem(DEMO_STORAGE_KEY);
        registerDevDemoHandler(null);
        tokenRef.current = nextSession.access_token;
        setSession(nextSession);
        setSessionExpiredMessage('');
        await loadBackendProfile(nextSession);
      } else {
        tokenRef.current = null;
        setSession(null);
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [authConfigured, loadBackendProfile]);

  const login = useCallback(
    async ({ email, password }) => {
      setSessionExpiredMessage('');
      window.sessionStorage.removeItem(DEMO_STORAGE_KEY);
      registerDevDemoHandler(null);

      const result = await signInWithEmailPassword({ email, password });
      tokenRef.current = result.session?.access_token || null;
      setSession(result.session);
      const loadedProfile = await loadBackendProfile(result.session);
      return { session: result.session, profile: loadedProfile };
    },
    [loadBackendProfile]
  );

  const loginDemo = useCallback(async () => {
    throw new Error('Demo login has been disabled. Please sign in with a Supabase account.');
  }, []);

  const register = useCallback(async ({ email, password, fullName }) => {
    return signUpWithEmailPassword({ email, password, fullName });
  }, []);

  const logout = useCallback(async () => {
    setSessionExpiredMessage('');
    window.sessionStorage.removeItem(DEMO_STORAGE_KEY);
    registerDevDemoHandler(null);
    tokenRef.current = null;
    setSession(null);
    setProfile(null);
    await signOutAuth();
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session) return null;
    return loadBackendProfile(session);
  }, [session, loadBackendProfile]);

  const roles = useMemo(() => profile?.roles || [], [profile]);

  const hasAnyRole = useCallback(
    (allowedRoles) => {
      if (!allowedRoles || allowedRoles.length === 0) return true;
      return allowedRoles.some((role) => roles.includes(role));
    },
    [roles]
  );

  const isAuthenticated = Boolean(session?.access_token);

  const value = useMemo(
    () => ({
      authConfigured,
      isDemoAvailable: false,
      isDemoMode: false,
      session,
      user: session?.user || null,
      profile,
      roles,
      isAuthenticated,
      loading,
      sessionExpiredMessage,
      clearSessionExpiredMessage: () => setSessionExpiredMessage(''),
      login,
      loginDemo,
      register,
      logout,
      refreshProfile,
      hasAnyRole,
    }),
    [
      authConfigured,
      session,
      profile,
      roles,
      isAuthenticated,
      loading,
      sessionExpiredMessage,
      login,
      loginDemo,
      register,
      logout,
      refreshProfile,
      hasAnyRole,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
