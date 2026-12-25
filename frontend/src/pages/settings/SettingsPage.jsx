import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit2,
  LogOut,
  Save,
  Server,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { systemService } from '../../services/api/systemService.js';
import { extractErrorMessage, formatDateTime } from '../../utils/formatters.js';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { ErrorAlert, LoadingSkeleton } from '../../components/common/StateFeedback.jsx';

const EMPTY_FORM = {
  fullName: '',
  phone: '',
  organization: '',
  licenseNumber: '',
  specialization: '',
};

function buildProfileForm(profileData) {
  if (!profileData) return EMPTY_FORM;
  return {
    fullName: profileData.full_name || '',
    phone: profileData.phone || '',
    organization: profileData.organization || '',
    licenseNumber: profileData.license_number || '',
    specialization: profileData.specialization || '',
  };
}

// Derive completion strictly from persisted public.profiles columns (no localStorage/session flags).
// New auth users are inserted by handle_new_auth_user() with NULL optional fields and updated_at == created_at.
export function isProfileComplete(profileData) {
  if (!profileData) return false;
  const hasFullName = Boolean(profileData.full_name && profileData.full_name.trim().length > 0);
  if (!hasFullName) return false;

  const hasExtendedDetails = Boolean(
    profileData.phone?.trim() ||
      profileData.organization?.trim() ||
      profileData.license_number?.trim() ||
      profileData.specialization?.trim()
  );

  const createdMs = profileData.created_at ? new Date(profileData.created_at).getTime() : NaN;
  const updatedMs = profileData.updated_at ? new Date(profileData.updated_at).getTime() : NaN;
  const hasBeenSaved =
    Number.isFinite(createdMs) &&
    Number.isFinite(updatedMs) &&
    (updatedMs > createdMs ||
      (updatedMs === createdMs && profileData.updated_at !== profileData.created_at));

  return hasExtendedDetails || hasBeenSaved;
}

function validateProfileForm(form) {
  const errors = {};
  const fullName = form.fullName.trim();
  if (!fullName) {
    errors.fullName = 'Full name is required.';
  } else if (fullName.length > 150) {
    errors.fullName = 'Full name must be 150 characters or fewer.';
  }
  if (form.phone.trim().length > 30) {
    errors.phone = 'Phone must be 30 characters or fewer.';
  }
  if (form.organization.trim().length > 150) {
    errors.organization = 'Organization must be 150 characters or fewer.';
  }
  if (form.licenseNumber.trim().length > 80) {
    errors.licenseNumber = 'License number must be 80 characters or fewer.';
  }
  if (form.specialization.trim().length > 120) {
    errors.specialization = 'Specialization must be 120 characters or fewer.';
  }
  return errors;
}

export function SettingsPage() {
  const { profile, user, roles, refreshProfile, logout } = useAuth();
  const { notify } = useNotifications();

  const [profileRecord, setProfileRecord] = useState(profile || null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState('');

  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState(() => buildProfileForm(profile));
  const [fieldErrors, setFieldErrors] = useState({});
  const [saveError, setSaveError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [consents, setConsents] = useState([]);
  const [aiStatus, setAiStatus] = useState(null);
  const [loadingExtra, setLoadingExtra] = useState(true);
  const [error, setError] = useState('');

  // Keep local record synced if AuthContext updates while not actively editing
  useEffect(() => {
    if (profile && !isEditing) {
      setProfileRecord(profile);
      setForm(buildProfileForm(profile));
    }
  }, [profile, isEditing]);

  const loadAuthoritativeProfile = useCallback(async (signal) => {
    setLoadingProfile(true);
    setProfileLoadError('');
    try {
      const freshProfile = await systemService.getProfile(signal);
      setProfileRecord(freshProfile);
      setForm(buildProfileForm(freshProfile));
      setFieldErrors({});
      setSaveError('');
    } catch (err) {
      if (err.code !== 'REQUEST_CANCELLED') {
        setProfileLoadError(extractErrorMessage(err, 'Unable to load your profile from the server'));
      }
    } finally {
      setLoadingProfile(false);
    }
  }, []);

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
    loadAuthoritativeProfile(controller.signal);
    loadSettingsData(controller.signal);
    return () => controller.abort();
  }, [loadAuthoritativeProfile, loadSettingsData]);

  const profileComplete = isProfileComplete(profileRecord);
  const showProfileForm = !loadingProfile && !profileLoadError && (!profileComplete || isEditing);
  const displayRoles = profileRecord?.roles?.length ? profileRecord.roles : roles;

  const handleStartEdit = () => {
    setForm(buildProfileForm(profileRecord));
    setFieldErrors({});
    setSaveError('');
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setForm(buildProfileForm(profileRecord));
    setFieldErrors({});
    setSaveError('');
    setIsEditing(false);
  };

  const handleFieldChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (saveError) setSaveError('');
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const validationErrors = validateProfileForm(form);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setSaveError('Please correct the highlighted fields before saving.');
      return;
    }

    const wasIncomplete = !profileComplete;
    setSavingProfile(true);
    setSaveError('');
    setFieldErrors({});
    try {
      const updatedRow = await systemService.updateProfile({
        fullName: form.fullName.trim(),
        phone: form.phone.trim() || null,
        organization: form.organization.trim() || null,
        licenseNumber: form.licenseNumber.trim() || null,
        specialization: form.specialization.trim() || null,
      });

      const merged = {
        ...profileRecord,
        ...updatedRow,
        roles: updatedRow?.roles || profileRecord?.roles || roles,
      };
      setProfileRecord(merged);
      setForm(buildProfileForm(merged));
      setIsEditing(false);

      // Sync global AuthContext so navigation header/sidebar reflect updated name
      const synced = await refreshProfile();
      if (synced) {
        setProfileRecord(synced);
        setForm(buildProfileForm(synced));
      }

      notify({
        title: wasIncomplete ? 'Profile setup completed' : 'Profile updated',
        message: 'Your saved profile information has been persisted.',
        tone: 'success',
      });
    } catch (err) {
      setSaveError(extractErrorMessage(err, 'Failed to save profile. Please try again.'));
      notify({
        title: 'Profile update failed',
        message: extractErrorMessage(err),
        tone: 'error',
      });
    } finally {
      setSavingProfile(false);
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

      {/* Account & Profile Setup / Read-Only Summary */}
      <section className="ui-surface space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border-subtle)] pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">
                {!loadingProfile && !profileLoadError && !profileComplete
                  ? 'Complete Profile Setup'
                  : 'Account & Profile'}
              </h2>
              {!loadingProfile && !profileLoadError && profileComplete && !isEditing && (
                <StatusBadge tone="success">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Profile Completed
                </StatusBadge>
              )}
              {!loadingProfile && !profileLoadError && !profileComplete && (
                <StatusBadge tone="warning">Setup Required</StatusBadge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">
              Email: {profileRecord?.email || user?.email || '—'} · User ID:{' '}
              <span className="font-mono">{profileRecord?.id || user?.id || '—'}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {displayRoles.map((r) => (
              <StatusBadge key={r} tone="info">
                Role: {r}
              </StatusBadge>
            ))}
            {!loadingProfile && !profileLoadError && profileComplete && !isEditing && (
              <button
                type="button"
                onClick={handleStartEdit}
                className="ui-btn-secondary h-8 px-3 text-xs"
              >
                <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit Profile
              </button>
            )}
          </div>
        </div>

        {loadingProfile ? (
          <LoadingSkeleton rows={4} />
        ) : profileLoadError ? (
          <ErrorAlert
            title="Unable to Load Profile"
            message={profileLoadError}
            onRetry={() => loadAuthoritativeProfile()}
          />
        ) : showProfileForm ? (
          <form onSubmit={handleSaveProfile} noValidate className="space-y-4">
            {!profileComplete && (
              <p className="text-xs leading-relaxed text-[var(--color-muted)]">
                Complete your profile information below to finish account setup. You can update these
                details later using Edit Profile.
              </p>
            )}

            {saveError && <ErrorAlert title="Unable to Save Profile" message={saveError} />}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="prof-name" className="ui-label">
                  Full Name *
                </label>
                <input
                  id="prof-name"
                  type="text"
                  required
                  maxLength={150}
                  aria-invalid={Boolean(fieldErrors.fullName)}
                  aria-describedby={fieldErrors.fullName ? 'prof-name-error' : undefined}
                  value={form.fullName}
                  onChange={(e) => handleFieldChange('fullName', e.target.value)}
                  className="ui-input text-xs"
                />
                {fieldErrors.fullName && (
                  <p id="prof-name-error" className="mt-1 text-[11px] text-rose-700">
                    {fieldErrors.fullName}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="prof-phone" className="ui-label">
                  Phone
                </label>
                <input
                  id="prof-phone"
                  type="text"
                  maxLength={30}
                  aria-invalid={Boolean(fieldErrors.phone)}
                  value={form.phone}
                  onChange={(e) => handleFieldChange('phone', e.target.value)}
                  className="ui-input text-xs"
                />
                {fieldErrors.phone && (
                  <p className="mt-1 text-[11px] text-rose-700">{fieldErrors.phone}</p>
                )}
              </div>
              <div>
                <label htmlFor="prof-org" className="ui-label">
                  Organization / Clinic
                </label>
                <input
                  id="prof-org"
                  type="text"
                  maxLength={150}
                  aria-invalid={Boolean(fieldErrors.organization)}
                  value={form.organization}
                  onChange={(e) => handleFieldChange('organization', e.target.value)}
                  className="ui-input text-xs"
                />
                {fieldErrors.organization && (
                  <p className="mt-1 text-[11px] text-rose-700">{fieldErrors.organization}</p>
                )}
              </div>
              <div>
                <label htmlFor="prof-license" className="ui-label">
                  Medical License Number
                </label>
                <input
                  id="prof-license"
                  type="text"
                  maxLength={80}
                  aria-invalid={Boolean(fieldErrors.licenseNumber)}
                  value={form.licenseNumber}
                  onChange={(e) => handleFieldChange('licenseNumber', e.target.value)}
                  className="ui-input text-xs"
                />
                {fieldErrors.licenseNumber && (
                  <p className="mt-1 text-[11px] text-rose-700">{fieldErrors.licenseNumber}</p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="prof-spec" className="ui-label">
                  Specialization
                </label>
                <input
                  id="prof-spec"
                  type="text"
                  maxLength={120}
                  aria-invalid={Boolean(fieldErrors.specialization)}
                  value={form.specialization}
                  onChange={(e) => handleFieldChange('specialization', e.target.value)}
                  placeholder="e.g. Ophthalmology / Retina Screening"
                  className="ui-input text-xs"
                />
                {fieldErrors.specialization && (
                  <p className="mt-1 text-[11px] text-rose-700">{fieldErrors.specialization}</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--color-border-subtle)] pt-4">
              {profileComplete && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  disabled={savingProfile}
                  className="ui-btn-secondary px-4"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={savingProfile}
                className="ui-btn-primary px-4"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {savingProfile
                  ? 'Saving...'
                  : profileComplete
                    ? 'Save Changes'
                    : 'Save Profile'}
              </button>
            </div>
          </form>
        ) : (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                Full Name
              </dt>
              <dd className="mt-1 text-sm font-medium text-[var(--color-text-strong)]">
                {profileRecord?.full_name || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                Email Address
              </dt>
              <dd className="mt-1 text-sm text-[var(--color-text)]">
                {profileRecord?.email || user?.email || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                Phone
              </dt>
              <dd className="mt-1 text-sm tabular-nums text-[var(--color-text)]">
                {profileRecord?.phone || 'Not provided'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                Organization / Clinic
              </dt>
              <dd className="mt-1 text-sm text-[var(--color-text)]">
                {profileRecord?.organization || 'Not provided'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                Medical License Number
              </dt>
              <dd className="mt-1 font-mono text-xs text-[var(--color-text)]">
                {profileRecord?.license_number || 'Not provided'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                Specialization
              </dt>
              <dd className="mt-1 text-sm text-[var(--color-text)]">
                {profileRecord?.specialization || 'Not provided'}
              </dd>
            </div>
            {profileRecord?.updated_at && (
              <div className="border-t border-[var(--color-border-subtle)] pt-3 sm:col-span-2 lg:col-span-3">
                <dt className="sr-only">Last updated</dt>
                <dd className="text-[11px] tabular-nums text-[var(--color-muted)]">
                  Last updated: {formatDateTime(profileRecord.updated_at)}
                </dd>
              </div>
            )}
          </dl>
        )}
      </section>

      {/* Consent Preferences & System Status */}
      {loadingExtra ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="ui-surface space-y-3 p-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">Consent Preferences</h2>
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
              <p className="text-xs text-[var(--color-muted)]">No consent records stored yet.</p>
            ) : (
              <div className="divide-y divide-[var(--color-border-subtle)] text-xs">
                {consents.slice(0, 5).map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 py-2.5">
                    <span className="capitalize text-[var(--color-text)]">
                      {c.consent_type.replace(/_/g, ' ')}
                    </span>
                    <span className="tabular-nums text-[11px] text-[var(--color-muted)]">
                      {c.granted ? 'Granted' : 'Revoked'} · {formatDateTime(c.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="ui-surface space-y-3 p-5">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">Backend &amp; AI Services Status</h2>
            </div>
            {aiStatus ? (
              <div className="space-y-3">
                <div className="divide-y divide-[var(--color-border-subtle)] rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] text-xs">
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <span className="font-medium text-[var(--color-text-strong)]">Retinal Model Service</span>
                    <StatusBadge tone={aiStatus.retinalModel?.ready ? 'success' : 'warning'}>
                      {aiStatus.retinalModel?.ready ? 'Ready' : 'Offline'}
                    </StatusBadge>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <span className="font-medium text-[var(--color-text-strong)]">
                      AI Assistant ({aiStatus.llm?.configuredModel || 'LLM'})
                    </span>
                    <StatusBadge tone={aiStatus.llm?.reachable ? 'success' : 'warning'}>
                      {aiStatus.llm?.reachable ? 'Connected' : 'Offline'}
                    </StatusBadge>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <span className="font-medium text-[var(--color-text-strong)]">Knowledge Retrieval</span>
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
                  <summary className="cursor-pointer font-medium text-[var(--color-secondary)] hover:underline">
                    View raw service payload
                  </summary>
                  <pre className="mt-2 max-h-52 overflow-auto rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3 font-mono text-[11px] text-[var(--color-text)]">
                    {JSON.stringify(aiStatus, null, 2)}
                  </pre>
                </details>
              </div>
            ) : (
              <p className="text-xs text-[var(--color-muted)]">Service status unavailable.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
