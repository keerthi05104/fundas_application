import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Trash2, Users } from 'lucide-react';
import { CLINICAL_STAFF_ROLES } from '../../constants/clinical.js';
import { useActivePatient } from '../../context/ActivePatientContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { patientsService } from '../../services/patients/patientsService.js';
import { calculateAge, extractErrorMessage, formatDate } from '../../utils/formatters.js';
import { PatientFormModal } from '../../components/patients/PatientFormModal.jsx';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { DataTablePagination } from '../../components/common/DataTablePagination.jsx';
import { EmptyState, ErrorAlert, LoadingSkeleton } from '../../components/common/StateFeedback.jsx';

const CONSENT_TONE = {
  granted: 'success',
  pending: 'warning',
  revoked: 'critical',
};

export function PatientsPage() {
  const { hasAnyRole } = useAuth();
  const { activePatient, setActivePatient } = useActivePatient();
  const { notify } = useNotifications();
  const canManage = hasAnyRole(CLINICAL_STAFF_ROLES);

  const [patients, setPatients] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [search, setSearch] = useState('');
  const [consentStatus, setConsentStatus] = useState('');
  const [sortBy, setSortBy] = useState('created_desc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const loadPatients = useCallback(
    async (page = 1, signal) => {
      setLoading(true);
      setError('');
      try {
        const res = await patientsService.listPatients(
          { page, limit: 15, search, consentStatus },
          signal
        );
        setPatients(res.items);
        setPagination(res.pagination);
      } catch (err) {
        if (err.code !== 'REQUEST_CANCELLED') {
          setError(extractErrorMessage(err, 'Failed to load patients'));
        }
      } finally {
        setLoading(false);
      }
    },
    [search, consentStatus]
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      loadPatients(1, controller.signal);
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadPatients]);

  const handleCreate = async (payload) => {
    await patientsService.createPatient(payload);
    notify({ title: 'Patient registered', message: payload.fullName, tone: 'success' });
    loadPatients(1);
  };

  const handleDelete = async (patient) => {
    if (!window.confirm(`Submit a deletion request for ${patient.full_name} (${patient.external_patient_code})? The record will become read-only under the retention policy.`)) {
      return;
    }
    try {
      await patientsService.deletePatient(patient.id);
      notify({
        title: 'Deletion requested',
        message: 'Patient record is now read-only under the retention policy.',
        tone: 'info',
      });
      loadPatients(pagination.page);
    } catch (err) {
      notify({ title: 'Deletion request failed', message: extractErrorMessage(err), tone: 'error' });
    }
  };

  const sortedPatients = useMemo(() => {
    const copy = [...patients];
    switch (sortBy) {
      case 'created_asc':
        return copy.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      case 'name_asc':
        return copy.sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
      case 'name_desc':
        return copy.sort((a, b) => (b.full_name || '').localeCompare(a.full_name || ''));
      case 'code_asc':
        return copy.sort((a, b) =>
          (a.external_patient_code || '').localeCompare(b.external_patient_code || '')
        );
      case 'created_desc':
      default:
        return copy.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
  }, [patients, sortBy]);

  const hasActiveFilters = Boolean(search.trim() || consentStatus || sortBy !== 'created_desc');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Patient Management"
        subtitle="Search, register, and review longitudinal screening histories for accessible patients."
        actions={
          canManage ? (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="ui-btn-primary"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Register Patient
            </button>
          ) : null
        }
      />

      {/* Filters */}
      <div className="ui-surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--color-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search patients by name or patient code"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by patient name or patient code..."
            className="ui-input pl-9 text-xs"
          />
        </div>
        <select
          aria-label="Filter by consent status"
          value={consentStatus}
          onChange={(e) => setConsentStatus(e.target.value)}
          className="ui-input w-full text-xs sm:w-48"
        >
          <option value="">All Consent Statuses</option>
          <option value="granted">Consent Granted</option>
          <option value="pending">Consent Pending</option>
          <option value="revoked">Consent Revoked</option>
        </select>
        <select
          aria-label="Sort patients"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="ui-input w-full text-xs sm:w-44"
        >
          <option value="created_desc">Sort: Newest First</option>
          <option value="created_asc">Sort: Oldest First</option>
          <option value="name_asc">Sort: Name (A–Z)</option>
          <option value="name_desc">Sort: Name (Z–A)</option>
          <option value="code_asc">Sort: Patient Code</option>
        </select>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setConsentStatus('');
              setSortBy('created_desc');
            }}
            className="ui-btn-secondary shrink-0"
          >
            Clear
          </button>
        )}
      </div>

      {error && (
        <ErrorAlert
          title="Unable to Load Patients"
          message={error}
          onRetry={() => loadPatients(pagination.page)}
        />
      )}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : patients.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No patients found"
          description="Adjust your search filter or register a new patient to start retinal screening."
        />
      ) : (
        <section className="ui-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[var(--color-border-subtle)]">
              <thead className="ui-table-head border-b border-[var(--color-border-subtle)]">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">Patient Code</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Full Name</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Age / DOB</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Sex</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Consent</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Registered</th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-subtle)] bg-white">
                {sortedPatients.map((pat) => {
                  const age = calculateAge(pat.date_of_birth);
                  const isSelected = activePatient?.id === pat.id;
                  return (
                    <tr key={pat.id} className="transition-colors hover:bg-[var(--color-surface-subtle)]">
                      <td className="ui-table-cell px-5 font-mono text-[11px] font-medium text-[var(--color-text)]">
                        {pat.external_patient_code}
                      </td>
                      <td className="ui-table-cell px-5 font-medium text-[var(--color-text-strong)]">
                        <Link
                          to={`/patients/${pat.id}`}
                          className="hover:text-[var(--color-secondary)] hover:underline"
                        >
                          {pat.full_name}
                        </Link>
                      </td>
                      <td className="ui-table-cell px-5 tabular-nums text-[var(--color-text)]">
                        {pat.date_of_birth ? `${age ?? '?'} yrs (${pat.date_of_birth})` : '—'}
                      </td>
                      <td className="ui-table-cell px-5 capitalize text-[var(--color-text)]">
                        {(pat.sex_at_birth || 'unknown').replace(/_/g, ' ')}
                      </td>
                      <td className="ui-table-cell px-5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge tone={CONSENT_TONE[pat.consent_status] || 'neutral'}>
                            {pat.consent_status}
                          </StatusBadge>
                          {pat.record_status === 'deletion_requested' && (
                            <StatusBadge tone="warning">Read-only (deletion requested)</StatusBadge>
                          )}
                        </div>
                      </td>
                      <td className="ui-table-cell px-5 tabular-nums text-[var(--color-muted)]">
                        {formatDate(pat.created_at)}
                      </td>
                      <td className="ui-table-cell px-5 text-right">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setActivePatient(pat)}
                            className={`text-xs ${
                              isSelected
                                ? 'font-semibold text-[var(--color-positive)]'
                                : 'font-medium text-[var(--color-muted)] hover:text-[var(--color-text-strong)]'
                            }`}
                          >
                            {isSelected ? 'Selected' : 'Select'}
                          </button>
                          <Link
                            to={`/patients/${pat.id}`}
                            onClick={() => setActivePatient(pat)}
                            className="text-xs font-medium text-[var(--color-secondary)] hover:underline"
                          >
                            Profile
                          </Link>
                          {canManage && pat.record_status !== 'deletion_requested' && (
                            <button
                              type="button"
                              onClick={() => handleDelete(pat)}
                              aria-label={`Request deletion for ${pat.full_name}`}
                              title="Request deletion (locks record read-only)"
                              className="text-[var(--color-muted)] transition-colors hover:text-[var(--color-danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <DataTablePagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            hasPrevPage={pagination.hasPrevPage}
            hasNextPage={pagination.hasNextPage}
            onPageChange={(nextPage) => loadPatients(nextPage)}
            itemLabel="patients"
          />
        </section>
      )}

      <PatientFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSubmit={handleCreate}
      />
    </div>
  );
}
