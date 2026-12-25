import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Download, FileText, Layers, Loader2 } from 'lucide-react';
import { SCREENING_ALLOWED_ROLES } from '../../constants/clinical.js';
import { useActivePatient } from '../../context/ActivePatientContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { patientsService } from '../../services/patients/patientsService.js';
import { reportsService } from '../../services/reports/reportsService.js';
import { screeningService } from '../../services/screening/screeningService.js';
import { extractErrorMessage, formatDateTime, formatPercent } from '../../utils/formatters.js';
import { ClinicalDisclaimer } from '../../components/common/ClinicalDisclaimer.jsx';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { EmptyState, ErrorAlert, LoadingSkeleton } from '../../components/common/StateFeedback.jsx';

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function ReportsPage() {
  const { reportId } = useParams();
  const navigate = useNavigate();
  const { hasAnyRole } = useAuth();
  const { activePatient } = useActivePatient();
  const { notify } = useNotifications();
  const canManageBatches = hasAnyRole(SCREENING_ALLOWED_ROLES);

  const [reportTab, setReportTab] = useState('individual'); // individual | batch
  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState(activePatient?.id || '');
  const [patientReports, setPatientReports] = useState([]);
  const [loadingList, setLoadingList] = useState(false);

  const [batches, setBatches] = useState([]);
  const [batchReports, setBatchReports] = useState([]);
  const [loadingBatches, setLoadingBatches] = useState(false);

  const [activeReport, setActiveReport] = useState(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    patientsService
      .listPatients({ page: 1, limit: 100 })
      .then((res) => {
        setPatients(res.items);
        if (res.items.length > 0) {
          setSelectedPatientId((prev) => prev || activePatient?.id || res.items[0].id);
        }
      })
      .catch((err) => {
        setError(extractErrorMessage(err, 'Unable to load patient list'));
      });
  }, [activePatient]);

  useEffect(() => {
    if (!selectedPatientId) return;
    setLoadingList(true);
    patientsService
      .getPatientReports(selectedPatientId)
      .then(setPatientReports)
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoadingList(false));
  }, [selectedPatientId]);

  const loadBatchSection = useCallback(async () => {
    if (!canManageBatches) return;
    setLoadingBatches(true);
    try {
      const [batchList, savedBatchReports] = await Promise.all([
        screeningService.listBatches({ page: 1, limit: 20 }),
        reportsService.listBatchReports(),
      ]);
      setBatches(batchList.items || []);
      setBatchReports(savedBatchReports || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load batch reports'));
    } finally {
      setLoadingBatches(false);
    }
  }, [canManageBatches]);

  useEffect(() => {
    if (reportTab === 'batch' && canManageBatches) {
      loadBatchSection();
    } else if (reportTab === 'batch' && !canManageBatches) {
      setReportTab('individual');
    }
  }, [reportTab, canManageBatches, loadBatchSection]);

  const loadReportDetail = useCallback(async (id, signal) => {
    if (!id) {
      setActiveReport(null);
      return;
    }
    setLoadingReport(true);
    setError('');
    try {
      const data = await reportsService.getReport(id, signal);
      setActiveReport(data);
      if (data.report_scope === 'batch') {
        setReportTab('batch');
      }
    } catch (err) {
      if (err.code !== 'REQUEST_CANCELLED') {
        setError(extractErrorMessage(err, 'Failed to load screening report'));
      }
    } finally {
      setLoadingReport(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadReportDetail(reportId, controller.signal);
    return () => controller.abort();
  }, [reportId, loadReportDetail]);

  const handleDownloadPdf = async () => {
    if (!activeReport) return;
    setDownloadingPdf(true);
    try {
      const blob = await reportsService.downloadReportPdf(activeReport.id);
      triggerDownload(blob, `${activeReport.report_number || 'screening-report'}.pdf`);
    } catch (err) {
      notify({ title: 'PDF download failed', message: extractErrorMessage(err), tone: 'error' });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleExportBatchCsv = async (batchId) => {
    try {
      const blob = await reportsService.downloadBatchCsv(batchId);
      triggerDownload(blob, `batch-report-${batchId.slice(0, 8)}.csv`);
    } catch (err) {
      notify({ title: 'CSV export failed', message: extractErrorMessage(err), tone: 'error' });
    }
  };

  const handleExportBatchPdf = async (batchId) => {
    try {
      const blob = await reportsService.downloadBatchPdf(batchId);
      triggerDownload(blob, `batch-report-${batchId.slice(0, 8)}.pdf`);
    } catch (err) {
      notify({ title: 'PDF export failed', message: extractErrorMessage(err), tone: 'error' });
    }
  };

  const handleGenerateConsolidatedBatchReport = async (batchId) => {
    try {
      const created = await reportsService.generateBatchReport(batchId, 'json_and_pdf');
      notify({ title: 'Consolidated batch report generated', message: created.report_number, tone: 'success' });
      loadBatchSection();
      navigate(`/reports/${created.id}`);
    } catch (err) {
      notify({ title: 'Report failed', message: extractErrorMessage(err), tone: 'error' });
    }
  };

  const payload = activeReport?.report_payload || null;
  const isBatchPayload = payload?.reportScope === 'batch' || activeReport?.report_scope === 'batch';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Screening & Consolidated Batch Reports"
        subtitle="Individual patient screening reports are maintained separately from consolidated batch screening exports (CSV & PDF)."
        actions={
          <div
            role="tablist"
            aria-label="Report scope"
            className="inline-flex rounded-lg border border-[var(--color-border)] bg-white p-1 text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={reportTab === 'individual'}
              onClick={() => setReportTab('individual')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                reportTab === 'individual'
                  ? 'bg-[var(--color-primary)] text-white'
                  : 'text-[var(--color-muted)] hover:bg-[var(--color-surface-subtle)] hover:text-[var(--color-text-strong)]'
              }`}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Individual Patient Reports
            </button>
            {canManageBatches && (
              <button
                type="button"
                role="tab"
                aria-selected={reportTab === 'batch'}
                onClick={() => setReportTab('batch')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                  reportTab === 'batch'
                    ? 'bg-[var(--color-primary)] text-white'
                    : 'text-[var(--color-muted)] hover:bg-[var(--color-surface-subtle)] hover:text-[var(--color-text-strong)]'
                }`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Consolidated Batch Reports
              </button>
            )}
          </div>
        }
      />

      {error && <ErrorAlert title="Report Error" message={error} />}

      {reportTab === 'batch' && !reportId && (
        <div className="space-y-6">
          <section className="ui-surface overflow-hidden">
            <div className="border-b border-[var(--color-border-subtle)] px-5 py-3.5 text-sm font-semibold text-[var(--color-text-strong)]">
              Screening Batches — Consolidated CSV / PDF Export
            </div>
            {loadingBatches ? (
              <div className="p-5">
                <LoadingSkeleton rows={4} />
              </div>
            ) : batches.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={Layers}
                  title="No batch runs available"
                  description="Run a batch screening in Batch Scanning to generate consolidated batch CSV or PDF reports."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[var(--color-border-subtle)]">
                  <thead className="ui-table-head border-b border-[var(--color-border-subtle)]">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-semibold">Batch Name / ID</th>
                      <th scope="col" className="px-5 py-3 font-semibold">Date</th>
                      <th scope="col" className="px-5 py-3 font-semibold">Summary</th>
                      <th scope="col" className="px-5 py-3 font-semibold">Status</th>
                      <th scope="col" className="px-5 py-3 text-right font-semibold">Exports</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)] bg-white">
                    {batches.map((b) => (
                      <tr key={b.id} className="transition-colors hover:bg-[var(--color-surface-subtle)]">
                        <td className="ui-table-cell px-5">
                          <p className="font-medium text-[var(--color-text-strong)]">{b.batch_name}</p>
                          <p className="font-mono text-[11px] text-[var(--color-muted)]">{b.id}</p>
                        </td>
                        <td className="ui-table-cell px-5 tabular-nums text-[var(--color-text)]">
                          {formatDateTime(b.created_at)}
                        </td>
                        <td className="ui-table-cell px-5 tabular-nums text-[var(--color-text)]">
                          {b.processed_images}/{b.total_images} completed · {b.failed_images} failed
                        </td>
                        <td className="ui-table-cell px-5">
                          <StatusBadge
                            tone={
                              b.status === 'completed'
                                ? 'success'
                                : b.status === 'partial_failure'
                                  ? 'warning'
                                  : 'critical'
                            }
                          >
                            {b.status}
                          </StatusBadge>
                        </td>
                        <td className="ui-table-cell px-5 text-right">
                          <div className="inline-flex items-center gap-3 text-xs">
                            <button
                              type="button"
                              onClick={() => handleExportBatchCsv(b.id)}
                              className="font-medium text-[var(--color-secondary)] hover:underline"
                            >
                              CSV
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportBatchPdf(b.id)}
                              className="font-medium text-[var(--color-secondary)] hover:underline"
                            >
                              PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => handleGenerateConsolidatedBatchReport(b.id)}
                              className="font-medium text-[var(--color-primary)] hover:underline"
                            >
                              Save &amp; View
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {batchReports.length > 0 && (
            <section className="ui-surface overflow-hidden">
              <div className="border-b border-[var(--color-border-subtle)] px-5 py-3.5 text-sm font-semibold text-[var(--color-text-strong)]">
                Saved Consolidated Batch Reports
              </div>
              <div className="divide-y divide-[var(--color-border-subtle)] text-xs">
                {batchReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-[var(--color-surface-subtle)]"
                  >
                    <div>
                      <p className="font-semibold text-[var(--color-text-strong)]">{rep.report_number}</p>
                      <p className="mt-0.5 tabular-nums text-[11px] text-[var(--color-muted)]">
                        Batch: {rep.report_payload?.batchName || rep.batch_id} · Generated{' '}
                        {formatDateTime(rep.generated_at)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/reports/${rep.id}`)}
                      className="font-medium text-[var(--color-secondary)] hover:underline"
                    >
                      Open Report
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {(reportTab === 'individual' || reportId) && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Selector */}
          <section className="ui-surface space-y-4 self-start p-4 lg:col-span-4">
            {reportTab === 'individual' ? (
              <>
                <div>
                  <label htmlFor="report-patient" className="ui-label">
                    Select Patient
                  </label>
                  <select
                    id="report-patient"
                    value={selectedPatientId}
                    onChange={(e) => setSelectedPatientId(e.target.value)}
                    className="ui-input text-xs"
                  >
                    <option value="">-- Choose a patient --</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name} ({p.external_patient_code})
                      </option>
                    ))}
                  </select>
                </div>

                {loadingList ? (
                  <LoadingSkeleton rows={3} />
                ) : patientReports.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--color-muted)]">
                    No individual reports found for this patient.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--color-border-subtle)]">
                    {patientReports.map((rep) => {
                      const isSelected = rep.id === reportId;
                      return (
                        <button
                          key={rep.id}
                          type="button"
                          onClick={() => navigate(`/reports/${rep.id}`)}
                          className={`w-full rounded px-2.5 py-3 text-left text-xs transition-colors ${
                            isSelected
                              ? 'bg-[var(--color-secondary)]/10 font-semibold text-[var(--color-primary)]'
                              : 'hover:bg-[var(--color-surface-subtle)]'
                          }`}
                        >
                          <p className="text-[var(--color-text-strong)]">{rep.report_number}</p>
                          <p className="mt-0.5 tabular-nums text-[11px] text-[var(--color-muted)]">
                            {formatDateTime(rep.generated_at)} · {rep.report_format}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-2 text-xs">
                <p className="font-semibold text-[var(--color-text-strong)]">Saved Consolidated Batch Reports</p>
                {batchReports.map((rep) => (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => navigate(`/reports/${rep.id}`)}
                    className={`w-full rounded px-2.5 py-2.5 text-left transition-colors ${
                      rep.id === reportId
                        ? 'bg-[var(--color-secondary)]/10 font-semibold text-[var(--color-primary)]'
                        : 'hover:bg-[var(--color-surface-subtle)]'
                    }`}
                  >
                    <p className="text-[var(--color-text-strong)]">{rep.report_number}</p>
                    <p className="mt-0.5 tabular-nums text-[11px] text-[var(--color-muted)]">
                      {formatDateTime(rep.generated_at)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Right Report Viewer */}
          <div className="lg:col-span-8">
            {!reportId ? (
              <EmptyState
                icon={FileText}
                title="Select a screening report"
                description="Choose an individual patient report on the left, or switch to Consolidated Batch Reports to export CSV/PDF batch summaries."
              />
            ) : loadingReport ? (
              <LoadingSkeleton rows={6} />
            ) : !payload ? null : isBatchPayload ? (
              <section className="ui-surface space-y-5 p-6">
                <div className="flex flex-col gap-3 border-b border-[var(--color-border-subtle)] pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-lg font-semibold text-[var(--color-text-strong)]">{payload.reportNumber}</h2>
                    <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                      Consolidated Batch: {payload.batchName} ({payload.batchId})
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleExportBatchCsv(payload.batchId)}
                      className="ui-btn-secondary"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Export CSV
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      disabled={downloadingPdf}
                      className="ui-btn-primary"
                    >
                      {downloadingPdf ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Download PDF
                    </button>
                  </div>
                </div>

                <ClinicalDisclaimer title="Batch Screening Notice" tone="warning">
                  {payload.disclaimers?.modelPrediction}
                </ClinicalDisclaimer>

                <div className="overflow-x-auto rounded-lg border border-[var(--color-border-subtle)]">
                  <table className="min-w-full divide-y divide-[var(--color-border-subtle)]">
                    <thead className="ui-table-head border-b border-[var(--color-border-subtle)]">
                      <tr>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Patient</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Eye</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">DR Grade</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Glaucoma</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Status</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border-subtle)] bg-white">
                      {(payload.items || []).map((row, idx) => (
                        <tr key={row.imageId || idx} className="transition-colors hover:bg-[var(--color-surface-subtle)]">
                          <td className="ui-table-cell px-3 py-2.5">
                            <p className="font-medium text-[var(--color-text-strong)]">
                              {row.patientCode || row.patientId?.slice(0, 8)}
                            </p>
                            <p className="font-mono text-[10px] text-[var(--color-muted)]">
                              Img: {row.imageId?.slice(0, 8)} · Scr: {row.screeningId?.slice(0, 8)}
                            </p>
                          </td>
                          <td className="ui-table-cell px-3 py-2.5 capitalize">{row.eyeSide}</td>
                          <td className="ui-table-cell px-3 py-2.5">
                            {row.drGrade !== null && row.drGrade !== undefined
                              ? `Grade ${row.drGrade} (${row.drLabel || ''})`
                              : '—'}
                          </td>
                          <td className="ui-table-cell px-3 py-2.5 tabular-nums">
                            {row.glaucomaDetected !== null && row.glaucomaDetected !== undefined
                              ? `${row.glaucomaDetected ? 'Positive' : 'Negative'} (${formatPercent(row.glaucomaProbability)})`
                              : '—'}
                          </td>
                          <td className="ui-table-cell px-3 py-2.5">
                            <StatusBadge tone={row.processingStatus === 'completed' ? 'success' : 'critical'}>
                              {row.processingStatus}
                            </StatusBadge>
                          </td>
                          <td className="ui-table-cell px-3 py-2.5 tabular-nums text-[var(--color-muted)]">
                            {formatDateTime(row.screeningDate)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : (
              <section className="ui-surface space-y-5 p-6">
                <div className="flex flex-col gap-3 border-b border-[var(--color-border-subtle)] pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-lg font-semibold text-[var(--color-text-strong)]">
                      {payload.reportNumber}
                    </h2>
                    <p className="mt-0.5 tabular-nums text-xs text-[var(--color-muted)]">
                      Generated {formatDateTime(payload.generatedAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      to={`/screenings/${payload.screening?.id}`}
                      className="ui-btn-secondary"
                    >
                      View Screening
                    </Link>
                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      disabled={downloadingPdf}
                      className="ui-btn-primary"
                    >
                      {downloadingPdf ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Download PDF
                    </button>
                  </div>
                </div>

                <ClinicalDisclaimer title="Clinical Safety Notice" tone="warning">
                  {payload.disclaimers?.modelPrediction}
                </ClinicalDisclaimer>

                <div className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                      Patient
                    </p>
                    <p className="mt-1 font-semibold text-[var(--color-text-strong)]">{payload.patient?.fullName}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                      Patient Code
                    </p>
                    <p className="mt-1 font-mono font-medium text-[var(--color-text-strong)]">
                      {payload.patient?.externalPatientCode}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                      Screening Date
                    </p>
                    <p className="mt-1 font-medium tabular-nums text-[var(--color-text-strong)]">
                      {formatDateTime(payload.screening?.screeningDate)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                      Images Examined
                    </p>
                    <p className="mt-1 font-medium tabular-nums text-[var(--color-text-strong)]">
                      {payload.images?.length || 0}
                    </p>
                  </div>
                </div>

                {payload.images?.length > 0 && (
                  <div className="space-y-2 border-t border-[var(--color-border-subtle)] pt-4 text-xs">
                    <h3 className="font-semibold text-[var(--color-text-strong)]">Retinal Images &amp; Quality</h3>
                    {payload.images.map((img) => (
                      <div
                        key={img.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] px-3 py-2"
                      >
                        <span className="text-[var(--color-text)]">
                          Eye: <strong className="capitalize">{img.eyeSide}</strong> ·{' '}
                          {img.originalFilename} ({img.widthPx}×{img.heightPx})
                        </span>
                        <StatusBadge tone={img.qualityGrade === 'gradable' ? 'success' : 'warning'}>
                          {img.qualityGrade}
                        </StatusBadge>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2 border-t border-[var(--color-border-subtle)] pt-4 text-xs">
                  <h3 className="font-semibold text-[var(--color-text-strong)]">Model Predictions</h3>
                  {payload.predictions?.length === 0 ? (
                    <p className="text-[var(--color-muted)]">No completed predictions.</p>
                  ) : (
                    payload.predictions.map((pred) => (
                      <div
                        key={pred.id}
                        className="space-y-1.5 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold capitalize text-[var(--color-text-strong)]">
                            {pred.eyeSide} Eye · {pred.modelVersionTag}
                          </span>
                          {pred.uncertainPrediction && (
                            <StatusBadge tone="warning">Uncertain Prediction</StatusBadge>
                          )}
                        </div>
                        {pred.drSupported && (
                          <p className="text-[var(--color-text)]">
                            Diabetic Retinopathy: <strong>Grade {pred.drGrade} — {pred.drLabel}</strong>{' '}
                            (Confidence: {formatPercent(pred.drConfidence)})
                          </p>
                        )}
                        {pred.glaucomaSupported && (
                          <p className="text-[var(--color-text)]">
                            Glaucoma Screen:{' '}
                            <strong>{pred.glaucomaDetected ? 'Positive / Suspect' : 'Negative'}</strong>{' '}
                            (Prob: {formatPercent(pred.glaucomaProbability)})
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {payload.aiAnalysis && (
                  <div className="space-y-2 border-t border-[var(--color-border-subtle)] pt-4 text-xs">
                    <h3 className="font-semibold text-[var(--color-text-strong)]">
                      AI Explanation ({payload.aiAnalysis.llmModelName})
                    </h3>
                    <div className="whitespace-pre-wrap rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3 leading-relaxed text-[var(--color-text)]">
                      {payload.aiAnalysis.summaryText}
                    </div>
                  </div>
                )}

                <div className="space-y-2 border-t border-[var(--color-border-subtle)] pt-4 text-xs">
                  <h3 className="font-semibold text-[var(--color-text-strong)]">
                    Doctor Review (Separate from AI Outputs)
                  </h3>
                  {payload.doctorReviews?.length === 0 ? (
                    <p className="text-[var(--color-muted)]">Pending qualified clinician review.</p>
                  ) : (
                    payload.doctorReviews.map((rev) => (
                      <div
                        key={rev.id}
                        className="space-y-1 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3 text-[var(--color-text)]"
                      >
                        <p>
                          Status: <strong className="capitalize">{rev.reviewStatus}</strong> · Clinician DR Grade:{' '}
                          <strong>{rev.clinicianDrGrade ?? 'Not recorded'}</strong> · Glaucoma:{' '}
                          <strong className="capitalize">{rev.clinicianGlaucomaAssessment}</strong>
                        </p>
                        {rev.clinicalFindings && <p>Findings: {rev.clinicalFindings}</p>}
                        {rev.clinicalNotes && <p>Notes: {rev.clinicalNotes}</p>}
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
