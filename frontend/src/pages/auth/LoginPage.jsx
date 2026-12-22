import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, Lock, Mail } from 'lucide-react';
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
        <div className="ui-surface space-y-4 p-6 sm:p-7">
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

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="ui-label">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#98A2B3]" aria-hidden="true" />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="clinician@hospital.org"
                  className="ui-input pl-9"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="login-password" className="text-xs font-medium text-[#344054]">
                  Password
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-[#426B80] hover:text-[#172F46] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#98A2B3]" aria-hidden="true" />
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="ui-input pl-9"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !authConfigured}
              className="ui-btn-primary w-full"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <p className="border-t border-[#E8ECF0] pt-4 text-center text-xs text-[#667085]">
            Need a clinical account?{' '}
            <Link to="/register" className="font-medium text-[#426B80] hover:text-[#172F46] hover:underline">
              Register account
            </Link>
          </p>
        </div>

        <p className="text-center text-[11px] leading-relaxed text-[#667085]">
          Clinical screening support workspace. Authenticated access only.
        </p>
    </AuthPageShell>
  );
}
