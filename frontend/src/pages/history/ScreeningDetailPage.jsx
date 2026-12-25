import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Bot, ClipboardCheck, FileText, Image as ImageIcon, Loader2 } from 'lucide-react';
import { IMAGE_QUALITY_META, SCREENING_STATUS_META } from '../../constants/clinical.js';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { reportsService } from '../../services/reports/reportsService.js';
import { screeningService } from '../../services/screening/screeningService.js';
import { extractErrorMessage, formatDateTime } from '../../utils/formatters.js';
import { AiInsightsPanel } from '../../components/ai-insights/AiInsightsPanel.jsx';
import { GradCamViewer } from '../../components/screening/GradCamViewer.jsx';
import { PredictionResultPanel } from '../../components/screening/PredictionResultPanel.jsx';
import { ReferralSupportCard } from '../../components/screening/ReferralSupportCard.jsx';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { EmptyState, ErrorAlert, LoadingSkeleton } from '../../components/common/StateFeedback.jsx';

export function ScreeningDetailPage() {
  const { screeningId } = useParams();
  const navigate = useNavigate();
  const { notify } = useNotifications();

  const [detail, setDetail] = useState(null);
  const [predictions, setPredictions] = useState([]);
  const [imagesById, setImagesById] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [generatingReport, setGeneratingReport] = useState(false);

  const loadDetail = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const [scr, preds] = await Promise.all([
          screeningService.getScreeningDetail(screeningId, signal),
          screeningService.getScreeningPredictions(screeningId, signal),
        ]);
        setDetail(scr);
        setPredictions(preds);

        const embeddedById = new Map(
          (scr.images || []).filter((img) => img?.id && img.signedUrl).map((img) => [img.id, img])
        );
        const ids = Array.from(
          new Set(
            [
              scr.left_eye_image_id,
              scr.right_eye_image_id,
              ...(preds || []).map((p) => p.image_id),
            ].filter(Boolean)
          )
        );

        const imgEntries = await Promise.all(
          ids.map(async (id) => {
            if (embeddedById.has(id)) {
              return [id, embeddedById.get(id)];
            }
            try {
              const img = await screeningService.getImage(id, signal);
              return [id, img];
            } catch {
              return [id, null];
            }
          })
        );
        setImagesById(Object.fromEntries(imgEntries));
      } catch (err) {
        if (err.code !== 'REQUEST_CANCELLED') {
          setError(extractErrorMessage(err, 'Failed to load screening details'));
        }
      } finally {
        setLoading(false);
      }
    },
    [screeningId]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadDetail(controller.signal);
    return () => controller.abort();
  }, [loadDetail]);

  const handleGenerateReport = async () => {
    setGeneratingReport(true);
    try {
      const report = await reportsService.generateReport({
        screeningSessionId: screeningId,
        format: 'json_and_pdf',
      });
      notify({ title: 'Report generated', message: report.report_number, tone: 'success' });
      navigate(`/reports/${report.id}`);
    } catch (err) {
      notify({ title: 'Report failed', message: extractErrorMessage(err), tone: 'error' });
    } finally {
      setGeneratingReport(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={8} />;
  if (error) return <ErrorAlert title="Screening Error" message={error} onRetry={() => loadDetail()} />;
  if (!detail) return null;

  const statusMeta = SCREENING_STATUS_META[detail.status] || {
    label: detail.status,
    tone: 'neutral',
  };
  const linkedImages = Object.values(imagesById).filter(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Screening Record · ${(detail.screening_type || 'screening').replace(/_/g, ' ')}`}
        title={detail.patients?.full_name || 'Patient Screening Record'}
        subtitle={`Session ID: ${detail.id} · ${formatDateTime(detail.screening_date)}`}
        backLink={
          <Link
            to="/history"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-secondary)] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Screening History
          </Link>
        }
        actions={
          <>
            <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
            <Link
              to={`/assistant?screeningId=${detail.id}`}
              className="ui-btn-secondary border-[var(--color-secondary)]/30 text-[var(--color-secondary)]"
            >
              <Bot className="h-3.5 w-3.5" aria-hidden="true" />
              Ask AI Assistant
            </Link>
            <button
              type="button"
              onClick={handleGenerateReport}
              disabled={generatingReport}
              className="ui-btn-accent"
            >
              {generatingReport ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Generate Report
            </button>
          </>
        }
      />

      {/* Patient & Screening Metadata Overview */}
      <section
        aria-label="Patient and screening metadata"
        className="ui-surface grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">Patient</p>
          <p className="mt-1 text-xs font-semibold text-[var(--color-text-strong)]">
            <Link to={`/patients/${detail.patient_id}`} className="hover:text-[var(--color-secondary)] hover:underline">
              {detail.patients?.full_name || 'Patient'}
            </Link>
          </p>
          {detail.patients?.external_patient_code && (
            <p className="font-mono text-[11px] text-[var(--color-muted)]">
              {detail.patients.external_patient_code}
            </p>
          )}
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Screening Type
          </p>
          <p className="mt-1 text-xs font-medium capitalize text-[var(--color-text-strong)]">
            {(detail.screening_type || 'routine').replace(/_/g, ' ')}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Screening Date
          </p>
          <p className="mt-1 text-xs font-medium tabular-nums text-[var(--color-text-strong)]">
            {formatDateTime(detail.screening_date)}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Linked Images / Predictions
          </p>
          <p className="mt-1 text-xs font-medium tabular-nums text-[var(--color-text-strong)]">
            {linkedImages.length} image{linkedImages.length === 1 ? '' : 's'} · {predictions.length}{' '}
            prediction{predictions.length === 1 ? '' : 's'}
          </p>
        </div>
        {detail.notes && (
          <div className="border-t border-[var(--color-border-subtle)] pt-3 sm:col-span-2 lg:col-span-4">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
              Clinical Notes
            </p>
            <p className="mt-1 text-xs text-[var(--color-text)]">{detail.notes}</p>
          </div>
        )}
      </section>

      {/* Linked Fundus Images */}
      {linkedImages.length > 0 && (
        <section className="ui-surface space-y-3 p-5">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">
              Linked Fundus Images ({linkedImages.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {linkedImages.map((img) => {
              const qGrade = img.qualityAssessment?.quality_grade;
              const qMeta = IMAGE_QUALITY_META[qGrade] || IMAGE_QUALITY_META.pending;
              return (
                <article
                  key={img.id}
                  className="overflow-hidden rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] text-xs"
                >
                  <div className="flex h-40 items-center justify-center bg-[var(--color-sidebar)]">
                    {img.signedUrl ? (
                      <img
                        src={img.signedUrl}
                        alt={img.original_filename || 'Retinal fundus image'}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <span className="text-white/65">Preview unavailable</span>
                    )}
                  </div>
                  <div className="space-y-1 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-semibold text-[var(--color-text-strong)]">
                        {img.original_filename || img.id.slice(0, 8)}
                      </p>
                      <StatusBadge tone={qMeta.tone}>{qGrade || 'pending'}</StatusBadge>
                    </div>
                    <p className="text-[11px] capitalize tabular-nums text-[var(--color-muted)]">
                      Eye: {img.eye_side || 'unknown'}
                      {img.width_px && img.height_px ? ` · ${img.width_px}×${img.height_px} px` : ''}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Existing Reports & Reviews */}
      {(detail.reports?.length > 0 || detail.doctorReviews?.length > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {detail.doctorReviews?.length > 0 && (
            <section className="ui-surface space-y-2.5 p-4 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--color-text-strong)]">
                <ClipboardCheck className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
                Clinician Review(s) — Separate from AI Output
              </div>
              {detail.doctorReviews.map((rev) => (
                <div
                  key={rev.id}
                  className="space-y-1 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge tone={rev.review_status === 'completed' ? 'success' : 'warning'}>
                      {rev.review_status}
                    </StatusBadge>
                    <span className="tabular-nums text-[11px] text-[var(--color-muted)]">
                      {formatDateTime(rev.reviewed_at)}
                    </span>
                  </div>
                  <p className="text-[var(--color-text)]">
                    Clinician DR Grade: <strong>{rev.clinician_dr_grade ?? 'Not recorded'}</strong> · Glaucoma:{' '}
                    <strong className="capitalize">{rev.clinician_glaucoma_assessment || 'not_assessed'}</strong>
                  </p>
                  {rev.clinical_findings && (
                    <p className="text-[var(--color-muted)]">Findings: {rev.clinical_findings}</p>
                  )}
                  {rev.clinical_notes && (
                    <p className="text-[var(--color-muted)]">Notes: {rev.clinical_notes}</p>
                  )}
                </div>
              ))}
            </section>
          )}

          {detail.reports?.length > 0 && (
            <section className="ui-surface space-y-2.5 p-4 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--color-text-strong)]">
                <FileText className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                Generated Reports
              </div>
              {detail.reports.map((rep) => (
                <div
                  key={rep.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3"
                >
                  <div>
                    <p className="font-semibold text-[var(--color-text-strong)]">{rep.report_number}</p>
                    <p className="mt-0.5 tabular-nums text-[11px] text-[var(--color-muted)]">
                      {formatDateTime(rep.generated_at)}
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
            </section>
          )}
        </div>
      )}

      {/* Predictions List */}
      {predictions.length === 0 ? (
        <EmptyState
          title="No model predictions recorded for this session"
          description="Run prediction analysis from the New Screening workflow after uploading retinal images."
        />
      ) : (
        predictions.map((pred) => {
          const img = imagesById[pred.image_id];
          const referral = Array.isArray(pred.referral_recommendations)
            ? pred.referral_recommendations[0]
            : pred.referralRecommendation;

          return (
            <div key={pred.id} className="space-y-5 border-t border-[var(--color-border-subtle)] pt-5">
              <PredictionResultPanel
                prediction={pred}
                qualityAssessment={img?.qualityAssessment}
              />
              <ReferralSupportCard referral={referral} />
              <GradCamViewer
                originalImageUrl={img?.signedUrl}
                explanations={pred.prediction_explanations || pred.explanations}
              />
              <AiInsightsPanel predictionId={pred.id} />
            </div>
          );
        })
      )}
    </div>
  );
}
