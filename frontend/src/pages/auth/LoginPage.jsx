import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { AuthPageShell } from '../../components/common/AuthPageShell.jsx';
import { ErrorAlert, UnavailableBanner } from '../../components/common/StateFeedback.jsx';

export function LoginPage() {
  const {
    isAuthenticated,
    authConfigured,
    login,
    sessionExpiredMessage,
    clearSessionExpiredMessage,
  } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();

  if (isAuthenticated) {
    const dest = location.state?.from?.pathname || '/dashboard';
    return <Navigate to={dest} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    clearSessionExpiredMessage();
    try {
      await login({ email: email.trim(), password });
      const dest = location.state?.from?.pathname || '/dashboard';
      navigate(dest, { replace: true });
    } catch (err) {
      setError(err.message || 'Authentication failed. Check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthPageShell
      title="Welcome back"
      description="Sign in to continue to your retinal screening and clinical review workspace."
    >
      <div className="space-y-5 rounded-xl border border-[var(--color-border-subtle)] bg-white p-6 shadow-sm sm:p-8">
        {!authConfigured && (
          <UnavailableBanner
            title="Supabase Auth Configuration Required"
            message="Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env to enable sign-in against your Supabase project."
          />
        )}

        {sessionExpiredMessage && (
          <ErrorAlert title="Session Expired" message={sessionExpiredMessage} />
        )}

        {error && <ErrorAlert title="Sign-In Failed" message={error} />}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-xs font-semibold text-[var(--color-text-strong)]"
            >
              Email address
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-placeholder)]"
                aria-hidden="true"
              />
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="clinician@hospital.org"
                className="h-11 w-full rounded-lg border border-[var(--color-border)] bg-white pl-10 pr-3.5 text-sm text-[var(--color-text-strong)] placeholder:text-[var(--color-placeholder)] transition focus:border-[#6D28D9] focus:outline-none focus:ring-4 focus:ring-[#6D28D9]/15"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="login-password"
                className="text-xs font-semibold text-[var(--color-text-strong)]"
              >
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-[#6D28D9] transition-colors hover:text-[#5B21B6] hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-placeholder)]"
                aria-hidden="true"
              />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-lg border border-[var(--color-border)] bg-white pl-10 pr-11 text-sm text-[var(--color-text-strong)] placeholder:text-[var(--color-placeholder)] transition focus:border-[#6D28D9] focus:outline-none focus:ring-4 focus:ring-[#6D28D9]/15"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[var(--color-muted)] transition-colors hover:bg-[var(--color-bg)] hover:text-[var(--color-text-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !authConfigured}
            className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#6D28D9] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#5B21B6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="border-t border-[var(--color-border-subtle)] pt-4 text-center text-xs text-[var(--color-muted)]">
          Need a clinical account?{' '}
          <Link
            to="/register"
            className="font-semibold text-[#6D28D9] transition-colors hover:text-[#5B21B6] hover:underline"
          >
            Register account
          </Link>
        </p>
      </div>

      <p className="text-center text-[11px] leading-relaxed text-[var(--color-muted)]">
        Clinical screening support workspace. Authenticated access only.
      </p>
    </AuthPageShell>
  );
}
