import { useCallback, useEffect, useState } from 'react';
import { KeyRound, LogOut, Save, Server, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { systemService } from '../../services/api/systemService.js';
import { updateUserPassword } from '../../services/auth/supabaseAuth.js';
import { extractErrorMessage, formatDateTime } from '../../utils/formatters.js';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { ErrorAlert, LoadingSkeleton } from '../../components/common/StateFeedback.jsx';

export function SettingsPage() {
  const { profile, user, roles, refreshProfile, logout, authConfigured, isDemoMode } = useAuth();
  const { notify } = useNotifications();

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    organization: '',
    licenseNumber: '',
    specialization: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [consents, setConsents] = useState([]);
  const [aiStatus, setAiStatus] = useState(null);
  const [loadingExtra, setLoadingExtra] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (profile) {
      setForm({
        fullName: profile.full_name || '',
        phone: profile.phone || '',
        organization: profile.organization || '',
        licenseNumber: profile.license_number || '',
        specialization: profile.specialization || '',
      });
    }
  }, [profile]);

  const loadSettingsData = useCallback(async (signal) => {
    setLoadingExtra(true);
    setError('');
    try {
      const [consentRows, statusRes] = await Promise.all([
        systemService.getConsents(signal),
        systemService.getAiStatus(signal),
      ]);
      setConsents(consentRows || []);
      setAiStatus(statusRes);
    } catch (err) {
      if (err.code !== 'REQUEST_CANCELLED') {
        setError(extractErrorMessage(err, 'Unable to load settings metadata'));
      }
    } finally {
      setLoadingExtra(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadSettingsData(controller.signal);
    return () => controller.abort();
  }, [loadSettingsData]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await systemService.updateProfile({
        fullName: form.fullName.trim(),
        phone: form.phone.trim() || null,
        organization: form.organization.trim() || null,
        licenseNumber: form.licenseNumber.trim() || null,
        specialization: form.specialization.trim() || null,
      });
      await refreshProfile();
      notify({ title: 'Profile updated', tone: 'success' });
    } catch (err) {
      notify({ title: 'Profile update failed', message: extractErrorMessage(err), tone: 'error' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (newPassword.length < 8) return;
    setSavingPassword(true);
    try {
      await updateUserPassword(newPassword);
      setNewPassword('');
      notify({ title: 'Password updated', tone: 'success' });
    } catch (err) {
      notify({ title: 'Password change failed', message: err.message, tone: 'error' });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRecordConsent = async (consentType, granted) => {
    try {
      await systemService.recordConsent({ consentType, granted, consentVersion: '1.0' });
      notify({ title: 'Consent preference saved', tone: 'success' });
      loadSettingsData();
    } catch (err) {
      notify({ title: 'Failed to save consent', message: extractErrorMessage(err), tone: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings & User Profile"
        subtitle="Manage your clinician profile, assigned permissions, consent records, and inspect connected backend services."
        actions={
          <button
            type="button"
            onClick={logout}
            className="ui-btn-secondary"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign Out
          </button>
        }
      />

      {error && <ErrorAlert title="Settings Load Warning" message={error} />}

      {/* Account & Roles */}
      <section className="ui-surface space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8ECF0] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#1D2939]">Account &amp; Role Permissions</h2>
            <p className="mt-0.5 text-xs text-[#667085]">
              Email: {user?.email} · User ID: <span className="font-mono">{user?.id}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {roles.map((r) => (
              <StatusBadge key={r} tone="info">
                Role: {r}
              </StatusBadge>
            ))}
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prof-name" className="ui-label">
                Full Name
              </label>
              <input
                id="prof-name"
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                className="ui-input text-xs"
              />
            </div>
            <div>
              <label htmlFor="prof-phone" className="ui-label">
                Phone
              </label>
              <input
                id="prof-phone"
                type="text"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                className="ui-input text-xs"
              />
            </div>
            <div>
              <label htmlFor="prof-org" className="ui-label">
                Organization / Clinic
              </label>
              <input
                id="prof-org"
                type="text"
                value={form.organization}
                onChange={(e) => setForm((p) => ({ ...p, organization: e.target.value }))}
                className="ui-input text-xs"
              />
            </div>
            <div>
              <label htmlFor="prof-license" className="ui-label">
                Medical License Number
              </label>
              <input
                id="prof-license"
                type="text"
                value={form.licenseNumber}
                onChange={(e) => setForm((p) => ({ ...p, licenseNumber: e.target.value }))}
                className="ui-input text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="prof-spec" className="ui-label">
                Specialization
              </label>
              <input
                id="prof-spec"
                type="text"
                value={form.specialization}
                onChange={(e) => setForm((p) => ({ ...p, specialization: e.target.value }))}
                placeholder="e.g. Ophthalmology / Retina Screening"
                className="ui-input text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end border-t border-[#E8ECF0] pt-4">
            <button
              type="submit"
              disabled={savingProfile}
              className="ui-btn-primary px-4"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </section>

      {/* Password Update */}
      {!isDemoMode && authConfigured && (
        <section className="ui-surface space-y-3 p-5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#426B80]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#1D2939]">Change Password</h2>
          </div>
          <form onSubmit={handlePasswordChange} className="flex flex-col gap-3 sm:flex-row">
            <label htmlFor="set-new-password" className="sr-only">
              New password (minimum 8 characters)
            </label>
            <input
              id="set-new-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (minimum 8 characters)"
              className="ui-input flex-1 text-xs"
            />
            <button
              type="submit"
              disabled={savingPassword}
              className="ui-btn-accent shrink-0 px-4"
            >
              {savingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </section>
      )}

      {/* Consent Preferences & System Status */}
      {loadingExtra ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="ui-surface space-y-3 p-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#426B80]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#1D2939]">Consent Preferences</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {['screening_processing', 'ai_assisted_analysis', 'research_evaluation'].map((cType) => (
                <button
                  key={cType}
                  type="button"
                  onClick={() => handleRecordConsent(cType, true)}
                  className="ui-btn-secondary h-8 px-2.5 text-[11px]"
                >
                  Grant: {cType.replace(/_/g, ' ')}
                </button>
              ))}
            </div>
            {consents.length === 0 ? (
              <p className="text-xs text-[#667085]">No consent records stored yet.</p>
            ) : (
              <div className="divide-y divide-[#E8ECF0] text-xs">
                {consents.slice(0, 5).map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 py-2.5">
                    <span className="capitalize text-[#344054]">
                      {c.consent_type.replace(/_/g, ' ')}
                    </span>
                    <span className="tabular-nums text-[11px] text-[#667085]">
                      {c.granted ? 'Granted' : 'Revoked'} · {formatDateTime(c.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="ui-surface space-y-3 p-5">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#172F46]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#1D2939]">Backend &amp; AI Services Status</h2>
            </div>
            {aiStatus ? (
              <div className="space-y-3">
                <div className="divide-y divide-[#E8ECF0] rounded-lg border border-[#E8ECF0] bg-[#F8F9FA] text-xs">
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <span className="font-medium text-[#1D2939]">Retinal Model Service</span>
                    <StatusBadge tone={aiStatus.retinalModel?.ready ? 'success' : 'warning'}>
                      {aiStatus.retinalModel?.ready ? 'Ready' : 'Offline'}
                    </StatusBadge>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <span className="font-medium text-[#1D2939]">
                      AI Assistant ({aiStatus.llm?.configuredModel || 'LLM'})
                    </span>
                    <StatusBadge tone={aiStatus.llm?.reachable ? 'success' : 'warning'}>
                      {aiStatus.llm?.reachable ? 'Connected' : 'Offline'}
                    </StatusBadge>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <span className="font-medium text-[#1D2939]">Knowledge Retrieval</span>
                    <StatusBadge
                      tone={
                        aiStatus.rag?.enabled
                          ? aiStatus.rag.available
                            ? 'success'
                            : 'warning'
                          : 'neutral'
                      }
                    >
                      {aiStatus.rag?.enabled
                        ? aiStatus.rag.available
                          ? 'Connected'
                          : 'Unavailable'
                        : 'Disabled'}
                    </StatusBadge>
                  </div>
                </div>
                <details className="text-xs">
                  <summary className="cursor-pointer font-medium text-[#426B80] hover:underline">
                    View raw service payload
                  </summary>
                  <pre className="mt-2 max-h-52 overflow-auto rounded-lg border border-[#E8ECF0] bg-[#F8F9FA] p-3 font-mono text-[11px] text-[#344054]">
                    {JSON.stringify(aiStatus, null, 2)}
                  </pre>
                </details>
              </div>
            ) : (
              <p className="text-xs text-[#667085]">Service status unavailable.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
