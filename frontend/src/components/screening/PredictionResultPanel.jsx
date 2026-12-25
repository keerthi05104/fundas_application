import { AlertTriangle, CheckCircle2, Cpu, Eye, HelpCircle } from 'lucide-react';
import {
  CLINICAL_DISCLAIMERS,
  DR_GRADES,
  IMAGE_QUALITY_META,
} from '../../constants/clinical.js';
import { formatDateTime, formatPercent, formatScore } from '../../utils/formatters.js';
import { ClinicalDisclaimer } from '../common/ClinicalDisclaimer.jsx';
import { StatusBadge } from '../common/StatusBadge.jsx';

export function PredictionResultPanel({ prediction, qualityAssessment = null }) {
  if (!prediction) return null;

  const drProbs = (prediction.probabilities || prediction.prediction_probabilities || []).filter(
    (p) => p.disease_task === 'diabetic_retinopathy'
  );
  const uncertainties = prediction.uncertainties || prediction.prediction_uncertainties || [];
  const drUncertainty = uncertainties.find((u) => u.disease_task === 'diabetic_retinopathy');
  const glUncertainty = uncertainties.find((u) => u.disease_task === 'glaucoma');

  const drMeta =
    DR_GRADES.find((g) => g.grade === prediction.dr_grade) || {
      grade: prediction.dr_grade,
      label: prediction.dr_label || 'Unknown',
      tone: 'neutral',
    };

  const qualityMeta =
    IMAGE_QUALITY_META[qualityAssessment?.quality_grade] || IMAGE_QUALITY_META.pending;

  const modelVersionTag =
    prediction.model_versions?.version_tag || prediction.modelVersionTag || 'Registered Model';
  const backboneName =
    prediction.model_versions?.backbone_name || prediction.backboneName || '';

  const glaucomaThreshold = Number(prediction.glaucoma_threshold ?? 0.5);
  const glaucomaThresholdPct = Math.max(0, Math.min(100, glaucomaThreshold * 100));
  const glaucomaProbPct = Math.max(
    0,
    Math.min(100, Number(prediction.glaucoma_probability || 0) * 100)
  );

  return (
    <div className="space-y-4">
      <ClinicalDisclaimer title="Model-Generated Output">
        {CLINICAL_DISCLAIMERS.AI_DECISION_SUPPORT}
      </ClinicalDisclaimer>

      {prediction.uncertain_prediction && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-amber-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <div className="text-xs">
            <p className="font-semibold">Uncertain Prediction Flagged</p>
            <p className="mt-0.5 leading-relaxed">
              {prediction.uncertainty_reason ||
                'Confidence or predictive entropy crossed configured uncertainty threshold. Qualified clinician review is required.'}
            </p>
          </div>
        </div>
      )}

      {prediction.coexisting_risk_flag && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-rose-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
          <p className="text-xs font-medium leading-relaxed">
            Coexisting Disease Flags: Both referable Diabetic Retinopathy and positive Glaucoma
            screening signals were detected independently on this image.
          </p>
        </div>
      )}

      {/* Summary Metadata Bar */}
      <section
        aria-label="Prediction metadata"
        className="ui-surface grid grid-cols-2 gap-3 p-4 text-xs sm:grid-cols-4"
      >
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Eye Examined
          </p>
          <p className="mt-1 flex items-center gap-1.5 font-semibold capitalize text-[var(--color-text-strong)]">
            <Eye className="h-3.5 w-3.5 text-[var(--color-secondary)]" aria-hidden="true" />
            {prediction.eye_side || 'unknown'}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Model Version
          </p>
          <p className="mt-1 flex items-center gap-1.5 truncate font-semibold text-[var(--color-text-strong)]">
            <Cpu className="h-3.5 w-3.5 shrink-0 text-[var(--color-muted)]" aria-hidden="true" />
            <span className="truncate">{modelVersionTag}</span>
          </p>
          {backboneName && <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">{backboneName}</p>}
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Image Quality
          </p>
          <div className="mt-1">
            <StatusBadge tone={qualityMeta.tone}>{qualityMeta.label}</StatusBadge>
          </div>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Predicted At
          </p>
          <p className="mt-1 font-medium tabular-nums text-[var(--color-text-strong)]">
            {formatDateTime(prediction.predicted_at || prediction.created_at)}
          </p>
        </div>
      </section>

      {/* Independent Multi-Task Disease Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Diabetic Retinopathy Card */}
        <section className="ui-surface flex flex-col justify-between p-5">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                  Diabetic Retinopathy (5-Class Task)
                </p>
                {prediction.dr_supported ? (
                  <h3 className="mt-1 text-lg font-semibold leading-snug text-[var(--color-text-strong)]">
                    Grade {prediction.dr_grade ?? '—'} — {prediction.dr_label || drMeta.label}
                  </h3>
                ) : (
                  <h3 className="mt-1 text-sm font-medium text-[var(--color-muted)]">
                    Not supported by this model version
                  </h3>
                )}
              </div>
              {prediction.dr_supported && (
                <StatusBadge tone={drMeta.tone}>
                  Confidence: {formatPercent(prediction.dr_confidence)}
                </StatusBadge>
              )}
            </div>

            {prediction.dr_supported && drProbs.length > 0 && (
              <div className="mt-4 space-y-2.5 border-t border-[var(--color-border-subtle)] pt-4">
                <p className="text-xs font-medium text-[var(--color-text)]">Class Probability Distribution</p>
                {drProbs.map((item) => {
                  const pct = Math.max(0, Math.min(100, Number(item.probability) * 100));
                  const isPred = item.is_predicted_class || item.class_index === prediction.dr_grade;
                  return (
                    <div key={item.class_index} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className={isPred ? 'font-semibold text-[var(--color-text-strong)]' : 'text-[var(--color-muted)]'}>
                          {item.class_label}
                        </span>
                        <span
                          className={`tabular-nums ${
                            isPred ? 'font-semibold text-[var(--color-text-strong)]' : 'font-medium text-[var(--color-text)]'
                          }`}
                        >
                          {pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--color-border-subtle)]">
                        <div
                          className={`h-full rounded-full ${
                            isPred ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-border)]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {drUncertainty && (
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3 text-[11px]">
              <div>
                <p className="text-[var(--color-muted)]">Norm. Entropy</p>
                <p className="mt-0.5 font-semibold tabular-nums text-[var(--color-text-strong)]">
                  {formatScore(drUncertainty.normalized_entropy)}
                </p>
              </div>
              <div>
                <p className="text-[var(--color-muted)]">Top-2 Margin</p>
                <p className="mt-0.5 font-semibold tabular-nums text-[var(--color-text-strong)]">
                  {formatScore(drUncertainty.margin_top2)}
                </p>
              </div>
              <div>
                <p className="text-[var(--color-muted)]">Calibrated</p>
                <p className="mt-0.5 font-semibold text-[var(--color-text-strong)]">
                  {drUncertainty.is_calibrated ? 'Yes' : 'No (Raw Softmax)'}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Glaucoma Card */}
        <section className="ui-surface flex flex-col justify-between p-5">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                  Glaucoma Screening (Independent Task)
                </p>
                {prediction.glaucoma_supported ? (
                  <h3 className="mt-1 text-lg font-semibold leading-snug text-[var(--color-text-strong)]">
                    {prediction.glaucoma_detected ? 'Screen Positive / Suspect' : 'Screen Negative'}
                  </h3>
                ) : (
                  <h3 className="mt-1 text-sm font-medium text-[var(--color-muted)]">
                    Not supported by this model version
                  </h3>
                )}
              </div>
              {prediction.glaucoma_supported && (
                <StatusBadge tone={prediction.glaucoma_detected ? 'warning' : 'info'}>
                  {prediction.glaucoma_detected ? (
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  )}
                  Prob: {formatPercent(prediction.glaucoma_probability)}
                </StatusBadge>
              )}
            </div>

            {prediction.glaucoma_supported && (
              <div className="mt-4 space-y-3 border-t border-[var(--color-border-subtle)] pt-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap justify-between gap-1 text-xs text-[var(--color-muted)]">
                    <span>Glaucoma Sigmoid Probability</span>
                    <span className="font-semibold tabular-nums text-[var(--color-text-strong)]">
                      {formatPercent(prediction.glaucoma_probability)} (Threshold:{' '}
                      {formatPercent(glaucomaThreshold, 0)})
                    </span>
                  </div>
                  <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--color-border-subtle)]">
                    <div
                      className={`h-full rounded-full ${
                        prediction.glaucoma_detected ? 'bg-[var(--color-warning)]' : 'bg-[var(--color-secondary)]'
                      }`}
                      style={{ width: `${glaucomaProbPct}%` }}
                    />
                    <span
                      title={`Configured threshold: ${formatPercent(glaucomaThreshold, 0)}`}
                      aria-hidden="true"
                      className="absolute inset-y-0 w-0.5 bg-[var(--color-text-strong)]/70"
                      style={{ left: `${glaucomaThresholdPct}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-[var(--color-muted)]">
                    Evaluated independently from diabetic retinopathy. A negative glaucoma screen
                    does not indicate an overall normal eye exam.
                  </p>
                </div>

                {glUncertainty && (
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3 text-[11px]">
                    <div>
                      <p className="text-[var(--color-muted)]">Binary Entropy</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-[var(--color-text-strong)]">
                        {formatScore(glUncertainty.normalized_entropy)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[var(--color-muted)]">Threshold Margin</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-[var(--color-text-strong)]">
                        {formatScore(glUncertainty.margin_from_threshold ?? glUncertainty.margin_top2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[var(--color-muted)]">Calibrated</p>
                      <p className="mt-0.5 font-semibold text-[var(--color-text-strong)]">
                        {glUncertainty.is_calibrated ? 'Yes' : 'No (Raw Sigmoid)'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3 text-[11px] leading-relaxed text-[var(--color-muted)]">
            <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-muted)]" aria-hidden="true" />
            <span>{CLINICAL_DISCLAIMERS.GLAUCOMA}</span>
          </div>
        </section>
      </div>
    </div>
  );
}
