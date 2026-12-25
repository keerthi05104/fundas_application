import { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, Save } from 'lucide-react';
import { DR_GRADES, SCREENING_STATUS_META } from '../../constants/clinical.js';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { screeningService } from '../../services/screening/screeningService.js';
import { extractErrorMessage, formatDateTime } from '../../utils/formatters.js';
import { GradCamViewer } from '../../components/screening/GradCamViewer.jsx';
import { PredictionResultPanel } from '../../components/screening/PredictionResultPanel.jsx';
import { ReferralSupportCard } from '../../components/screening/ReferralSupportCard.jsx';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { EmptyState, ErrorAlert, LoadingSkeleton } from '../../components/common/StateFeedback.jsx';

export function DoctorReviewPage() {
  const { notify } = useNotifications();
  const [queueFilter, setQueueFilter] = useState('predicted');
  const [screenings, setScreenings] = useState([]);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [queueError, setQueueError] = useState('');

  const [selectedId, setSelectedId] = useState('');
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [selectedPreds, setSelectedPreds] = useState([]);
  const [selectedImage, setSelectedImage] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [reviewForm, setReviewForm] = useState({
    reviewStatus: 'completed',
    clinicianDrGrade: '',
    clinicianGlaucomaAssessment: 'not_assessed',
    overrideReason: '',
    clinicalFindings: '',
    clinicalNotes: '',
    followUpPlan: '',
    referralConfirmed: false,
  });
  const [savingReview, setSavingReview] = useState(false);
  const [savedReviewResult, setSavedReviewResult] = useState(null);

  const loadQueue = useCallback(async () => {
    setLoadingQueue(true);
    setQueueError('');
    try {
      const res = await screeningService.listScreenings({
        page: 1,
        limit: 50,
        status: queueFilter,
      });
      setScreenings(res.items);
      if (res.items.length > 0 && !res.items.some((i) => i.id === selectedId)) {
        setSelectedId(res.items[0].id);
      } else if (res.items.length === 0) {
        setSelectedId('');
        setSelectedDetail(null);
      }
    } catch (err) {
      setQueueError(extractErrorMessage(err, 'Failed to load review queue'));
    } finally {
      setLoadingQueue(false);
    }
  }, [queueFilter, selectedId]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    async function fetchDetail() {
      setLoadingDetail(true);
      setSavedReviewResult(null);
      try {
        const [scr, preds] = await Promise.all([
          screeningService.getScreeningDetail(selectedId),
          screeningService.getScreeningPredictions(selectedId),
        ]);
        if (!active) return;
        setSelectedDetail(scr);
        setSelectedPreds(preds);

        const existingRev = scr.doctorReviews?.[0] || null;
        if (existingRev) {
          setReviewForm({
            reviewStatus: existingRev.review_status || 'completed',
            clinicianDrGrade:
              existingRev.clinician_dr_grade !== null && existingRev.clinician_dr_grade !== undefined
                ? String(existingRev.clinician_dr_grade)
                : '',
            clinicianGlaucomaAssessment: existingRev.clinician_glaucoma_assessment || 'not_assessed',
            overrideReason: existingRev.override_reason || '',
            clinicalFindings: existingRev.clinical_findings || '',
            clinicalNotes: existingRev.clinical_notes || '',
            followUpPlan: existingRev.follow_up_plan || '',
            referralConfirmed: Boolean(existingRev.referral_confirmed),
          });
        } else {
          setReviewForm({
            reviewStatus: 'completed',
            clinicianDrGrade: '',
            clinicianGlaucomaAssessment: 'not_assessed',
            overrideReason: '',
            clinicalFindings: '',
            clinicalNotes: '',
            followUpPlan: '',
            referralConfirmed: false,
          });
        }

        const primaryImageId =
          preds?.[0]?.image_id || scr.left_eye_image_id || scr.right_eye_image_id;
        if (primaryImageId) {
          const img = await screeningService.getImage(primaryImageId).catch(() => null);
          if (active) setSelectedImage(img);
        } else {
          setSelectedImage(null);
        }
      } catch (err) {
        if (active) notify({ title: 'Error loading case', message: extractErrorMessage(err), tone: 'error' });
      } finally {
        if (active) setLoadingDetail(false);
      }
    }
    fetchDetail();
    return () => {
      active = false;
    };
  }, [selectedId, notify]);

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!selectedDetail) return;
    setSavingReview(true);
    try {
      const existingRev = selectedDetail.doctorReviews?.[0] || null;
      const payload = {
        reviewStatus: reviewForm.reviewStatus,
        clinicianDrGrade:
          reviewForm.clinicianDrGrade === '' ? null : Number(reviewForm.clinicianDrGrade),
        clinicianGlaucomaAssessment: reviewForm.clinicianGlaucomaAssessment,
        overrideReason: reviewForm.overrideReason.trim() || null,
        clinicalFindings: reviewForm.clinicalFindings.trim() || null,
        clinicalNotes: reviewForm.clinicalNotes.trim() || null,
        followUpPlan: reviewForm.followUpPlan.trim() || null,
        referralConfirmed: reviewForm.referralConfirmed,
      };

      const saved = existingRev
        ? await screeningService.updateReview(existingRev.id, payload)
        : await screeningService.createReview({
            screeningSessionId: selectedDetail.id,
            predictionId: selectedPreds?.[0]?.id || null,
            ...payload,
          });

      setSavedReviewResult(saved);
      notify({
        title: 'Clinician review saved',
        message: 'Clinical assessment recorded separately from AI prediction.',
        tone: 'success',
      });
      loadQueue();
    } catch (err) {
      notify({ title: 'Failed to save review', message: extractErrorMessage(err), tone: 'error' });
    } finally {
      setSavingReview(false);
    }
  };

  const primaryPred = selectedPreds?.[0] || null;
  const primaryReferral = Array.isArray(primaryPred?.referral_recommendations)
    ? primaryPred.referral_recommendations[0]
    : primaryPred?.referralRecommendation;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Doctor Clinical Review Queue"
        subtitle="Evaluate AI predictions, inspect Grad-CAM overlays, and record separate clinician findings."
        actions={
          <select
            aria-label="Filter review queue"
            value={queueFilter}
            onChange={(e) => setQueueFilter(e.target.value)}
            className="ui-input h-9 w-auto text-xs font-medium"
          >
            <option value="predicted">Awaiting Review (AI Predicted)</option>
            <option value="under_review">In Progress (Under Review)</option>
            <option value="reviewed">Completed Reviews</option>
          </select>
        }
      />

      {queueError && <ErrorAlert title="Queue Error" message={queueError} onRetry={loadQueue} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Queue List */}
        <section className="ui-surface self-start overflow-hidden lg:col-span-4">
          <div className="border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] px-4 py-3 text-xs font-semibold text-[var(--color-text-strong)]">
            Screenings ({screenings.length})
          </div>
          {loadingQueue ? (
            <div className="p-4">
              <LoadingSkeleton rows={4} />
            </div>
          ) : screenings.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={ClipboardCheck}
                title="Queue empty"
                description="No screenings in this review status."
              />
            </div>
          ) : (
            <div className="max-h-[600px] divide-y divide-[var(--color-border-subtle)] overflow-y-auto">
              {screenings.map((scr) => {
                const statusMeta = SCREENING_STATUS_META[scr.status] || {
                  label: scr.status,
                  tone: 'neutral',
                };
                const isSelected = scr.id === selectedId;
                return (
                  <button
                    key={scr.id}
                    type="button"
                    onClick={() => setSelectedId(scr.id)}
                    className={`w-full px-4 py-3 text-left transition-colors ${
                      isSelected
                        ? 'border-l-2 border-[var(--color-secondary)] bg-[var(--color-secondary)]/10'
                        : 'border-l-2 border-transparent hover:bg-[var(--color-surface-subtle)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-[var(--color-text-strong)]">
                        {scr.patients?.full_name || 'Patient'}
                      </p>
                      <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
                    </div>
                    <p className="mt-1 tabular-nums text-[11px] text-[var(--color-muted)]">
                      {scr.patients?.external_patient_code} · {formatDateTime(scr.screening_date)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Review Workspace */}
        <div className="space-y-5 lg:col-span-8">
          {!selectedId ? (
            <EmptyState
              icon={ClipboardCheck}
              title="Select a screening from the queue"
              description="Choose a screening case on the left to review AI findings and submit your clinical assessment."
            />
          ) : loadingDetail ? (
            <LoadingSkeleton rows={6} />
          ) : (
            <>
              {primaryPred && (
                <>
                  <PredictionResultPanel
                    prediction={primaryPred}
                    qualityAssessment={selectedImage?.qualityAssessment}
                  />
                  <ReferralSupportCard referral={primaryReferral} />
                  <GradCamViewer
                    originalImageUrl={selectedImage?.signedUrl}
                    explanations={primaryPred.prediction_explanations || primaryPred.explanations}
                  />
                </>
              )}

              {/* Separate Clinician Review Form */}
              <form
                onSubmit={handleSubmitReview}
                className="ui-surface space-y-4 p-5"
              >
                <div className="border-b border-[var(--color-border-subtle)] pb-3">
                  <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">
                    Clinician / Doctor Assessment (Stored Separately from AI Output)
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                    Recording your clinical review preserves the original model prediction for audit comparison.
                  </p>
                </div>

                {savedReviewResult?.aiVsClinicalComparison && (
                  <div className="rounded-lg border border-[var(--color-positive)]/35 bg-[var(--color-positive)]/10 p-3 text-xs text-[var(--color-text-strong)]">
                    <p className="font-semibold text-[var(--color-positive)]">
                      AI vs. Clinical Review Comparison Recorded
                    </p>
                    <p className="mt-1 text-[var(--color-text)]">
                      DR Agreement:{' '}
                      <strong>
                        {savedReviewResult.aiVsClinicalComparison.agreesWithAiDr === null
                          ? 'N/A'
                          : savedReviewResult.aiVsClinicalComparison.agreesWithAiDr
                            ? 'Agrees'
                            : 'Differs'}
                      </strong>{' '}
                      · Glaucoma Agreement:{' '}
                      <strong>
                        {savedReviewResult.aiVsClinicalComparison.agreesWithAiGlaucoma === null
                          ? 'N/A'
                          : savedReviewResult.aiVsClinicalComparison.agreesWithAiGlaucoma
                            ? 'Agrees'
                            : 'Differs'}
                      </strong>
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label htmlFor="rev-status" className="ui-label">
                      Review Status
                    </label>
                    <select
                      id="rev-status"
                      value={reviewForm.reviewStatus}
                      onChange={(e) =>
                        setReviewForm((p) => ({ ...p, reviewStatus: e.target.value }))
                      }
                      className="ui-input text-xs"
                    >
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                      <option value="needs_retest">Needs Retest</option>
                      <option value="escalated">Escalated</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="rev-dr-grade" className="ui-label">
                      Clinician DR Grade
                    </label>
                    <select
                      id="rev-dr-grade"
                      value={reviewForm.clinicianDrGrade}
                      onChange={(e) =>
                        setReviewForm((p) => ({ ...p, clinicianDrGrade: e.target.value }))
                      }
                      className="ui-input text-xs"
                    >
                      <option value="">Not recorded</option>
                      {DR_GRADES.map((g) => (
                        <option key={g.grade} value={g.grade}>
                          {g.shortLabel} — {g.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="rev-glaucoma" className="ui-label">
                      Clinician Glaucoma Assessment
                    </label>
                    <select
                      id="rev-glaucoma"
                      value={reviewForm.clinicianGlaucomaAssessment}
                      onChange={(e) =>
                        setReviewForm((p) => ({
                          ...p,
                          clinicianGlaucomaAssessment: e.target.value,
                        }))
                      }
                      className="ui-input text-xs"
                    >
                      <option value="not_assessed">Not Assessed</option>
                      <option value="negative">Negative</option>
                      <option value="suspect">Suspect</option>
                      <option value="positive">Positive</option>
                      <option value="indeterminate">Indeterminate</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="rev-findings" className="ui-label">
                      Clinical Findings
                    </label>
                    <textarea
                      id="rev-findings"
                      rows={3}
                      value={reviewForm.clinicalFindings}
                      onChange={(e) =>
                        setReviewForm((p) => ({ ...p, clinicalFindings: e.target.value }))
                      }
                      placeholder="Document observed clinical signs..."
                      className="w-full rounded-[9px] border border-[var(--color-border)] bg-white px-3 py-2 text-xs text-[var(--color-text-strong)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-secondary)]/25"
                    />
                  </div>
                  <div>
                    <label htmlFor="rev-notes" className="ui-label">
                      Clinical Notes &amp; Override Reason
                    </label>
                    <textarea
                      id="rev-notes"
                      rows={3}
                      value={reviewForm.clinicalNotes}
                      onChange={(e) =>
                        setReviewForm((p) => ({ ...p, clinicalNotes: e.target.value }))
                      }
                      placeholder="Additional clinical comments..."
                      className="w-full rounded-[9px] border border-[var(--color-border)] bg-white px-3 py-2 text-xs text-[var(--color-text-strong)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-secondary)]/25"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="rev-followup" className="ui-label">
                      Follow-Up Plan
                    </label>
                    <input
                      id="rev-followup"
                      type="text"
                      value={reviewForm.followUpPlan}
                      onChange={(e) =>
                        setReviewForm((p) => ({ ...p, followUpPlan: e.target.value }))
                      }
                      placeholder="e.g. Repeat screening in 6 months / Refer to retina clinic"
                      className="ui-input text-xs"
                    />
                  </div>

                  <div className="flex items-end pb-2">
                    <label
                      htmlFor="rev-referral"
                      className="inline-flex items-center gap-2 text-xs font-medium text-[var(--color-text)]"
                    >
                      <input
                        id="rev-referral"
                        type="checkbox"
                        checked={reviewForm.referralConfirmed}
                        onChange={(e) =>
                          setReviewForm((p) => ({ ...p, referralConfirmed: e.target.checked }))
                        }
                        className="rounded border-[var(--color-border)] accent-[var(--color-secondary)]"
                      />
                      Confirm clinical referral
                    </label>
                  </div>
                </div>

                <div className="flex justify-end border-t border-[var(--color-border-subtle)] pt-4">
                  <button
                    type="submit"
                    disabled={savingReview}
                    className="ui-btn-primary px-4"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    {savingReview ? 'Saving Review...' : 'Save Clinician Review'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
