import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Edit2, FileText, History, Image as ImageIcon, Plus, Save, ScanEye } from 'lucide-react';
import {
  CLINICAL_DISCLAIMERS,
  CLINICAL_STAFF_ROLES,
  IMAGE_QUALITY_META,
  SCREENING_STATUS_META,
} from '../../constants/clinical.js';
import { useActivePatient } from '../../context/ActivePatientContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { patientsService } from '../../services/patients/patientsService.js';
import {
  calculateAge,
  extractErrorMessage,
  formatDate,
  formatDateTime,
  formatPercent,
} from '../../utils/formatters.js';
import { ClinicalDisclaimer } from '../../components/common/ClinicalDisclaimer.jsx';
import { PatientFormModal } from '../../components/patients/PatientFormModal.jsx';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { EmptyState, ErrorAlert, LoadingSkeleton } from '../../components/common/StateFeedback.jsx';

export function PatientDetailPage() {
  const { patientId } = useParams();
  const { hasAnyRole } = useAuth();
  const { setActivePatient } = useActivePatient();
  const { notify } = useNotifications();
  const canEditRole = hasAnyRole(CLINICAL_STAFF_ROLES);

  const [patient, setPatient] = useState(null);
  const [timeline, setTimeline] = useState(null);
  const [images, setImages] = useState([]);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editOpen, setEditOpen] = useState(false);

  const [medForm, setMedForm] = useState({
    diabetesStatus: 'unknown',
    diabetesDurationYears: '',
    hba1cPercent: '',
    hypertension: false,
    familyHistoryGlaucoma: false,
    intraocularPressureLeftMmhg: '',
    intraocularPressureRightMmhg: '',
    clinicalNotes: '',
  });
  const [savingMed, setSavingMed] = useState(false);

  const loadAll = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const [pat, tl, imgs, rpts] = await Promise.all([
          patientsService.getPatient(patientId, signal),
          patientsService.getTimeline(patientId, signal),
          patientsService.getPatientImages(patientId, signal),
          patientsService.getPatientReports(patientId, signal),
        ]);
        setPatient(pat);
        setActivePatient(pat);
        setTimeline(tl);
        setImages(imgs);
        setReports(rpts);

        const med = pat.latestMedicalInformation;
        if (med) {
          setMedForm({
            diabetesStatus: med.diabetes_status || 'unknown',
            diabetesDurationYears: med.diabetes_duration_years ?? '',
            hba1cPercent: med.hba1c_percent ?? '',
            hypertension: Boolean(med.hypertension),
            familyHistoryGlaucoma: Boolean(med.family_history_glaucoma),
            intraocularPressureLeftMmhg: med.intraocular_pressure_left_mmhg ?? '',
            intraocularPressureRightMmhg: med.intraocular_pressure_right_mmhg ?? '',
            clinicalNotes: med.clinical_notes || '',
          });
        }
      } catch (err) {
        if (err.code !== 'REQUEST_CANCELLED') {
          setError(extractErrorMessage(err, 'Failed to load patient details'));
        }
      } finally {
        setLoading(false);
      }
    },
    [patientId]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadAll(controller.signal);
    return () => controller.abort();
  }, [loadAll]);

  const handleUpdatePatient = async (payload) => {
    await patientsService.updatePatient(patientId, payload);
    notify({ title: 'Patient updated', tone: 'success' });
    loadAll();
  };

  const handleSaveMedicalInfo = async (e) => {
    e.preventDefault();
    setSavingMed(true);
    try {
      await patientsService.upsertMedicalInfo(patientId, {
        diabetesStatus: medForm.diabetesStatus,
        diabetesDurationYears:
          medForm.diabetesDurationYears === '' ? null : Number(medForm.diabetesDurationYears),
        hba1cPercent: medForm.hba1cPercent === '' ? null : Number(medForm.hba1cPercent),
        hypertension: medForm.hypertension,
        familyHistoryGlaucoma: medForm.familyHistoryGlaucoma,
        intraocularPressureLeftMmhg:
          medForm.intraocularPressureLeftMmhg === ''
            ? null
            : Number(medForm.intraocularPressureLeftMmhg),
        intraocularPressureRightMmhg:
          medForm.intraocularPressureRightMmhg === ''
            ? null
            : Number(medForm.intraocularPressureRightMmhg),
        clinicalNotes: medForm.clinicalNotes || null,
      });
      notify({ title: 'Medical metadata saved', tone: 'success' });
      loadAll();
    } catch (err) {
      notify({ title: 'Failed to save medical info', message: extractErrorMessage(err), tone: 'error' });
    } finally {
      setSavingMed(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={7} />;
  if (error) return <ErrorAlert title="Patient Load Error" message={error} onRetry={() => loadAll()} />;
  if (!patient) return null;

  const age = calculateAge(patient.date_of_birth);
  const isReadOnlyRecord = patient.record_status && patient.record_status !== 'active';
  const canEdit = canEditRole && !isReadOnlyRecord;
  const timelineRows = timeline?.timeline || [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Patient Record · ${patient.external_patient_code}`}
        title={patient.full_name}
        backLink={
          <Link
            to="/patients"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-secondary)] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Patients
          </Link>
        }
        actions={
          canEdit ? (
            <>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="ui-btn-secondary"
              >
                <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit Profile
              </button>
              <Link
                to={`/screenings/new?patientId=${patient.id}`}
                className="ui-btn-primary"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New Screening
              </Link>
            </>
          ) : null
        }
      />

      {isReadOnlyRecord && (
        <ClinicalDisclaimer title="Read-Only Record" tone="warning">
          This patient record has status <strong>{patient.record_status}</strong> under the retention policy. Edits and new screenings are locked, while historical records remain viewable.
        </ClinicalDisclaimer>
      )}

      {/* Patient Demographic & Contact Summary */}
      <section
        aria-label="Patient demographics and contact summary"
        className="ui-surface grid grid-cols-2 gap-4 p-5 sm:grid-cols-3 lg:grid-cols-5"
      >
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Date of Birth / Age
          </p>
          <p className="mt-1 text-xs font-semibold tabular-nums text-[var(--color-text-strong)]">
            {patient.date_of_birth ? `${patient.date_of_birth} (${age ?? '?'} yrs)` : '—'}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Sex at Birth
          </p>
          <p className="mt-1 text-xs font-semibold capitalize text-[var(--color-text-strong)]">
            {(patient.sex_at_birth || 'unknown').replace(/_/g, ' ')}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Consent Status
          </p>
          <div className="mt-1">
            <StatusBadge
              tone={
                patient.consent_status === 'granted'
                  ? 'success'
                  : patient.consent_status === 'revoked'
                    ? 'critical'
                    : 'warning'
              }
            >
              {patient.consent_status}
            </StatusBadge>
          </div>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Contact
          </p>
          <p className="mt-1 truncate text-xs font-medium text-[var(--color-text-strong)]">
            {patient.contact_email || patient.contact_phone || '—'}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Registered
          </p>
          <p className="mt-1 text-xs font-medium tabular-nums text-[var(--color-text-strong)]">
            {formatDate(patient.created_at)}
          </p>
        </div>
      </section>

      {/* Clinical Context / Medical Metadata */}
      <section className="ui-surface p-5">
        <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">Structured Medical Information</h2>
        <p className="mt-0.5 text-xs text-[var(--color-muted)]">
          Optional clinical context (HbA1c, diabetes history, IOP) supplied for screening interpretation.
        </p>

        <form onSubmit={handleSaveMedicalInfo} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="med-diabetes-status" className="ui-label">
                Diabetes Status
              </label>
              <select
                id="med-diabetes-status"
                disabled={!canEdit}
                value={medForm.diabetesStatus}
                onChange={(e) => setMedForm((p) => ({ ...p, diabetesStatus: e.target.value }))}
                className="ui-input text-xs"
              >
                <option value="unknown">Unknown</option>
                <option value="none">None</option>
                <option value="type_1">Type 1</option>
                <option value="type_2">Type 2</option>
                <option value="gestational">Gestational</option>
              </select>
            </div>

            <div>
              <label htmlFor="med-diabetes-duration" className="ui-label">
                Duration (Years)
              </label>
              <input
                id="med-diabetes-duration"
                type="number"
                step="0.5"
                min="0"
                disabled={!canEdit}
                value={medForm.diabetesDurationYears}
                onChange={(e) =>
                  setMedForm((p) => ({ ...p, diabetesDurationYears: e.target.value }))
                }
                className="ui-input text-xs tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="med-hba1c" className="ui-label">
                HbA1c (%)
              </label>
              <input
                id="med-hba1c"
                type="number"
                step="0.1"
                min="0"
                max="30"
                disabled={!canEdit}
                value={medForm.hba1cPercent}
                onChange={(e) => setMedForm((p) => ({ ...p, hba1cPercent: e.target.value }))}
                className="ui-input text-xs tabular-nums"
              />
            </div>

            <div className="flex flex-col justify-end gap-2 pb-1 text-xs">
              <label
                htmlFor="med-hypertension"
                className="inline-flex items-center gap-2 text-[var(--color-text)]"
              >
                <input
                  id="med-hypertension"
                  type="checkbox"
                  disabled={!canEdit}
                  checked={medForm.hypertension}
                  onChange={(e) => setMedForm((p) => ({ ...p, hypertension: e.target.checked }))}
                  className="rounded border-[var(--color-border)] accent-[var(--color-secondary)]"
                />
                Hypertension
              </label>
              <label
                htmlFor="med-family-glaucoma"
                className="inline-flex items-center gap-2 text-[var(--color-text)]"
              >
                <input
                  id="med-family-glaucoma"
                  type="checkbox"
                  disabled={!canEdit}
                  checked={medForm.familyHistoryGlaucoma}
                  onChange={(e) =>
                    setMedForm((p) => ({ ...p, familyHistoryGlaucoma: e.target.checked }))
                  }
                  className="rounded border-[var(--color-border)] accent-[var(--color-secondary)]"
                />
                Family History of Glaucoma
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="med-iop-left" className="ui-label">
                Left Eye IOP (mmHg)
              </label>
              <input
                id="med-iop-left"
                type="number"
                step="0.5"
                min="0"
                disabled={!canEdit}
                value={medForm.intraocularPressureLeftMmhg}
                onChange={(e) =>
                  setMedForm((p) => ({ ...p, intraocularPressureLeftMmhg: e.target.value }))
                }
                className="ui-input text-xs tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="med-iop-right" className="ui-label">
                Right Eye IOP (mmHg)
              </label>
              <input
                id="med-iop-right"
                type="number"
                step="0.5"
                min="0"
                disabled={!canEdit}
                value={medForm.intraocularPressureRightMmhg}
                onChange={(e) =>
                  setMedForm((p) => ({ ...p, intraocularPressureRightMmhg: e.target.value }))
                }
                className="ui-input text-xs tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="med-clinical-notes" className="ui-label">
                Clinical Notes
              </label>
              <input
                id="med-clinical-notes"
                type="text"
                disabled={!canEdit}
                value={medForm.clinicalNotes}
                onChange={(e) => setMedForm((p) => ({ ...p, clinicalNotes: e.target.value }))}
                className="ui-input text-xs"
              />
            </div>
          </div>

          {canEdit && (
            <div className="flex justify-end border-t border-[var(--color-border-subtle)] pt-4">
              <button
                type="submit"
                disabled={savingMed}
                className="ui-btn-accent"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {savingMed ? 'Saving...' : 'Save Medical Context'}
              </button>
            </div>
          )}
        </form>
      </section>

      {/* Longitudinal Screening Comparison Timeline */}
      <section className="ui-surface space-y-4 p-5">
        <div className="flex items-start gap-2.5">
          <History className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-secondary)]" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">
              Longitudinal Screening Comparison &amp; History
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">
              Chronological left-eye and right-eye screening comparison across visits.
            </p>
          </div>
        </div>

        <ClinicalDisclaimer title="Longitudinal Comparison Notice">
          {timeline?.disclaimer || CLINICAL_DISCLAIMERS.LONGITUDINAL}
        </ClinicalDisclaimer>

        {timelineRows.length === 0 ? (
          <EmptyState
            icon={ScanEye}
            title="No screening history for this patient"
            description="Start a retinal screening session to build this patient's longitudinal record."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[var(--color-border-subtle)]">
            <table className="min-w-full divide-y divide-[var(--color-border-subtle)]">
              <thead className="ui-table-head border-b border-[var(--color-border-subtle)]">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Date</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Status</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Left Eye Model Output</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Right Eye Model Output</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-subtle)] bg-white">
                {timelineRows.map((entry) => {
                  const statusMeta = SCREENING_STATUS_META[entry.status] || {
                    label: entry.status,
                    tone: 'neutral',
                  };
                  const renderEye = (pred) => {
                    if (!pred) return <span className="text-xs text-[var(--color-muted)]">Not examined</span>;
                    return (
                      <div className="space-y-0.5">
                        <p className="text-xs font-medium text-[var(--color-text-strong)]">
                          DR {pred.dr_grade} ({pred.dr_label}) · {formatPercent(pred.dr_confidence)}
                        </p>
                        <p className="text-[11px] tabular-nums text-[var(--color-muted)]">
                          Glaucoma: {pred.glaucoma_detected ? 'Positive' : 'Negative'} (
                          {formatPercent(pred.glaucoma_probability)})
                        </p>
                      </div>
                    );
                  };
                  return (
                    <tr key={entry.screeningId} className="transition-colors hover:bg-[var(--color-surface-subtle)]">
                      <td className="ui-table-cell tabular-nums text-[var(--color-text)]">
                        {formatDateTime(entry.screeningDate)}
                      </td>
                      <td className="ui-table-cell">
                        <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
                      </td>
                      <td className="ui-table-cell">{renderEye(entry.leftEyePrediction)}</td>
                      <td className="ui-table-cell">{renderEye(entry.rightEyePrediction)}</td>
                      <td className="ui-table-cell text-right">
                        <Link
                          to={`/screenings/${entry.screeningId}`}
                          className="text-xs font-medium text-[var(--color-secondary)] hover:underline"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Uploaded Retinal Images & Linked Predictions */}
      <section className="ui-surface space-y-4 p-5">
        <div className="flex items-start gap-2.5">
          <ImageIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-secondary)]" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">
              Uploaded Retinal Images &amp; Predictions ({images.length})
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">
              All fundus images linked to this patient, their quality assessments, and model outputs.
            </p>
          </div>
        </div>

        {images.length === 0 ? (
          <EmptyState
            icon={ImageIcon}
            title="No retinal images uploaded for this patient"
            description="Upload single or batch retinal images to populate this gallery."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {images.map((img) => {
              const latestPred = (img.predictions || [])[0] || null;
              const qMeta =
                IMAGE_QUALITY_META[img.qualityAssessment?.quality_grade] ||
                IMAGE_QUALITY_META.pending;
              return (
                <article
                  key={img.id}
                  className="overflow-hidden rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] text-xs"
                >
                  <div className="flex h-40 items-center justify-center bg-[var(--color-sidebar)]">
                    {img.signedUrl ? (
                      <img
                        src={img.signedUrl}
                        alt={img.original_filename}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <span className="text-white/65">Preview unavailable</span>
                    )}
                  </div>
                  <div className="space-y-1.5 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-semibold text-[var(--color-text-strong)]">
                        {img.original_filename}
                      </p>
                      <StatusBadge tone={qMeta.tone}>
                        {img.qualityAssessment?.quality_grade || 'pending'}
                      </StatusBadge>
                    </div>
                    <p className="text-[11px] capitalize tabular-nums text-[var(--color-muted)]">
                      Eye: {img.eye_side} · {img.width_px}×{img.height_px}
                    </p>
                    {latestPred ? (
                      <div className="rounded-md border border-[var(--color-border-subtle)] bg-white p-2.5 text-[11px]">
                        <p className="font-medium text-[var(--color-text-strong)]">
                          DR {latestPred.dr_grade} ({latestPred.dr_label}) ·{' '}
                          {formatPercent(latestPred.dr_confidence)}
                        </p>
                        <p className="mt-0.5 tabular-nums text-[var(--color-muted)]">
                          Glaucoma: {latestPred.glaucoma_detected ? 'Positive' : 'Negative'} (
                          {formatPercent(latestPred.glaucoma_probability)})
                        </p>
                        {latestPred.screening_session_id && (
                          <Link
                            to={`/screenings/${latestPred.screening_session_id}`}
                            className="mt-1.5 inline-block font-medium text-[var(--color-secondary)] hover:underline"
                          >
                            View Screening Session
                          </Link>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[var(--color-muted)]">No prediction recorded yet</p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Patient Reports */}
      <section className="ui-surface space-y-3 p-5">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">Patient Screening Reports</h2>
        </div>

        {reports.length === 0 ? (
          <p className="text-xs text-[var(--color-muted)]">
            No screening reports generated for this patient yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--color-border-subtle)]">
            {reports.map((rep) => (
              <div key={rep.id} className="flex items-center justify-between py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-[var(--color-text-strong)]">{rep.report_number}</p>
                  <p className="mt-0.5 text-[11px] tabular-nums text-[var(--color-muted)]">
                    Generated {formatDateTime(rep.generated_at)} · Format: {rep.report_format}
                  </p>
                </div>
                <Link
                  to={`/reports/${rep.id}`}
                  className="font-medium text-[var(--color-secondary)] hover:underline"
                >
                  Open Report
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      <PatientFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSubmit={handleUpdatePatient}
        initialPatient={patient}
      />
    </div>
  );
}
