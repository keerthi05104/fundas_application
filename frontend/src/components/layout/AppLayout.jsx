import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  ClipboardCheck,
  FileText,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  ScanEye,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { APP_NAME, CLINICAL_STAFF_ROLES, SCREENING_ALLOWED_ROLES, USER_ROLES } from '../../constants/clinical.js';
import { useActivePatient } from '../../context/ActivePatientContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { StatusBadge } from '../common/StatusBadge.jsx';

const NAV_GROUPS = [
  {
    label: 'Clinical',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: null },
      { to: '/patients', label: 'Patients', icon: Users, roles: null },
      { to: '/screenings/new', label: 'New Screening', icon: ScanEye, roles: SCREENING_ALLOWED_ROLES },
      { to: '/screenings/batch', label: 'Batch Screening', icon: Layers, roles: SCREENING_ALLOWED_ROLES },
    ],
  },
  {
    label: 'Records & Review',
    items: [
      { to: '/history', label: 'Screening History', icon: History, roles: null },
      { to: '/reports', label: 'Reports', icon: FileText, roles: null },
      {
        to: '/reviews',
        label: 'Doctor Review',
        icon: ClipboardCheck,
        roles: [USER_ROLES.DOCTOR, USER_ROLES.ADMIN],
      },
    ],
  },
  {
    label: 'Tools & System',
    items: [
      { to: '/assistant', label: 'AI Assistant', icon: MessageSquareText, roles: null },
      {
        to: '/analytics',
        label: 'Research & Analytics',
        icon: BarChart3,
        roles: [...CLINICAL_STAFF_ROLES, USER_ROLES.RESEARCHER],
      },
      { to: '/settings', label: 'Settings & Profile', icon: Settings, roles: null },
    ],
  },
];

export function AppLayout() {
  const { profile, user, roles, logout, hasAnyRole } = useAuth();
  const { activePatient, clearActivePatient } = useActivePatient();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sidebarOpen]);

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.roles || hasAnyRole(item.roles)),
  })).filter((group) => group.items.length > 0);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const displayName = profile?.full_name || user?.email || 'Authenticated User';
  const primaryRole = roles[0] || 'unassigned';

  const SidebarContent = (
    <div className="flex h-full flex-col bg-sidebar text-white/95">
      <div className="border-b border-white/10 px-5 py-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-white">{APP_NAME}</p>
          <p className="truncate text-[11px] text-white/75">Retinal Screening Platform</p>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Main Navigation">
        {visibleGroups.map((group) => (
          <div key={group.label} className="space-y-1">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-white/60">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--color-highlight)] ${
                        isActive
                          ? 'border-l-2 border-transparent bg-white/10 pl-[10px] text-white'
                          : 'text-white/75 hover:bg-white/8 hover:text-white'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-4">
        <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs font-medium text-white">{displayName}</p>
            <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white/85">
              {primaryRole}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-white/75">{user?.email}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 text-xs font-medium text-white/85 transition-colors hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-[var(--color-highlight)]"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-bg">
      {/* Collapsible Navigation Drawer (all screen sizes) */}
      {sidebarOpen && (
        <div
          id="app-sidebar"
          className="fixed inset-0 z-40 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-[var(--color-sidebar)]/50"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-64 max-w-[85vw] shadow-xl">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3 rounded-lg p-1.5 text-white/75 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-[var(--color-highlight)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((prev) => !prev)}
              aria-label={sidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={sidebarOpen}
              aria-controls="app-sidebar"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-text transition-colors hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-secondary)]"
            >
              {sidebarOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <div className="flex items-center gap-2 text-xs text-[var(--color-muted)]">
              <Activity className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
              <span className="font-medium text-text">Clinical Screening Support Workspace</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activePatient && (
              <div className="inline-flex items-center gap-1.5 rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs text-teal-900">
                <span>Active Patient:</span>
                <NavLink
                  to={`/patients/${activePatient.id}`}
                  className="font-semibold text-teal-900 hover:underline"
                >
                  {activePatient.full_name} ({activePatient.external_patient_code})
                </NavLink>
                <button
                  type="button"
                  onClick={clearActivePatient}
                  aria-label="Clear active patient"
                  className="ml-0.5 rounded p-0.5 text-teal-900 hover:bg-teal-100"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            )}
            <StatusBadge tone="info">Decision Support Only</StatusBadge>
          </div>
        </header>

        <main className="w-full flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
