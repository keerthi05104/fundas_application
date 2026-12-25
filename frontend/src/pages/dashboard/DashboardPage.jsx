import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Image as ImageIcon,
  Layers,
  Plus,
  RefreshCw,
  ScanEye,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SCREENING_ALLOWED_ROLES, SCREENING_STATUS_META } from '../../constants/clinical.js';
import { useActivePatient } from '../../context/ActivePatientContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { systemService } from '../../services/api/systemService.js';
import { extractErrorMessage, formatDateTime, formatPercent } from '../../utils/formatters.js';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import {
  CardGridSkeleton,
  EmptyState,
  ErrorAlert,
  LoadingSkeleton,
} from '../../components/common/StateFeedback.jsx';

const PIE_COLORS = ['var(--color-primary)', 'var(--color-secondary)', 'var(--color-warning)', 'var(--color-muted)', 'var(--color-positive)', 'var(--color-danger)'];

function StatusDot({ tone = 'disabled' }) {
  const color =
    tone === 'ready'
      ? 'bg-[var(--color-positive)]'
      : tone === 'warning'
        ? 'bg-[var(--color-warning)]'
        : 'bg-[var(--color-placeholder)]';
  return <span className={`h-2 w-2 shrink-0 rounded-full ${color}`} aria-hidden="true" />;
}

function sliceByLimit(items, limit) {
  if (limit === 'all') return items;
  return items.slice(0, Number(limit));
}

function SectionShowControl({ id, totalCount, visibleCount, value, onChange, viewAllTo = null, viewAllLabel = 'View all' }) {
  if (totalCount <= 5) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)]/60 px-5 py-2.5 text-xs text-[var(--color-muted)]">
      <span className="tabular-nums">
        Showing <strong className="font-semibold text-[var(--color-text-strong)]">{visibleCount}</strong> of{' '}
        <strong className="font-semibold text-[var(--color-text-strong)]">{totalCount}</strong>
      </span>
      <div className="flex items-center gap-3">
        {value === 'all' && viewAllTo && (
          <Link to={viewAllTo} className="font-medium text-[var(--color-secondary)] hover:underline">
            {viewAllLabel}
          </Link>
        )}
        <div className="flex items-center gap-1.5">
          <label htmlFor={id} className="font-medium text-[var(--color-text)]">
            Show
          </label>
          <select
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="h-7 rounded-md border border-[var(--color-border)] bg-white px-2 text-xs font-medium text-[var(--color-text-strong)] focus:border-[var(--color-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-secondary)]/25"
          >
            <option value="5">5</option>
            <option value="10">10</option>
            <option value="all">All</option>
          </select>
        </div>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { hasAnyRole } = useAuth();
  const { dashboardRefreshVersion } = useActivePatient();
  const canScreen = hasAnyRole(SCREENING_ALLOWED_ROLES);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState(null);
  const [predictionsLimit, setPredictionsLimit] = useState('5');
  const [batchesLimit, setBatchesLimit] = useState('5');
  const [screeningsLimit, setScreeningsLimit] = useState('5');

  const loadDashboard = useCallback(async (signal) => {
    if (!canScreen) {
      setLoading(false);
      setSummary(null);
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await systemService.getDashboardSummary(signal);
      setSummary(data);
    } catch (err) {
      if (err.code !== 'REQUEST_CANCELLED') {
        setError(extractErrorMessage(err, 'Failed to load dashboard metrics'));
      }
    } finally {
      setLoading(false);
    }
  }, [canScreen]);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard, dashboardRefreshVersion]);

  const counts = summary?.counts || {
    totalPatients: 0,
    totalScreenings: 0,
    totalImages: 0,
    pendingScreenings: 0,
    awaitingReviewScreenings: 0,
    completedScreenings: 0,
    failedScreenings: 0,
  };

  const statusDistribution = useMemo(() => {
    const breakdown = summary?.statusBreakdown || {};
    return Object.entries(breakdown).map(([status, value]) => ({
      status,
      name: SCREENING_STATUS_META[status]?.label || status,
      value,
    }));
  }, [summary]);

  const trendByDate = summary?.screeningTrend || [];
  const recentScreenings = summary?.recentScreenings || [];
  const recentBatches = summary?.recentBatches || [];
  const latestPredictions = summary?.latestPredictions || [];
  const visiblePredictions = useMemo(
    () => sliceByLimit(latestPredictions, predictionsLimit),
    [latestPredictions, predictionsLimit]
  );
  const visibleBatches = useMemo(
    () => sliceByLimit(recentBatches, batchesLimit),
    [recentBatches, batchesLimit]
  );
  const visibleScreenings = useMemo(
    () => sliceByLimit(recentScreenings, screeningsLimit),
    [recentScreenings, screeningsLimit]
  );
  const aiStatus = summary?.aiStatus || null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clinical Screening Dashboard"
        subtitle="Live database metrics across patients, retinal images, screening sessions, batch runs, and AI predictions."
        actions={
          <>
            <button
              type="button"
              disabled={loading}
              onClick={() => loadDashboard()}
              className="ui-btn-secondary"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
            {canScreen && (
              <>
                <Link to="/screenings/batch" className="ui-btn-secondary">
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  Batch Scan
                </Link>
                <Link to="/screenings/new" className="ui-btn-primary">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Start New Screening
                </Link>
              </>
            )}
          </>
        }
      />

      {error && (
        <ErrorAlert
          title="Dashboard Data Unavailable"
          message={error}
          onRetry={() => loadDashboard()}
        />
      )}

      {!canScreen ? (
        <section className="ui-surface space-y-3 p-6">
          <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">
            Clinical Summary Restricted to Clinical Staff
          </h2>
          <p className="max-w-2xl text-xs leading-relaxed text-[var(--color-muted)]">
            Aggregate clinical dashboard metrics require a clinician, doctor, or administrator role.
            Use the navigation links below to access the views authorized for your account.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link to="/patients" className="ui-btn-secondary">
              Patients
            </Link>
            <Link to="/history" className="ui-btn-secondary">
              Screening History
            </Link>
            <Link to="/reports" className="ui-btn-secondary">
              Reports
            </Link>
            <Link to="/settings" className="ui-btn-secondary">
              Settings &amp; Profile
            </Link>
          </div>
        </section>
      ) : loading ? (
        <>
          <CardGridSkeleton count={6} />
          <LoadingSkeleton rows={5} />
        </>
      ) : (
        <>
          {/* Primary Database KPI Grid */}
          <section
            aria-label="Key clinical screening metrics"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div className="ui-surface flex flex-col justify-between p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--color-muted)]">Patients</span>
                <Users className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <p className="text-[26px] font-semibold leading-tight tracking-tight tabular-nums text-[var(--color-text-strong)]">
                  {counts.totalPatients}
                </p>
                <Link to="/patients" className="text-xs font-medium text-[var(--color-secondary)] hover:underline">
                  View directory
                </Link>
              </div>
            </div>

            <div className="ui-surface flex flex-col justify-between p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--color-muted)]">Screenings</span>
                <ScanEye className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <p className="text-[26px] font-semibold leading-tight tracking-tight tabular-nums text-[var(--color-text-strong)]">
                  {counts.totalScreenings}
                </p>
                <Link to="/history" className="text-xs font-medium text-[var(--color-secondary)] hover:underline">
                  Screening history
                </Link>
              </div>
            </div>

            <div className="ui-surface flex flex-col justify-between p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--color-muted)]">Uploaded Images</span>
                <ImageIcon className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <p className="text-[26px] font-semibold leading-tight tracking-tight tabular-nums text-[var(--color-text-strong)]">
                  {counts.totalImages}
                </p>
                <Link to="/history" className="text-xs font-medium text-[var(--color-secondary)] hover:underline">
                  View uploaded records
                </Link>
              </div>
            </div>

            <div className="ui-surface flex flex-col justify-between p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--color-muted)]">Pending</span>
                <Clock className="h-4 w-4 text-[var(--color-warning)]" aria-hidden="true" />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <p className="text-[26px] font-semibold leading-tight tracking-tight tabular-nums text-[var(--color-text-strong)]">
                  {counts.pendingScreenings}
                </p>
                <Link
                  to="/history?status=created"
                  className="text-xs font-medium text-[var(--color-secondary)] hover:underline"
                >
                  Review queue: {counts.awaitingReviewScreenings}
                </Link>
              </div>
            </div>

            <div className="ui-surface flex flex-col justify-between p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--color-muted)]">Completed</span>
                <CheckCircle2 className="h-4 w-4 text-[var(--color-positive)]" aria-hidden="true" />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <p className="text-[26px] font-semibold leading-tight tracking-tight tabular-nums text-[var(--color-text-strong)]">
                  {counts.completedScreenings}
                </p>
                <Link to="/reports" className="text-xs font-medium text-[var(--color-secondary)] hover:underline">
                  View reports
                </Link>
              </div>
            </div>

            <div className="ui-surface flex flex-col justify-between p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--color-muted)]">Failed</span>
                <AlertTriangle className="h-4 w-4 text-[var(--color-danger)]" aria-hidden="true" />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <p className="text-[26px] font-semibold leading-tight tracking-tight tabular-nums text-[var(--color-text-strong)]">
                  {counts.failedScreenings}
                </p>
                <Link
                  to="/history?status=failed"
                  className="text-xs font-medium text-[var(--color-secondary)] hover:underline"
                >
                  View failed runs
                </Link>
              </div>
            </div>
          </section>

          {/* Connected Service Status Row */}
          {aiStatus && (
            <section
              aria-label="Service status summary"
              className="ui-surface grid grid-cols-1 divide-y divide-[var(--color-border-subtle)] sm:grid-cols-3 sm:divide-x sm:divide-y-0"
            >
              <div className="flex items-start gap-3 px-4 py-3.5">
                <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                <div className="min-w-0 text-xs">
                  <div className="flex items-center gap-2">
                    <StatusDot tone={aiStatus.retinalModel?.ready ? 'ready' : 'warning'} />
                    <p className="font-medium text-[var(--color-text-strong)]">Retinal Model Service</p>
                  </div>
                  <p className="mt-0.5 truncate text-[var(--color-muted)]">
                    {aiStatus.retinalModel?.ready
                      ? `Ready · ${aiStatus.retinalModel.architecture} (${aiStatus.retinalModel.input_size}px)`
                      : 'Offline · Model checkpoint unavailable'}
                  </p>
                </div>
              </div>

              <Link
                to="/assistant"
                className="flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--color-surface-subtle)]"
              >
                <Bot className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-secondary)]" aria-hidden="true" />
                <div className="min-w-0 text-xs">
                  <div className="flex items-center gap-2">
                    <StatusDot tone={aiStatus.llm?.reachable ? 'ready' : 'warning'} />
                    <p className="font-medium text-[var(--color-text-strong)]">AI Assistant</p>
                  </div>
                  <p className="mt-0.5 truncate text-[var(--color-muted)]">
                    {aiStatus.llm?.reachable
                      ? `Ready · ${aiStatus.llm.configuredModel} — Open chat`
                      : `Offline · ${aiStatus.llm?.configuredModel || 'Service unavailable'}`}
                  </p>
                </div>
              </Link>

              <div className="flex items-start gap-3 px-4 py-3.5">
                <Database className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-muted)]" aria-hidden="true" />
                <div className="min-w-0 text-xs">
                  <div className="flex items-center gap-2">
                    <StatusDot
                      tone={
                        aiStatus.rag?.enabled
                          ? aiStatus.rag.available
                            ? 'ready'
                            : 'warning'
                          : 'disabled'
                      }
                    />
                    <p className="font-medium text-[var(--color-text-strong)]">Knowledge Retrieval</p>
                  </div>
                  <p className="mt-0.5 truncate text-[var(--color-muted)]">
                    {aiStatus.rag?.enabled
                      ? aiStatus.rag.available
                        ? 'Ready · Connected'
                        : 'Offline · Enabled but unavailable'
                      : 'Disabled in current configuration'}
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <section className="ui-surface p-5 lg:col-span-2">
              <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">Screening Activity Over Time</h2>
              <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                Daily screening sessions recorded in the database.
              </p>
              {trendByDate.length === 0 ? (
                <div className="py-10">
                  <EmptyState
                    icon={Activity}
                    title="No screening trend data yet"
                    description="Create and run retinal screenings to populate screening trends over time."
                  />
                </div>
              ) : (
                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trendByDate}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-subtle)" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--color-muted)' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--color-muted)' }} />
                      <Tooltip
                        contentStyle={{
                          borderColor: 'var(--color-border)',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="screenings"
                        stroke="var(--color-primary)"
                        fill="var(--color-secondary)"
                        fillOpacity={0.14}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="ui-surface p-5">
              <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">Screening Status Distribution</h2>
              <p className="mt-0.5 text-xs text-[var(--color-muted)]">Current workflow stage breakdown.</p>
              {statusDistribution.length === 0 ? (
                <div className="py-10">
                  <EmptyState
                    icon={ScanEye}
                    title="No screenings recorded"
                    description="Status breakdown will appear once screenings are created."
                  />
                </div>
              ) : (
                <>
                  <div className="mt-4 h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={statusDistribution}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={46}
                          outerRadius={72}
                          paddingAngle={2}
                        >
                          {statusDistribution.map((entry, idx) => (
                            <Cell key={entry.status} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            borderColor: 'var(--color-border)',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-3 space-y-2 border-t border-[var(--color-border-subtle)] pt-3">
                    {statusDistribution.map((item, idx) => (
                      <div key={item.status} className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 text-[var(--color-text)]">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                            aria-hidden="true"
                          />
                          {item.name}
                        </span>
                        <span className="font-semibold tabular-nums text-[var(--color-text-strong)]">
                          {item.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>

          {/* Latest Predictions & Recent Batches */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="ui-surface overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] px-5 py-3.5">
                <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">Latest Screening Predictions</h2>
                <Link to="/history" className="text-xs font-medium text-[var(--color-secondary)] hover:underline">
                  All screenings
                </Link>
              </div>
              {latestPredictions.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={Cpu}
                    title="No AI predictions recorded yet"
                    description="Upload retinal images and submit a screening or batch scan."
                  />
                </div>
              ) : (
                <>
                  <div className="divide-y divide-[var(--color-border-subtle)] text-xs">
                    {visiblePredictions.map((pred) => (
                      <div
                        key={pred.id}
                        className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-[var(--color-surface-subtle)]"
                      >
                        <div className="min-w-0">
                          <Link
                            to={`/patients/${pred.patient_id}`}
                            className="font-medium text-[var(--color-text-strong)] hover:text-[var(--color-secondary)] hover:underline"
                          >
                            {pred.patients?.full_name || 'Patient'}
                          </Link>
                          <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                            Eye: <span className="capitalize">{pred.eye_side}</span> ·{' '}
                            {pred.status === 'completed'
                              ? `DR ${pred.dr_grade} (${pred.dr_label}) · Glaucoma: ${
                                  pred.glaucoma_detected ? 'Pos' : 'Neg'
                                } (${formatPercent(pred.glaucoma_probability)})`
                              : `Status: ${pred.status}`}
                          </p>
                        </div>
                        <Link
                          to={`/screenings/${pred.screening_session_id}`}
                          className="shrink-0 font-medium text-[var(--color-secondary)] hover:underline"
                        >
                          Open
                        </Link>
                      </div>
                    ))}
                  </div>
                  <SectionShowControl
                    id="dashboard-predictions-limit"
                    totalCount={latestPredictions.length}
                    visibleCount={visiblePredictions.length}
                    value={predictionsLimit}
                    onChange={setPredictionsLimit}
                    viewAllTo="/history"
                    viewAllLabel="View all"
                  />
                </>
              )}
            </section>

            <section className="ui-surface overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] px-5 py-3.5">
                <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">
                  Recent Batch Processing Activities
                </h2>
                <Link
                  to="/screenings/batch"
                  className="text-xs font-medium text-[var(--color-secondary)] hover:underline"
                >
                  Batch scanner
                </Link>
              </div>
              {recentBatches.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={Layers}
                    title="No batch runs recorded yet"
                    description="Submit a batch screening run to see batch progress and consolidated results here."
                  />
                </div>
              ) : (
                <>
                  <div className="divide-y divide-[var(--color-border-subtle)] text-xs">
                    {visibleBatches.map((batch) => (
                      <div
                        key={batch.id}
                        className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-[var(--color-surface-subtle)]"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[var(--color-text-strong)]">{batch.batch_name}</p>
                          <p className="mt-0.5 text-[11px] tabular-nums text-[var(--color-muted)]">
                            {batch.processed_images}/{batch.total_images} processed ·{' '}
                            {batch.failed_images} failed · {formatDateTime(batch.created_at)}
                          </p>
                        </div>
                        <StatusBadge
                          tone={
                            batch.status === 'completed'
                              ? 'success'
                              : batch.status === 'partial_failure'
                                ? 'warning'
                                : batch.status === 'failed'
                                  ? 'critical'
                                  : 'info'
                          }
                        >
                          {batch.status}
                        </StatusBadge>
                      </div>
                    ))}
                  </div>
                  <SectionShowControl
                    id="dashboard-batches-limit"
                    totalCount={recentBatches.length}
                    visibleCount={visibleBatches.length}
                    value={batchesLimit}
                    onChange={setBatchesLimit}
                    viewAllTo="/screenings/batch"
                    viewAllLabel="View all batches"
                  />
                </>
              )}
            </section>
          </div>

          {/* Recent Screenings Table */}
          <section className="ui-surface overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">Recent Screening Sessions</h2>
              <Link to="/history" className="text-xs font-medium text-[var(--color-secondary)] hover:underline">
                View all
              </Link>
            </div>
            {recentScreenings.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={ScanEye}
                  title="No screenings recorded yet"
                  description="Start a new screening session to upload fundus images and run analysis."
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-[var(--color-border-subtle)]">
                    <thead className="ui-table-head border-b border-[var(--color-border-subtle)]">
                      <tr>
                        <th scope="col" className="px-5 py-3 font-semibold">Patient</th>
                        <th scope="col" className="px-5 py-3 font-semibold">Type</th>
                        <th scope="col" className="px-5 py-3 font-semibold">Screening Date</th>
                        <th scope="col" className="px-5 py-3 font-semibold">Status</th>
                        <th scope="col" className="px-5 py-3 text-right font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border-subtle)] bg-white">
                      {visibleScreenings.map((scr) => {
                        const statusMeta = SCREENING_STATUS_META[scr.status] || {
                          label: scr.status,
                          tone: 'neutral',
                        };
                        return (
                          <tr key={scr.id} className="transition-colors hover:bg-[var(--color-surface-subtle)]">
                            <td className="ui-table-cell px-5 font-medium text-[var(--color-text-strong)]">
                              <Link
                                to={`/patients/${scr.patient_id}`}
                                className="hover:text-[var(--color-secondary)] hover:underline"
                              >
                                {scr.patients?.full_name || 'Patient'}
                              </Link>
                              <span className="ml-1.5 font-mono text-[11px] font-normal text-[var(--color-muted)]">
                                ({scr.patients?.external_patient_code || scr.patient_id.slice(0, 8)})
                              </span>
                            </td>
                            <td className="ui-table-cell px-5 capitalize text-[var(--color-text)]">
                              {scr.screening_type}
                            </td>
                            <td className="ui-table-cell px-5 tabular-nums text-[var(--color-text)]">
                              {formatDateTime(scr.screening_date)}
                            </td>
                            <td className="ui-table-cell px-5">
                              <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
                            </td>
                            <td className="ui-table-cell px-5 text-right">
                              <Link
                                to={`/screenings/${scr.id}`}
                                className="text-xs font-medium text-[var(--color-secondary)] hover:underline"
                              >
                                Open
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <SectionShowControl
                  id="dashboard-screenings-limit"
                  totalCount={recentScreenings.length}
                  visibleCount={visibleScreenings.length}
                  value={screeningsLimit}
                  onChange={setScreeningsLimit}
                  viewAllTo={counts.totalScreenings > recentScreenings.length ? '/history' : null}
                  viewAllLabel={`View all (${counts.totalScreenings})`}
                />
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
