import { Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { LoadingSkeleton } from '../components/common/StateFeedback.jsx';

export function ProtectedRoute({ children, allowedRoles = null }) {
  const { isAuthenticated, loading, hasAnyRole, roles } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl p-8">
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (allowedRoles && allowedRoles.length > 0 && !hasAnyRole(allowedRoles)) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <div className="rounded-xl border border-amber-200 bg-white p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-amber-50 text-amber-700">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h2 className="text-base font-semibold text-[var(--color-text-strong)]">Access Restricted</h2>
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            Your current role ({roles.join(', ') || 'none'}) does not have permission to view this section.
            Required role(s): {allowedRoles.join(', ')}.
          </p>
        </div>
      </div>
    );
  }

  return children;
}
