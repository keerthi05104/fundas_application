import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { History, Search } from 'lucide-react';
import { SCREENING_STATUS_META } from '../../constants/clinical.js';
import { useActivePatient } from '../../context/ActivePatientContext.jsx';
import { patientsService } from '../../services/patients/patientsService.js';
import { screeningService } from '../../services/screening/screeningService.js';
import { extractErrorMessage, formatDateTime } from '../../utils/formatters.js';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { DataTablePagination } from '../../components/common/DataTablePagination.jsx';
import { EmptyState, ErrorAlert, LoadingSkeleton } from '../../components/common/StateFeedback.jsx';

export function ScreeningHistoryPage() {
  const { activePatient } = useActivePatient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [screenings, setScreenings] = useState([]);
  const [patients, setPatients] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [patientId, setPatientId] = useState(
    searchParams.get('patientId') || activePatient?.id || ''
  );
  const [status, setStatus] = useState(searchParams.get('status') || '');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    patientsService
      .listPatients({ page: 1, limit: 100 })
      .then((res) => setPatients(res.items))
      .catch((err) => {
        setError(extractErrorMessage(err, 'Unable to load patient list for filtering'));
      });
  }, []);

  const updateFilterParams = useCallback(
    (nextPatientId, nextStatus) => {
      const next = new URLSearchParams();
      if (nextPatientId) next.set('patientId', nextPatientId);
      if (nextStatus) next.set('status', nextStatus);
      setSearchParams(next, { replace: true });
    },
    [setSearchParams]
  );

  const visibleScreenings = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return screenings;
    return screenings.filter((scr) => {
      const hay = [
        scr.patients?.full_name,
        scr.patients?.external_patient_code,
        scr.screening_type,
        scr.status,
        scr.id,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [screenings, search]);

  const loadScreenings = useCallback(
    async (page = 1, signal) => {
      setLoading(true);
      setError('');
      try {
        const res = await screeningService.listScreenings(
          { page, limit: 15, patientId, status },
          signal
        );
        setScreenings(res.items);
        setPagination(res.pagination);
      } catch (err) {
        if (err.code !== 'REQUEST_CANCELLED') {
          setError(extractErrorMessage(err, 'Failed to load screening history'));
        }
      } finally {
        setLoading(false);
      }
    },
    [patientId, status]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadScreenings(1, controller.signal);
    return () => controller.abort();
  }, [loadScreenings]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Screening History"
        subtitle="Chronological screening records, status tracking, and access to predictions, Grad-CAM, and clinical reviews."
      />

      <div className="ui-surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--color-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search screening history by patient name, code, type, or ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by patient name, code, type, or ID..."
            className="ui-input pl-9 text-xs"
          />
        </div>

        <select
          aria-label="Filter by patient"
          value={patientId}
          onChange={(e) => {
            setPatientId(e.target.value);
            updateFilterParams(e.target.value, status);
          }}
          className="ui-input w-full text-xs sm:w-56"
        >
          <option value="">All Accessible Patients</option>
          {patients.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name} ({p.external_patient_code})
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by screening status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            updateFilterParams(patientId, e.target.value);
          }}
          className="ui-input w-full text-xs sm:w-44"
        >
          <option value="">All Statuses</option>
          {Object.entries(SCREENING_STATUS_META).map(([key, meta]) => (
            <option key={key} value={key}>
              {meta.label}
            </option>
          ))}
        </select>

        {(patientId || status || search.trim()) && (
          <button
            type="button"
            onClick={() => {
              setPatientId('');
              setStatus('');
              setSearch('');
              updateFilterParams('', '');
            }}
            className="ui-btn-secondary shrink-0"
          >
            Clear
          </button>
        )}
      </div>

      {error && (
        <ErrorAlert
          title="Unable to Load Screenings"
          message={error}
          onRetry={() => loadScreenings(pagination.page)}
        />
      )}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : visibleScreenings.length === 0 ? (
        <EmptyState
          icon={History}
          title="No screening sessions match your filters"
          description="Create a new retinal screening or adjust your filter selection."
        />
      ) : (
        <section className="ui-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[var(--color-border-subtle)]">
              <thead className="ui-table-head border-b border-[var(--color-border-subtle)]">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">Screening Date</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Patient</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Type</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Eyes Linked</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-subtle)] bg-white">
                {visibleScreenings.map((scr) => {
                  const statusMeta = SCREENING_STATUS_META[scr.status] || {
                    label: scr.status,
                    tone: 'neutral',
                  };
                  const eyeLabels = [
                    scr.left_eye_image_id ? 'Left' : null,
                    scr.right_eye_image_id ? 'Right' : null,
                  ]
                    .filter(Boolean)
                    .join(' & ');

                  return (
                    <tr key={scr.id} className="transition-colors hover:bg-[var(--color-surface-subtle)]">
                      <td className="ui-table-cell px-5 tabular-nums text-[var(--color-text)]">
                        {formatDateTime(scr.screening_date)}
                      </td>
                      <td className="ui-table-cell px-5">
                        <Link
                          to={`/patients/${scr.patient_id}`}
                          className="font-medium text-[var(--color-text-strong)] hover:text-[var(--color-secondary)] hover:underline"
                        >
                          {scr.patients?.full_name || scr.patient_id.slice(0, 8)}
                        </Link>
                        {scr.patients?.external_patient_code && (
                          <span className="ml-1.5 font-mono text-[11px] text-[var(--color-muted)]">
                            ({scr.patients.external_patient_code})
                          </span>
                        )}
                      </td>
                      <td className="ui-table-cell px-5 capitalize text-[var(--color-text)]">
                        {scr.screening_type}
                      </td>
                      <td className="ui-table-cell px-5 text-[var(--color-text)]">
                        {eyeLabels || 'Linked image'}
                      </td>
                      <td className="ui-table-cell px-5">
                        <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
                      </td>
                      <td className="ui-table-cell px-5 text-right">
                        <Link
                          to={`/screenings/${scr.id}`}
                          className="text-xs font-medium text-[var(--color-secondary)] hover:underline"
                        >
                          View Details
                        </Link>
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
            onPageChange={(nextPage) => loadScreenings(nextPage)}
            itemLabel="screenings"
          />
        </section>
      )}
    </div>
  );
}
