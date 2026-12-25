import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isSupabaseAuthConfigured, updateUserPassword } from '../../services/auth/supabaseAuth.js';
import { AuthPageShell } from '../../components/common/AuthPageShell.jsx';
import { ErrorAlert, UnavailableBanner } from '../../components/common/StateFeedback.jsx';
import { useNotifications } from '../../context/NotificationContext.jsx';

export function ResetPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { notify } = useNotifications();
  const configured = isSupabaseAuthConfigured();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await updateUserPassword(password);
      notify({ title: 'Password updated', message: 'You may now use your new password.', tone: 'success' });
      navigate('/login');
    } catch (err) {
      setError(err.message || 'Unable to update password');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthPageShell
      title="Choose a new password"
      description="Set a strong password of at least 8 characters for your account."
    >
        <div className="ui-surface space-y-4 p-6 sm:p-7">
          {!configured && (
            <UnavailableBanner
              title="Supabase Auth Configuration Required"
              message="Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env to update your password."
            />
          )}

          {error && <ErrorAlert title="Update Failed" message={error} />}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="new-pw" className="ui-label">
                New password
              </label>
              <input
                id="new-pw"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="ui-input"
              />
            </div>
            <div>
              <label htmlFor="confirm-pw" className="ui-label">
                Confirm new password
              </label>
              <input
                id="confirm-pw"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="ui-input"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || !configured}
              className="ui-btn-primary w-full"
            >
              {submitting ? 'Updating...' : 'Update Password'}
            </button>
          </form>

          <p className="border-t border-[var(--color-border-subtle)] pt-4 text-center text-xs text-[var(--color-muted)]">
            <Link to="/login" className="font-medium text-[var(--color-secondary)] hover:text-[var(--color-primary)] hover:underline">
              Back to Sign In
            </Link>
          </p>
        </div>
    </AuthPageShell>
  );
}
