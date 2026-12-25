import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { AuthPageShell } from '../../components/common/AuthPageShell.jsx';
import { ErrorAlert, UnavailableBanner } from '../../components/common/StateFeedback.jsx';

export function RegisterPage() {
  const { authConfigured, register } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await register({ email: email.trim(), password, fullName: fullName.trim() });
      setCompleted(true);
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthPageShell
      title="Create an account"
      description="Register with Supabase Auth. An administrator assigns clinical permissions after signup."
    >
        <div className="ui-surface space-y-4 p-6 sm:p-7">
          {!authConfigured && (
            <UnavailableBanner
              title="Supabase Auth Not Configured"
              message="Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env to enable registration."
            />
          )}

          {error && <ErrorAlert title="Registration Error" message={error} />}

          {completed ? (
            <div className="space-y-3 py-4 text-center">
              <CheckCircle2 className="mx-auto h-9 w-9 text-[var(--color-positive)]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">Registration Submitted</h2>
              <p className="text-xs leading-relaxed text-[var(--color-muted)]">
                If email verification is enabled on your Supabase project, check your inbox to confirm
                your email before signing in.
              </p>
              <Link to="/login" className="ui-btn-primary">
                Return to Sign In
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="reg-name" className="ui-label">
                  Full name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. A. Sharma"
                  className="ui-input"
                />
              </div>

              <div>
                <label htmlFor="reg-email" className="ui-label">
                  Email address
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="clinician@hospital.org"
                  className="ui-input"
                />
              </div>

              <div>
                <label htmlFor="reg-password" className="ui-label">
                  Password (minimum 8 characters)
                </label>
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="ui-input"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || !authConfigured}
                className="ui-btn-primary w-full"
              >
                {submitting ? 'Creating account...' : 'Create Account'}
              </button>
            </form>
          )}

          <p className="border-t border-[var(--color-border-subtle)] pt-4 text-center text-xs text-[var(--color-muted)]">
            Already registered?{' '}
            <Link to="/login" className="font-medium text-[var(--color-secondary)] hover:text-[var(--color-primary)] hover:underline">
              Sign in
            </Link>
          </p>
        </div>

        <p className="text-center text-[11px] leading-relaxed text-[var(--color-muted)]">
          Role permissions are assigned by an administrator before clinical features become available.
        </p>
    </AuthPageShell>
  );
}
