import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Cpu,
  FileText,
  ImagePlus,
  Layers,
  Loader2,
  Plus,
  ScanEye,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { IMAGE_QUALITY_META } from '../../constants/clinical.js';
import { useActivePatient } from '../../context/ActivePatientContext.jsx';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { patientsService } from '../../services/patients/patientsService.js';
import { reportsService } from '../../services/reports/reportsService.js';
import { screeningService } from '../../services/screening/screeningService.js';
import { extractErrorMessage, formatDateTime, formatFileSize } from '../../utils/formatters.js';
import { AiInsightsPanel } from '../../components/ai-insights/AiInsightsPanel.jsx';
import { PatientFormModal } from '../../components/patients/PatientFormModal.jsx';
import { GradCamViewer } from '../../components/screening/GradCamViewer.jsx';
import { PredictionResultPanel } from '../../components/screening/PredictionResultPanel.jsx';
import { ReferralSupportCard } from '../../components/screening/ReferralSupportCard.jsx';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { ErrorAlert, UnavailableBanner } from '../../components/common/StateFeedback.jsx';

export function NewScreeningPage() {
  const [searchParams] = useSearchParams();
  const queryPatientId = searchParams.get('patientId') || '';
  const { activePatient, setActivePatient, triggerDashboardRefresh } = useActivePatient();
  const { notify } = useNotifications();

  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState(
    queryPatientId || activePatient?.id || ''
  );
  const [patientScreenings, setPatientScreenings] = useState([]);
  const [selectedExistingSessionId, setSelectedExistingSessionId] = useState('');
  const [registerModalOpen, setRegisterModalOpen] = useState(false);

  // Image selection & upload state
  const [selectedFile, setSelectedFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [eyeSide, setEyeSide] = useState('left');
  const [cameraModel, setCameraModel] = useState('');
  const [fieldOfView, setFieldOfView] = useState('');
  const [dilationStatus, setDilationStatus] = useState('unknown');
  const [screeningType, setScreeningType] = useState('routine');
  const [notes, setNotes] = useState('');
  const [includeGradcam, setIncludeGradcam] = useState(true);

  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadedImage, setUploadedImage] = useState(null);

  const [runningPrediction, setRunningPrediction] = useState(false);
  const [screeningSession, setScreeningSession] = useState(null);
  const [prediction, setPrediction] = useState(null);
  const [inferenceError, setInferenceError] = useState('');
  const [formError, setFormError] = useState('');

  const [generatingReport, setGeneratingReport] = useState(false);
  const [generatedReport, setGeneratedReport] = useState(null);

  const loadPatients = useCallback(async () => {
    try {
      const res = await patientsService.listPatients({ page: 1, limit: 100 });
      setPatients(res.items);
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Unable to load patient list'));
    }
  }, []);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  useEffect(() => {
    if (!selectedPatientId) {
      setPatientScreenings([]);
      setSelectedExistingSessionId('');
      return;
    }
    const found = patients.find((p) => p.id === selectedPatientId);
    if (found) setActivePatient(found);

    patientsService
      .getPatientScreenings(selectedPatientId)
      .then((rows) => setPatientScreenings(rows || []))
      .catch((err) => {
        setPatientScreenings([]);
        setFormError(extractErrorMessage(err, 'Unable to load existing screening sessions'));
      });
  }, [selectedPatientId, patients, setActivePatient]);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    };
  }, [localPreviewUrl]);

  const handleFilePick = (file) => {
    if (!file) return;
    setFormError('');
    if (!['image/jpeg', 'image/jpg', 'image/png'].includes(file.type)) {
      setFormError('Only JPEG and PNG retinal fundus images are supported by the backend.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setFormError('File exceeds the 15 MB maximum upload size.');
      return;
    }
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setSelectedFile(file);
    setLocalPreviewUrl(URL.createObjectURL(file));
    setUploadedImage(null);
    setPrediction(null);
    setScreeningSession(null);
    setGeneratedReport(null);
    setInferenceError('');
  };

  const clearSelectedFile = () => {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setSelectedFile(null);
    setLocalPreviewUrl('');
    setUploadedImage(null);
    setUploadProgress(0);
  };

  const handleRegisterPatient = async (payload) => {
    const created = await patientsService.createPatient(payload);
    await loadPatients();
    setSelectedPatientId(created.id);
    setActivePatient(created);
    notify({ title: 'Patient registered', message: created.full_name, tone: 'success' });
  };

  const handleUploadImage = async () => {
    if (!selectedPatientId) {
      setFormError('Please select or register a patient before uploading an image.');
      return;
    }
    if (!selectedFile) {
      setFormError('Please select a JPEG or PNG retinal fundus image.');
      return;
    }
    setFormError('');
    setUploading(true);
    setUploadProgress(0);
    try {
      const uploaded = await screeningService.uploadImage(
        {
          file: selectedFile,
          patientId: selectedPatientId,
          screeningSessionId: selectedExistingSessionId || '',
          eyeSide,
          cameraModel,
          fieldOfView,
          dilationStatus,
        },
        setUploadProgress
      );
      setUploadedImage(uploaded);
      notify({
        title: 'Image uploaded & validated',
        message: `${uploaded.width_px}x${uploaded.height_px} (${uploaded.qualityAssessment?.quality_grade || 'pending'})`,
        tone: 'success',
      });
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to upload retinal image'));
    } finally {
      setUploading(false);
    }
  };

  const handleRunScreening = async () => {
    if (!uploadedImage) return;
    setRunningPrediction(true);
    setInferenceError('');
    setFormError('');
    try {
      let session = screeningSession;
      if (!session && selectedExistingSessionId) {
        session =
          patientScreenings.find((s) => s.id === selectedExistingSessionId) || {
            id: selectedExistingSessionId,
          };
        setScreeningSession(session);
      } else if (!session) {
        session = await screeningService.createScreening({
          patientId: selectedPatientId,
          screeningType,
          leftEyeImageId: eyeSide === 'left' ? uploadedImage.id : null,
          rightEyeImageId: eyeSide === 'right' ? uploadedImage.id : null,
          notes: notes.trim() || undefined,
        });
        setScreeningSession(session);
      }

      const pred = await screeningService.analyzePrediction({
        screeningSessionId: session.id,
        imageId: uploadedImage.id,
        includeGradcam,
      });
      setPrediction(pred);
      triggerDashboardRefresh();
      notify({
        title: pred.alreadyComputed ? 'Existing prediction loaded' : 'AI prediction completed',
        message: `DR Grade ${pred.dr_grade ?? 'N/A'}`,
        tone: 'success',
      });
    } catch (err) {
      setInferenceError(
        extractErrorMessage(
          err,
          'Retinal AI inference service is currently unavailable or checkpoint not loaded.'
        )
      );
      notify({ title: 'Screening analysis failed', message: err.message, tone: 'error' });
    } finally {
      setRunningPrediction(false);
    }
  };

  const handleGenerateReport = async () => {
    if (!screeningSession) return;
    setGeneratingReport(true);
    try {
      const report = await reportsService.generateReport({
        screeningSessionId: screeningSession.id,
        format: 'json_and_pdf',
      });
      setGeneratedReport(report);
      notify({
        title: 'Report generated',
        message: report.report_number,
        tone: 'success',
      });
    } catch (err) {
      notify({ title: 'Report generation failed', message: extractErrorMessage(err), tone: 'error' });
    } finally {
      setGeneratingReport(false);
    }
  };

  const qualityMeta = uploadedImage?.qualityAssessment
    ? IMAGE_QUALITY_META[uploadedImage.qualityAssessment.quality_grade] || IMAGE_QUALITY_META.pending
    : null;

  const stepStates = [
    {
      number: 1,
      label: 'Patient & Session',
      done: Boolean(selectedPatientId),
      active: !selectedPatientId,
    },
    {
      number: 2,
      label: 'Upload & Quality Check',
      done: Boolean(uploadedImage),
      active: Boolean(selectedPatientId) && !uploadedImage,
    },
    {
      number: 3,
      label: 'Inference & Results',
      done: Boolean(prediction),
      active: Boolean(uploadedImage) && !prediction,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Unified Retinal Screening & Image Upload"
        subtitle="Select patient, attach to an existing or new screening session, upload fundus image, and run model inference."
        actions={
          <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-white p-1 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-primary)] px-3 py-1.5 font-medium text-white">
              <ScanEye className="h-3.5 w-3.5" aria-hidden="true" />
              Single Screening
            </span>
            <Link
              to="/screenings/batch"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-[var(--color-muted)] transition-colors hover:bg-[var(--color-surface-subtle)] hover:text-[var(--color-text-strong)]"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Batch Scanning
            </Link>
          </div>
        }
      />

      {/* Workflow Step Indicator */}
      <ol
        aria-label="Screening workflow progress"
        className="ui-surface grid grid-cols-1 divide-y divide-[var(--color-border-subtle)] sm:grid-cols-3 sm:divide-x sm:divide-y-0"
      >
        {stepStates.map((step) => (
          <li key={step.number} className="flex items-center gap-2.5 px-4 py-2.5 text-xs">
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${
                step.done
                  ? 'bg-[var(--color-positive)] text-white'
                  : step.active
                    ? 'bg-[var(--color-primary)] text-white'
                    : 'bg-[var(--color-border-subtle)] text-[var(--color-muted)]'
              }`}
              aria-hidden="true"
            >
              {step.done ? <CheckCircle2 className="h-3.5 w-3.5" /> : step.number}
            </span>
            <span
              className={
                step.done || step.active
                  ? 'font-medium text-[var(--color-text-strong)]'
                  : 'text-[var(--color-muted)]'
              }
            >
              {step.label}
            </span>
          </li>
        ))}
      </ol>

      {formError && <ErrorAlert title="Screening Input Error" message={formError} />}

      {/* Step 1 & 2: Patient + Image Upload */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="ui-surface space-y-5 p-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">1. Patient &amp; Session</h2>
              <button
                type="button"
                onClick={() => setRegisterModalOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-secondary)] hover:underline"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Register Patient
              </button>
            </div>

            <div className="mt-3">
              <label htmlFor="scr-patient" className="ui-label">
                Select Patient *
              </label>
              <select
                id="scr-patient"
                value={selectedPatientId}
                onChange={(e) => {
                  setSelectedPatientId(e.target.value);
                  setSelectedExistingSessionId('');
                }}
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

            {selectedPatientId && (
              <div className="mt-3">
                <label htmlFor="scr-existing" className="ui-label">
                  Screening Session
                </label>
                <select
                  id="scr-existing"
                  value={selectedExistingSessionId}
                  onChange={(e) => setSelectedExistingSessionId(e.target.value)}
                  disabled={Boolean(uploadedImage)}
                  className="ui-input text-xs"
                >
                  <option value="">Create new screening session</option>
                  {patientScreenings.map((s) => (
                    <option key={s.id} value={s.id}>
                      Attach to {formatDateTime(s.screening_date)} ({s.status})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="scr-eye" className="ui-label">
                Eye Examined *
              </label>
              <select
                id="scr-eye"
                value={eyeSide}
                onChange={(e) => setEyeSide(e.target.value)}
                disabled={Boolean(uploadedImage)}
                className="ui-input text-xs"
              >
                <option value="left">Left Eye (OS)</option>
                <option value="right">Right Eye (OD)</option>
                <option value="unknown">Unspecified</option>
              </select>
            </div>

            <div>
              <label htmlFor="scr-type" className="ui-label">
                Screening Type
              </label>
              <select
                id="scr-type"
                value={screeningType}
                onChange={(e) => setScreeningType(e.target.value)}
                disabled={Boolean(selectedExistingSessionId)}
                className="ui-input text-xs"
              >
                <option value="routine">Routine</option>
                <option value="follow_up">Follow-Up</option>
                <option value="research">Research</option>
              </select>
            </div>

            <div>
              <label htmlFor="scr-camera" className="ui-label">
                Camera Model
              </label>
              <input
                id="scr-camera"
                type="text"
                value={cameraModel}
                onChange={(e) => setCameraModel(e.target.value)}
                placeholder="Optional"
                className="ui-input text-xs"
              />
            </div>

            <div>
              <label htmlFor="scr-dilation" className="ui-label">
                Dilation Status
              </label>
              <select
                id="scr-dilation"
                value={dilationStatus}
                onChange={(e) => setDilationStatus(e.target.value)}
                className="ui-input text-xs"
              >
                <option value="unknown">Unknown</option>
                <option value="dilated">Dilated</option>
                <option value="undilated">Undilated</option>
              </select>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="scr-fov" className="ui-label">
                Field of View
              </label>
              <input
                id="scr-fov"
                type="text"
                value={fieldOfView}
                onChange={(e) => setFieldOfView(e.target.value)}
                placeholder="e.g. 45-degree macula-centered"
                className="ui-input text-xs"
              />
            </div>
            <div>
              <label htmlFor="scr-notes" className="ui-label">
                Clinical Context Notes
              </label>
              <textarea
                id="scr-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional screening notes..."
                className="w-full rounded-[9px] border border-[var(--color-border)] bg-white px-3 py-2 text-xs text-[var(--color-text-strong)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-secondary)]/25"
              />
            </div>
          </div>
        </section>

        {/* Upload Dropzone & Quality Verification */}
        <section className="ui-surface space-y-4 p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">
              2. Retinal Fundus Image Upload &amp; Quality Check
            </h2>
            <Link
              to="/screenings/batch"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-secondary)] hover:underline"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Upload multiple images
            </Link>
          </div>

          {!selectedFile ? (
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleFilePick(e.dataTransfer.files?.[0]);
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed p-10 text-center transition-colors ${
                dragOver
                  ? 'border-[var(--color-secondary)] bg-[var(--color-secondary)]/10'
                  : 'border-[var(--color-border)] bg-[var(--color-surface-subtle)] hover:border-[var(--color-secondary)]'
              }`}
            >
              <UploadCloud className="h-8 w-8 text-[var(--color-secondary)]" aria-hidden="true" />
              <p className="mt-2.5 text-sm font-medium text-[var(--color-text-strong)]">
                Drop retinal fundus image here, or click to browse
              </p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                Supported formats: JPEG, PNG (minimum 64×64 px, max 15 MB)
              </p>
              <input
                type="file"
                accept="image/jpeg,image/png"
                onChange={(e) => handleFilePick(e.target.files?.[0])}
                className="sr-only"
              />
            </label>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex items-center justify-center overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-sidebar)]">
                  <img
                    src={uploadedImage?.signedUrl || localPreviewUrl}
                    alt="Selected fundus preview"
                    className="mx-auto max-h-56 w-full object-contain"
                  />
                </div>

                <div className="flex flex-col justify-between space-y-3 text-xs">
                  <div className="space-y-1.5">
                    <p className="truncate font-semibold text-[var(--color-text-strong)]">{selectedFile.name}</p>
                    <p className="tabular-nums text-[var(--color-muted)]">
                      Size: {formatFileSize(selectedFile.size)} · Eye:{' '}
                      <span className="capitalize">{eyeSide}</span>
                    </p>

                    {uploadedImage && (
                      <div className="mt-2 space-y-1.5 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3">
                        <div className="flex items-center gap-1.5 font-semibold text-[var(--color-positive)]">
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          Stored in Private Bucket
                        </div>
                        <p className="tabular-nums text-[var(--color-text)]">
                          Dimensions: {uploadedImage.width_px} × {uploadedImage.height_px} px
                        </p>
                        {qualityMeta && (
                          <div className="pt-1">
                            <StatusBadge tone={qualityMeta.tone}>{qualityMeta.label}</StatusBadge>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {!uploadedImage && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleUploadImage}
                        disabled={uploading || !selectedPatientId}
                        className="ui-btn-accent"
                      >
                        <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                        {uploading ? `Uploading (${uploadProgress}%)...` : 'Upload & Validate Image'}
                      </button>
                      <button
                        type="button"
                        onClick={clearSelectedFile}
                        disabled={uploading}
                        className="ui-btn-secondary"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Replace
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {uploading && (
                <div
                  role="progressbar"
                  aria-valuenow={uploadProgress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-border-subtle)]"
                >
                  <div
                    className="h-full bg-[var(--color-secondary)] transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Step 3: Submit Screening & Run AI */}
          <div className="flex flex-col gap-3 border-t border-[var(--color-border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <label htmlFor="scr-gradcam" className="inline-flex items-center gap-2 text-xs text-[var(--color-text)]">
              <input
                id="scr-gradcam"
                type="checkbox"
                checked={includeGradcam}
                onChange={(e) => setIncludeGradcam(e.target.checked)}
                className="rounded border-[var(--color-border)] accent-[var(--color-secondary)]"
              />
              Request Grad-CAM heatmap visualization
            </label>

            <button
              type="button"
              onClick={handleRunScreening}
              disabled={!uploadedImage || runningPrediction}
              className="ui-btn-primary px-4"
            >
              {runningPrediction ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Running Retinal Model Inference...
                </>
              ) : (
                <>
                  <Cpu className="h-4 w-4" aria-hidden="true" />
                  {prediction ? 'Re-Run Screening Analysis' : '3. Submit & Run AI Screening'}
                </>
              )}
            </button>
          </div>
        </section>
      </div>

      {/* Inference Error / Unavailable State */}
      {inferenceError && (
        <UnavailableBanner
          title="AI Prediction Could Not Complete"
          message={`${inferenceError} No synthetic or fallback prediction was generated.`}
        />
      )}

      {/* Step 4: Completed Screening Results */}
      {prediction && (
        <div className="space-y-6 border-t border-[var(--color-border-subtle)] pt-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-[var(--color-text-strong)]">
                Screening Prediction &amp; Analysis Results
              </h2>
              <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                Screening Session ID: <span className="font-mono">{screeningSession?.id}</span>
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                to={`/screenings/${screeningSession?.id}`}
                className="ui-btn-secondary"
              >
                Open Full Screening Record
              </Link>
              {generatedReport ? (
                <Link
                  to={`/reports/${generatedReport.id}`}
                  className="ui-btn-accent"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  View Report ({generatedReport.report_number})
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={handleGenerateReport}
                  disabled={generatingReport}
                  className="ui-btn-accent"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  {generatingReport ? 'Generating PDF Report...' : 'Generate PDF & JSON Report'}
                </button>
              )}
            </div>
          </div>

          <PredictionResultPanel
            prediction={prediction}
            qualityAssessment={uploadedImage?.qualityAssessment}
          />

          <ReferralSupportCard referral={prediction.referralRecommendation} />

          <GradCamViewer
            originalImageUrl={uploadedImage?.signedUrl || localPreviewUrl}
            explanations={prediction.explanations}
          />

          <AiInsightsPanel predictionId={prediction.id} />
        </div>
      )}

      <PatientFormModal
        open={registerModalOpen}
        onClose={() => setRegisterModalOpen(false)}
        onSubmit={handleRegisterPatient}
      />
    </div>
  );
}
