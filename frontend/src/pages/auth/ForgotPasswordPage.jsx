import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { isSupabaseAuthConfigured, sendPasswordResetEmail } from '../../services/auth/supabaseAuth.js';
import { AuthPageShell } from '../../components/common/AuthPageShell.jsx';
import { ErrorAlert, UnavailableBanner } from '../../components/common/StateFeedback.jsx';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const configured = isSupabaseAuthConfigured();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await sendPasswordResetEmail(email.trim());
      setSent(true);
    } catch (err) {
      setError(err.message || 'Unable to send password reset email');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthPageShell
      title="Recover your password"
      description="Enter your account email to receive a password recovery link."
    >
        <div className="ui-surface space-y-4 p-6 sm:p-7">
          {!configured && (
            <UnavailableBanner
              title="Supabase Auth Configuration Required"
              message="Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env to enable password recovery."
            />
          )}

          {error && <ErrorAlert title="Reset Error" message={error} />}

          {sent ? (
            <div className="space-y-3 py-3 text-center">
              <CheckCircle2 className="mx-auto h-9 w-9 text-[var(--color-positive)]" aria-hidden="true" />
              <p className="text-xs leading-relaxed text-[var(--color-text)]">
                If an account exists for <strong>{email}</strong>, a recovery email has been dispatched.
              </p>
              <Link to="/login" className="ui-btn-primary">
                Back to Sign In
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="reset-email" className="ui-label">
                  Email address
                </label>
                <input
                  id="reset-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="clinician@hospital.org"
                  className="ui-input"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || !configured}
                className="ui-btn-primary w-full"
              >
                {submitting ? 'Sending...' : 'Send Recovery Email'}
              </button>
            </form>
          )}

          <p className="border-t border-[var(--color-border-subtle)] pt-4 text-center text-xs text-[var(--color-muted)]">
            <Link to="/login" className="font-medium text-[var(--color-secondary)] hover:text-[var(--color-primary)] hover:underline">
              Return to Sign In
            </Link>
          </p>
        </div>
    </AuthPageShell>
  );
}
