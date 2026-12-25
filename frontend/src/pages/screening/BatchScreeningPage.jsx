import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  ScanEye,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useActivePatient } from '../../context/ActivePatientContext.jsx';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { patientsService } from '../../services/patients/patientsService.js';
import { reportsService } from '../../services/reports/reportsService.js';
import { screeningService } from '../../services/screening/screeningService.js';
import {
  extractErrorMessage,
  formatDateTime,
  formatFileSize,
  formatPercent,
} from '../../utils/formatters.js';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { ErrorAlert } from '../../components/common/StateFeedback.jsx';

const BATCH_STATUS_META = {
  pending: { label: 'Pending', tone: 'neutral' },
  processing: { label: 'Processing', tone: 'info' },
  completed: { label: 'Completed', tone: 'success' },
  partial_failure: { label: 'Partially Completed', tone: 'warning' },
  failed: { label: 'Failed', tone: 'critical' },
};

function parseMappingCsv(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]).map((h) => h.toLowerCase());
  const patIdx = headers.findIndex((h) =>
    ['patient_id', 'patient_code', 'patient', 'patientidentifier', 'patient_identifier'].includes(h)
  );
  const fileIdx = headers.findIndex((h) =>
    ['filename', 'file_name', 'image', 'image_filename'].includes(h)
  );
  const eyeIdx = headers.findIndex((h) => ['eye', 'eye_side', 'side'].includes(h));

  if (patIdx === -1 || fileIdx === -1) {
    throw new Error(
      'CSV must include header columns for patient identifier (e.g. patient_code or patient_id) and filename (e.g. filename).'
    );
  }

  return lines.slice(1).map((line) => {
    const cols = splitLine(line);
    const rawEye = (eyeIdx >= 0 ? cols[eyeIdx] : 'unknown').toLowerCase();
    const eyeSide = ['left', 'right', 'unknown'].includes(rawEye) ? rawEye : 'unknown';
    return {
      patientIdentifier: cols[patIdx] || '',
      filename: cols[fileIdx] || '',
      eyeSide,
    };
  });
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function BatchScreeningPage() {
  const { activePatient, triggerDashboardRefresh } = useActivePatient();
  const { notify } = useNotifications();

  const [patients, setPatients] = useState([]);
  const [mappingMode, setMappingMode] = useState('manual'); // manual | csv
  const [batchName, setBatchName] = useState(
    `Screening Batch ${new Date().toISOString().slice(0, 10)}`
  );
  const [queue, setQueue] = useState([]);
  const [runPredictions, setRunPredictions] = useState(true);
  const [includeGradcam, setIncludeGradcam] = useState(false);

  // CSV Mapping State (Workflow B)
  const [csvFilename, setCsvFilename] = useState('');
  const [csvValidation, setCsvValidation] = useState(null);
  const [validatingCsv, setValidatingCsv] = useState(false);

  const [processing, setProcessing] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState('');
  const [batchResult, setBatchResult] = useState(null);
  const [recentBatches, setRecentBatches] = useState([]);

  const loadInitialData = useCallback(async () => {
    try {
      const [patRes, batchRes] = await Promise.all([
        patientsService.listPatients({ page: 1, limit: 100 }),
        screeningService.listBatches({ page: 1, limit: 10 }),
      ]);
      setPatients(patRes.items);
      setRecentBatches(batchRes.items);
    } catch {
      // handled gracefully
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const handleFilesAdded = (fileList) => {
    setError('');
    const defaultPatientId = activePatient?.id || patients[0]?.id || '';
    const next = [];
    for (const file of Array.from(fileList || [])) {
      if (!['image/jpeg', 'image/jpg', 'image/png'].includes(file.type)) {
        setError(`Skipped "${file.name}": only JPEG and PNG images are supported.`);
        continue;
      }
      if (file.size > 15 * 1024 * 1024) {
        setError(`Skipped "${file.name}": file exceeds 15 MB limit.`);
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      next.push({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl,
        patientId: defaultPatientId,
        eyeSide: 'left',
        uploadStatus: 'pending', // pending | uploading | queued | uploaded | error
        uploadedImageId: null,
        errorMessage: '',
      });
    }
    setQueue((prev) => [...prev, ...next].slice(0, 50));
  };

  const updateRow = (localId, patch) => {
    setQueue((prev) => prev.map((r) => (r.localId === localId ? { ...r, ...patch } : r)));
  };

  const removeRow = (localId) => {
    setQueue((prev) => {
      const target = prev.find((r) => r.localId === localId);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((r) => r.localId !== localId);
    });
  };

  const applyActivePatientToAll = () => {
    if (!activePatient?.id) return;
    setQueue((prev) =>
      prev.map((item) =>
        item.uploadStatus === 'pending' ? { ...item, patientId: activePatient.id } : item
      )
    );
  };

  const handleCsvUpload = async (file) => {
    if (!file) return;
    setError('');
    setCsvFilename(file.name);
    setValidatingCsv(true);
    try {
      const text = await file.text();
      const parsedRows = parseMappingCsv(text);
      if (parsedRows.length === 0) {
        throw new Error('CSV contains no mapping rows.');
      }
      const validation = await screeningService.validateCsvMapping(parsedRows);
      setCsvValidation(validation);

      // Apply verified mappings ONLY to exact matching filenames in queue
      const byFilename = new Map();
      for (const row of validation.rows) {
        if (row.matched && row.patient) {
          byFilename.set(row.filename.trim().toLowerCase(), row);
        }
      }
      setQueue((prev) =>
        prev.map((item) => {
          const match = byFilename.get(item.file.name.trim().toLowerCase());
          if (!match) return item;
          return {
            ...item,
            patientId: match.patient.id,
            eyeSide: match.eyeSide || item.eyeSide,
          };
        })
      );
    } catch (err) {
      setCsvValidation(null);
      setError(extractErrorMessage(err, 'Failed to parse or validate CSV mapping'));
    } finally {
      setValidatingCsv(false);
    }
  };

  const csvCrossCheck = useMemo(() => {
    if (mappingMode !== 'csv' || !csvValidation) return null;
    const queueNames = new Set(queue.map((q) => q.file.name.trim().toLowerCase()));
    const unmatchedFilesInCsv = csvValidation.rows.filter(
      (r) => !queueNames.has(r.filename.trim().toLowerCase())
    );
    const csvNames = new Set(csvValidation.rows.map((r) => r.filename.trim().toLowerCase()));
    const unmappedUploadedFiles = queue.filter(
      (q) => !csvNames.has(q.file.name.trim().toLowerCase())
    );
    return {
      unmatchedPatientsCount: csvValidation.unmatchedCount,
      unmatchedFilesInCsv,
      unmappedUploadedFiles,
      hasBlockingErrors:
        csvValidation.unmatchedCount > 0 ||
        unmatchedFilesInCsv.length > 0 ||
        unmappedUploadedFiles.length > 0,
    };
  }, [mappingMode, csvValidation, queue]);

  const handleSubmitBatch = async () => {
    if (queue.length === 0) {
      setError('Add at least one retinal image to submit a batch.');
      return;
    }
    if (mappingMode === 'csv' && (!csvValidation || csvCrossCheck?.hasBlockingErrors)) {
      setError(
        'Resolve all unmatched patients and unmatched filenames in the CSV mapping before processing.'
      );
      return;
    }
    if (queue.some((item) => !item.patientId)) {
      setError('Every image must be explicitly mapped to a verified patient before submission.');
      return;
    }

    setProcessing(true);
    setError('');
    setBatchResult(null);

    const readyItems = [];
    for (const item of queue) {
      if (item.uploadedImageId) {
        readyItems.push({ patientId: item.patientId, imageId: item.uploadedImageId });
        continue;
      }
      updateRow(item.localId, { uploadStatus: 'uploading', errorMessage: '' });
      try {
        const uploaded = await screeningService.uploadImage({
          file: item.file,
          patientId: item.patientId,
          eyeSide: item.eyeSide,
        });
        updateRow(item.localId, {
          uploadStatus: 'uploaded',
          uploadedImageId: uploaded.id,
        });
        readyItems.push({ patientId: item.patientId, imageId: uploaded.id });
      } catch (err) {
        updateRow(item.localId, {
          uploadStatus: 'error',
          errorMessage: extractErrorMessage(err, 'Upload failed'),
        });
      }
    }

    if (readyItems.length === 0) {
      setProcessing(false);
      setError('All image uploads failed. Check file formats and permissions.');
      return;
    }

    try {
      const batch = await screeningService.createBatchScreening({
        batchName: batchName.trim(),
        items: readyItems,
        runPredictions,
        includeGradcam,
        mappingMetadata: {
          workflow: mappingMode,
          ...(csvFilename ? { csvFilename } : {}),
        },
      });
      setBatchResult(batch);
      triggerDashboardRefresh();
      loadInitialData();
      notify({
        title: 'Batch screening finished',
        message: `Completed: ${batch.processed_images}, Failed: ${batch.failed_images}`,
        tone: batch.failed_images > 0 ? 'warning' : 'success',
      });
    } catch (err) {
      setError(extractErrorMessage(err, 'Batch screening submission failed'));
    } finally {
      setProcessing(false);
    }
  };

  const handleRetryFailed = async (targetBatchId) => {
    setRetrying(true);
    setError('');
    try {
      const updated = await screeningService.retryBatch(targetBatchId, { includeGradcam });
      setBatchResult(updated);
      triggerDashboardRefresh();
      loadInitialData();
      notify({
        title: 'Batch retry completed',
        message: `Status: ${updated.status}`,
        tone: updated.failed_images > 0 ? 'warning' : 'success',
      });
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to retry batch items'));
    } finally {
      setRetrying(false);
    }
  };

  const handleLoadBatch = async (batchId) => {
    try {
      const detail = await screeningService.getBatchStatus(batchId);
      setBatchResult(detail);
    } catch (err) {
      notify({ title: 'Unable to load batch', message: extractErrorMessage(err), tone: 'error' });
    }
  };

  const handleExportCsv = async (batchId) => {
    try {
      const blob = await reportsService.downloadBatchCsv(batchId);
      downloadBlob(blob, `batch-report-${batchId.slice(0, 8)}.csv`);
    } catch (err) {
      notify({ title: 'CSV export failed', message: extractErrorMessage(err), tone: 'error' });
    }
  };

  const handleExportPdf = async (batchId) => {
    try {
      const blob = await reportsService.downloadBatchPdf(batchId);
      downloadBlob(blob, `batch-report-${batchId.slice(0, 8)}.pdf`);
    } catch (err) {
      notify({ title: 'PDF export failed', message: extractErrorMessage(err), tone: 'error' });
    }
  };

  const handleSaveConsolidatedReport = async (batchId) => {
    try {
      const saved = await reportsService.generateBatchReport(batchId, 'json_and_pdf');
      notify({
        title: 'Consolidated batch report saved',
        message: saved.report_number,
        tone: 'success',
      });
    } catch (err) {
      notify({ title: 'Save report failed', message: extractErrorMessage(err), tone: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Batch Retinal Scanning & Mapping"
        subtitle="Upload multiple retinal images via existing patient mapping or verified CSV mapping, track per-image inference, retry failures, and export consolidated reports."
        actions={
          <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-white p-1 text-xs">
            <Link
              to="/screenings/new"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-[var(--color-muted)] transition-colors hover:bg-[var(--color-surface-subtle)] hover:text-[var(--color-text-strong)]"
            >
              <ScanEye className="h-3.5 w-3.5" aria-hidden="true" />
              Single Screening
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-primary)] px-3 py-1.5 font-medium text-white">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Batch Scanning
            </span>
          </div>
        }
      />

      {error && <ErrorAlert title="Batch Workflow Error" message={error} />}

      {/* Workflow Mode Switcher */}
      <section className="ui-surface space-y-5 p-5">
        <div className="flex flex-col gap-3 border-b border-[var(--color-border-subtle)] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-subtle)] p-1 text-xs">
            <button
              type="button"
              onClick={() => setMappingMode('manual')}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                mappingMode === 'manual'
                  ? 'bg-white text-[var(--color-text-strong)] shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-text-strong)]'
              }`}
            >
              Workflow A: Existing Patient Mapping
            </button>
            <button
              type="button"
              onClick={() => setMappingMode('csv')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                mappingMode === 'csv'
                  ? 'bg-white text-[var(--color-text-strong)] shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-text-strong)]'
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              Workflow B: CSV-Based Mapping
            </button>
          </div>

          {mappingMode === 'manual' && activePatient && queue.length > 0 && (
            <button
              type="button"
              onClick={applyActivePatientToAll}
              className="ui-btn-secondary border-[var(--color-secondary)]/40 text-xs text-[var(--color-secondary)]"
            >
              Assign Active Patient ({activePatient.external_patient_code}) to Pending Images
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="batch-name" className="ui-label">
              Batch Name
            </label>
            <input
              id="batch-name"
              type="text"
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
              className="ui-input text-xs"
            />
          </div>
          <div className="flex items-end pb-2">
            <label htmlFor="batch-run-preds" className="inline-flex items-center gap-2 text-xs text-[var(--color-text)]">
              <input
                id="batch-run-preds"
                type="checkbox"
                checked={runPredictions}
                onChange={(e) => setRunPredictions(e.target.checked)}
                className="rounded border-[var(--color-border)] accent-[var(--color-secondary)]"
              />
              Run AI model inference automatically
            </label>
          </div>
          <div className="flex items-end pb-2">
            <label htmlFor="batch-gradcam" className="inline-flex items-center gap-2 text-xs text-[var(--color-text)]">
              <input
                id="batch-gradcam"
                type="checkbox"
                checked={includeGradcam}
                disabled={!runPredictions}
                onChange={(e) => setIncludeGradcam(e.target.checked)}
                className="rounded border-[var(--color-border)] accent-[var(--color-secondary)]"
              />
              Generate Grad-CAM heatmaps
            </label>
          </div>
        </div>

        {/* Workflow B: CSV Upload & Validation */}
        {mappingMode === 'csv' && (
          <div className="space-y-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold text-[var(--color-text-strong)]">
                  CSV Patient-to-Image Mapping Verification
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                  Upload a CSV with header columns <code className="font-mono">patient_code,filename,eye_side</code>. Unmatched patients or filenames are blocked before upload.
                </p>
              </div>
              <label className="ui-btn-secondary cursor-pointer">
                <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--color-secondary)]" aria-hidden="true" />
                {validatingCsv ? 'Validating...' : csvFilename || 'Choose CSV File'}
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => handleCsvUpload(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
            </div>

            {csvValidation && (
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap gap-2">
                  <StatusBadge tone="info">CSV Rows: {csvValidation.totalRows}</StatusBadge>
                  <StatusBadge tone="success">Matched Patients: {csvValidation.matchedCount}</StatusBadge>
                  {csvValidation.unmatchedCount > 0 && (
                    <StatusBadge tone="critical">
                      Unmatched Patients: {csvValidation.unmatchedCount}
                    </StatusBadge>
                  )}
                  {csvCrossCheck?.unmatchedFilesInCsv?.length > 0 && (
                    <StatusBadge tone="warning">
                      Missing Image Files: {csvCrossCheck.unmatchedFilesInCsv.length}
                    </StatusBadge>
                  )}
                  {csvCrossCheck?.unmappedUploadedFiles?.length > 0 && (
                    <StatusBadge tone="warning">
                      Files Not in CSV: {csvCrossCheck.unmappedUploadedFiles.length}
                    </StatusBadge>
                  )}
                </div>

                {csvCrossCheck?.hasBlockingErrors && (
                  <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-800">
                    <p className="flex items-center gap-1 font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      Mapping errors detected — resolve before processing:
                    </p>
                    {csvValidation.rows
                      .filter((r) => !r.matched)
                      .map((r) => (
                        <p key={r.rowIndex}>Row {r.rowIndex}: {r.error}</p>
                      ))}
                    {csvCrossCheck.unmatchedFilesInCsv.map((r) => (
                      <p key={`missing-${r.rowIndex}`}>
                        CSV filename &ldquo;{r.filename}&rdquo; has not been selected in the image dropzone below.
                      </p>
                    ))}
                    {csvCrossCheck.unmappedUploadedFiles.map((q) => (
                      <p key={`extra-${q.localId}`}>
                        Selected image &ldquo;{q.file.name}&rdquo; is not listed in the CSV mapping.
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Image Dropzone */}
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-surface-subtle)] p-6 text-center transition-colors hover:border-[var(--color-secondary)]">
          <UploadCloud className="h-7 w-7 text-[var(--color-secondary)]" aria-hidden="true" />
          <p className="mt-2 text-xs font-medium text-[var(--color-text-strong)]">
            Select multiple JPEG or PNG retinal images (max 50 per batch, 15 MB each)
          </p>
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png"
            onChange={(e) => handleFilesAdded(e.target.files)}
            className="sr-only"
          />
        </label>

        {queue.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-[var(--color-border-subtle)]">
            <table className="min-w-full divide-y divide-[var(--color-border-subtle)]">
              <thead className="ui-table-head border-b border-[var(--color-border-subtle)]">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Preview &amp; File</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Mapped Patient</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Eye</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Upload Status</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-subtle)] bg-white">
                {queue.map((item) => (
                  <tr key={item.localId} className="transition-colors hover:bg-[var(--color-surface-subtle)]">
                    <td className="ui-table-cell">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="h-10 w-10 shrink-0 rounded border border-[var(--color-border)] bg-[var(--color-sidebar)] object-cover"
                        />
                        <div className="min-w-0">
                          <p className="max-w-xs truncate text-xs font-medium text-[var(--color-text-strong)]">
                            {item.file.name}
                          </p>
                          <p className="tabular-nums text-[11px] text-[var(--color-muted)]">
                            {formatFileSize(item.file.size)}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="ui-table-cell">
                      <select
                        aria-label={`Mapped patient for ${item.file.name}`}
                        value={item.patientId}
                        disabled={processing || item.uploadStatus === 'uploaded' || mappingMode === 'csv'}
                        onChange={(e) => updateRow(item.localId, { patientId: e.target.value })}
                        className="h-8 rounded-md border border-[var(--color-border)] bg-white px-2 text-xs text-[var(--color-text-strong)] focus:border-[var(--color-secondary)] focus:outline-none disabled:bg-[var(--color-surface-subtle)] disabled:text-[var(--color-muted)]"
                      >
                        <option value="">-- Select patient --</option>
                        {patients.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.full_name} ({p.external_patient_code})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="ui-table-cell">
                      <select
                        aria-label={`Eye side for ${item.file.name}`}
                        value={item.eyeSide}
                        disabled={processing || item.uploadStatus === 'uploaded'}
                        onChange={(e) => updateRow(item.localId, { eyeSide: e.target.value })}
                        className="h-8 rounded-md border border-[var(--color-border)] bg-white px-2 text-xs text-[var(--color-text-strong)] focus:border-[var(--color-secondary)] focus:outline-none disabled:bg-[var(--color-surface-subtle)] disabled:text-[var(--color-muted)]"
                      >
                        <option value="left">Left</option>
                        <option value="right">Right</option>
                        <option value="unknown">Unknown</option>
                      </select>
                    </td>
                    <td className="ui-table-cell">
                      <StatusBadge
                        tone={
                          item.uploadStatus === 'uploaded'
                            ? 'success'
                            : item.uploadStatus === 'error'
                              ? 'critical'
                              : item.uploadStatus === 'uploading'
                                ? 'info'
                                : 'neutral'
                        }
                      >
                        {item.uploadStatus}
                      </StatusBadge>
                      {item.errorMessage && (
                        <p className="mt-1 text-[11px] text-rose-700">{item.errorMessage}</p>
                      )}
                    </td>
                    <td className="ui-table-cell text-right">
                      <button
                        type="button"
                        aria-label={`Remove ${item.file.name} from queue`}
                        disabled={processing}
                        onClick={() => removeRow(item.localId)}
                        className="text-[var(--color-muted)] transition-colors hover:text-[var(--color-danger)] disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-end border-t border-[var(--color-border-subtle)] pt-4">
          <button
            type="button"
            disabled={processing || queue.length === 0}
            onClick={handleSubmitBatch}
            className="ui-btn-primary px-4"
          >
            {processing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Processing Batch...
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Upload &amp; Run Batch ({queue.length})
              </>
            )}
          </button>
        </div>
      </section>

      {/* Active Batch Results */}
      {batchResult && (
        <section className="ui-surface space-y-4 p-5">
          <div className="flex flex-col gap-3 border-b border-[var(--color-border-subtle)] pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Layers className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">{batchResult.batch_name}</h2>
                <StatusBadge
                  tone={BATCH_STATUS_META[batchResult.status]?.tone || 'neutral'}
                >
                  {BATCH_STATUS_META[batchResult.status]?.label || batchResult.status}
                </StatusBadge>
              </div>
              <p className="mt-1 tabular-nums text-[11px] text-[var(--color-muted)]">
                Batch ID: <span className="font-mono">{batchResult.id}</span> · Succeeded:{' '}
                <strong className="font-medium text-[var(--color-text-strong)]">{batchResult.processed_images}</strong>/
                {batchResult.total_images} · Failed:{' '}
                <strong className="font-medium text-[var(--color-text-strong)]">{batchResult.failed_images}</strong>
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {batchResult.failed_images > 0 && (
                <button
                  type="button"
                  onClick={() => handleRetryFailed(batchResult.id)}
                  disabled={retrying}
                  className="ui-btn-secondary border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {retrying ? 'Retrying...' : 'Retry Failed Items'}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleExportCsv(batchResult.id)}
                className="ui-btn-secondary"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => handleExportPdf(batchResult.id)}
                className="ui-btn-secondary"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Export PDF
              </button>
              <button
                type="button"
                onClick={() => handleSaveConsolidatedReport(batchResult.id)}
                className="ui-btn-accent"
              >
                Save Consolidated Report
              </button>
            </div>
          </div>

          {batchResult.total_images > 0 && (
            <div className="space-y-1.5">
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--color-border-subtle)]">
                <div
                  className="h-full bg-[var(--color-positive)]"
                  style={{
                    width: `${Math.round(
                      ((batchResult.processed_images || 0) / batchResult.total_images) * 100
                    )}%`,
                  }}
                />
                <div
                  className="h-full bg-[var(--color-danger)]"
                  style={{
                    width: `${Math.round(
                      ((batchResult.failed_images || 0) / batchResult.total_images) * 100
                    )}%`,
                  }}
                />
              </div>
              <div className="flex flex-wrap gap-4 text-[11px] tabular-nums text-[var(--color-muted)]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[var(--color-positive)]" aria-hidden="true" />
                  Succeeded: {batchResult.processed_images}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[var(--color-danger)]" aria-hidden="true" />
                  Failed: {batchResult.failed_images}
                </span>
                <span>Total: {batchResult.total_images}</span>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-[var(--color-border-subtle)]">
            <table className="min-w-full divide-y divide-[var(--color-border-subtle)]">
              <thead className="ui-table-head border-b border-[var(--color-border-subtle)]">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Patient</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Image / Eye</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">DR Grade</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Glaucoma</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Status</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">Records</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-subtle)] bg-white">
                {(batchResult.items || []).map((row) => {
                  const pred = row.predictions;
                  return (
                    <tr key={row.id} className="transition-colors hover:bg-[var(--color-surface-subtle)]">
                      <td className="ui-table-cell">
                        <Link
                          to={`/patients/${row.patient_id || row.patients?.id}`}
                          className="font-medium text-[var(--color-text-strong)] hover:text-[var(--color-secondary)] hover:underline"
                        >
                          {row.patients?.full_name || 'Patient'}
                        </Link>
                        {row.patients?.external_patient_code && (
                          <p className="font-mono text-[11px] text-[var(--color-muted)]">
                            {row.patients.external_patient_code}
                          </p>
                        )}
                      </td>
                      <td className="ui-table-cell">
                        <p className="text-[var(--color-text-strong)]">
                          {row.retinal_images?.original_filename || row.image_id?.slice(0, 8)}
                        </p>
                        <p className="text-[11px] capitalize text-[var(--color-muted)]">
                          Eye: {row.retinal_images?.eye_side || 'unknown'}
                        </p>
                      </td>
                      <td className="ui-table-cell tabular-nums">
                        {pred ? (
                          <span>
                            Grade {pred.dr_grade} ({pred.dr_label}) · {formatPercent(pred.dr_confidence)}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="ui-table-cell tabular-nums">
                        {pred && pred.glaucoma_probability !== null ? (
                          <span>
                            {pred.glaucoma_detected ? 'Positive' : 'Negative'} (
                            {formatPercent(pred.glaucoma_probability)})
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="ui-table-cell">
                        <StatusBadge tone={row.status === 'completed' ? 'success' : 'critical'}>
                          {row.status}
                        </StatusBadge>
                        {row.error_message && (
                          <p className="mt-1 text-[11px] text-rose-700">{row.error_message}</p>
                        )}
                      </td>
                      <td className="ui-table-cell text-right">
                        {row.screening_session_id ? (
                          <Link
                            to={`/screenings/${row.screening_session_id}`}
                            className="text-xs font-medium text-[var(--color-secondary)] hover:underline"
                          >
                            Open Screening
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Recent Batch History */}
      {recentBatches.length > 0 && (
        <section className="ui-surface overflow-hidden">
          <div className="border-b border-[var(--color-border-subtle)] px-5 py-3.5 text-sm font-semibold text-[var(--color-text-strong)]">
            Recent Batch Runs
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[var(--color-border-subtle)]">
              <thead className="ui-table-head border-b border-[var(--color-border-subtle)]">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Batch Name</th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Created</th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Progress</th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Status</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-subtle)] bg-white">
                {recentBatches.map((b) => {
                  const meta = BATCH_STATUS_META[b.status] || { label: b.status, tone: 'neutral' };
                  return (
                    <tr key={b.id} className="transition-colors hover:bg-[var(--color-surface-subtle)]">
                      <td className="ui-table-cell px-5 font-medium text-[var(--color-text-strong)]">{b.batch_name}</td>
                      <td className="ui-table-cell px-5 tabular-nums text-[var(--color-text)]">
                        {formatDateTime(b.created_at)}
                      </td>
                      <td className="ui-table-cell px-5 tabular-nums text-[var(--color-text)]">
                        {b.processed_images}/{b.total_images} ok · {b.failed_images} failed
                      </td>
                      <td className="ui-table-cell px-5">
                        <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                      </td>
                      <td className="ui-table-cell px-5 text-right">
                        <div className="inline-flex items-center gap-3 text-xs">
                          <button
                            type="button"
                            onClick={() => handleLoadBatch(b.id)}
                            className="font-medium text-[var(--color-secondary)] hover:underline"
                          >
                            Inspect
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportCsv(b.id)}
                            className="font-medium text-[var(--color-muted)] hover:text-[var(--color-text-strong)] hover:underline"
                          >
                            CSV
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportPdf(b.id)}
                            className="font-medium text-[var(--color-muted)] hover:text-[var(--color-text-strong)] hover:underline"
                          >
                            PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
