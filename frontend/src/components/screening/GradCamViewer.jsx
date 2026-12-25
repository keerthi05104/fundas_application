import { useState } from 'react';
import { Columns, Eye, Flame, Layers } from 'lucide-react';
import { CLINICAL_DISCLAIMERS } from '../../constants/clinical.js';
import { ClinicalDisclaimer } from '../common/ClinicalDisclaimer.jsx';
import { UnavailableBanner } from '../common/StateFeedback.jsx';

export function GradCamViewer({ originalImageUrl, explanations = [] }) {
  const validExplanations = (explanations || []).filter((e) => Boolean(e.signedUrl));
  const [selectedTaskIdx, setSelectedTaskIdx] = useState(0);
  const [viewMode, setViewMode] = useState('side-by-side'); // side-by-side | original | heatmap | overlay
  const [overlayOpacity, setOverlayOpacity] = useState(60);

  if (validExplanations.length === 0 && !originalImageUrl) {
    return (
      <UnavailableBanner
        title="Explainability Visualization Unavailable"
        message="No original fundus preview or Grad-CAM heatmap was returned for this prediction."
      />
    );
  }

  const activeExplanation = validExplanations[selectedTaskIdx] || null;

  return (
    <section className="ui-surface space-y-4 p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[var(--color-text-strong)]">
            Model Explainability (Grad-CAM Visualization)
          </h3>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            Highlights spatial regions receiving model attention for the selected task — not confirmed pathology.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {validExplanations.length > 1 && (
            <select
              aria-label="Select explanation target task"
              value={selectedTaskIdx}
              onChange={(e) => setSelectedTaskIdx(Number(e.target.value))}
              className="ui-input h-8 w-auto text-xs font-medium"
            >
              {validExplanations.map((exp, idx) => (
                <option key={exp.id || idx} value={idx}>
                  {exp.target_task === 'diabetic_retinopathy' ? 'DR Grad-CAM' : 'Glaucoma Grad-CAM'} (
                  {exp.target_class_label})
                </option>
              ))}
            </select>
          )}

          <div
            role="group"
            aria-label="Grad-CAM view mode"
            className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-subtle)] p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => setViewMode('side-by-side')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                viewMode === 'side-by-side'
                  ? 'bg-white text-[var(--color-text-strong)] shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-text-strong)]'
              }`}
            >
              <Columns className="h-3.5 w-3.5" aria-hidden="true" />
              Compare
            </button>
            <button
              type="button"
              onClick={() => setViewMode('original')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                viewMode === 'original'
                  ? 'bg-white text-[var(--color-text-strong)] shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-text-strong)]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Original
            </button>
            <button
              type="button"
              onClick={() => setViewMode('heatmap')}
              disabled={!activeExplanation}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors disabled:opacity-40 ${
                viewMode === 'heatmap'
                  ? 'bg-white text-[var(--color-text-strong)] shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-text-strong)]'
              }`}
            >
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              Heatmap
            </button>
            <button
              type="button"
              onClick={() => setViewMode('overlay')}
              disabled={!activeExplanation || !originalImageUrl}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors disabled:opacity-40 ${
                viewMode === 'overlay'
                  ? 'bg-white text-[var(--color-text-strong)] shadow-xs'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-text-strong)]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Overlay
            </button>
          </div>
        </div>
      </div>

      {!activeExplanation && (
        <UnavailableBanner
          title="Grad-CAM Heatmap Unavailable"
          message="No Grad-CAM overlay was generated or returned for this prediction."
        />
      )}

      {viewMode === 'side-by-side' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <figure className="overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-sidebar)]">
            {originalImageUrl ? (
              <img
                src={originalImageUrl}
                alt="Original retinal fundus image"
                className="mx-auto max-h-72 w-full object-contain"
              />
            ) : (
              <div className="flex h-60 items-center justify-center text-xs text-white/65">
                Original image URL unavailable
              </div>
            )}
            <figcaption className="border-t border-white/10 bg-[var(--color-primary)] px-3 py-1.5 text-[11px] font-medium text-white/90">
              Original Retinal Fundus Image
            </figcaption>
          </figure>

          <figure className="overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-sidebar)]">
            {activeExplanation?.signedUrl ? (
              <img
                src={activeExplanation.signedUrl}
                alt={`Grad-CAM heatmap for ${activeExplanation.target_class_label}`}
                className="mx-auto max-h-72 w-full object-contain"
              />
            ) : (
              <div className="flex h-60 items-center justify-center text-xs text-white/65">
                Grad-CAM heatmap unavailable
              </div>
            )}
            <figcaption className="border-t border-white/10 bg-[var(--color-primary)] px-3 py-1.5 text-[11px] font-medium text-white/90">
              {activeExplanation
                ? `Grad-CAM Attention (${activeExplanation.target_task} — ${activeExplanation.target_class_label})`
                : 'Grad-CAM Attention Heatmap'}
            </figcaption>
          </figure>
        </div>
      )}

      {viewMode === 'original' && (
        <div className="overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-sidebar)]">
          {originalImageUrl ? (
            <img
              src={originalImageUrl}
              alt="Original retinal fundus"
              className="mx-auto max-h-80 w-full object-contain"
            />
          ) : (
            <div className="flex h-64 items-center justify-center text-xs text-white/65">
              Original image unavailable
            </div>
          )}
        </div>
      )}

      {viewMode === 'heatmap' && activeExplanation?.signedUrl && (
        <div className="overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-sidebar)]">
          <img
            src={activeExplanation.signedUrl}
            alt="Grad-CAM attention heatmap"
            className="mx-auto max-h-80 w-full object-contain"
          />
        </div>
      )}

      {viewMode === 'overlay' && originalImageUrl && activeExplanation?.signedUrl && (
        <div className="space-y-3">
          <div className="relative mx-auto flex max-h-80 items-center justify-center overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-sidebar)]">
            <img
              src={originalImageUrl}
              alt="Original fundus base layer"
              className="max-h-80 w-full object-contain"
            />
            <img
              src={activeExplanation.signedUrl}
              alt="Grad-CAM overlay layer"
              className="absolute inset-0 mx-auto max-h-80 w-full object-contain"
              style={{ opacity: overlayOpacity / 100 }}
            />
          </div>
          <div className="flex items-center gap-3 text-xs text-[var(--color-text)]">
            <label htmlFor="gradcam-opacity" className="font-medium tabular-nums">
              Heatmap Blend ({overlayOpacity}%)
            </label>
            <input
              id="gradcam-opacity"
              type="range"
              min={0}
              max={100}
              value={overlayOpacity}
              onChange={(e) => setOverlayOpacity(Number(e.target.value))}
              className="w-48 accent-[var(--color-secondary)]"
            />
          </div>
        </div>
      )}

      <ClinicalDisclaimer title="Explainability Limitation" tone="warning">
        {activeExplanation?.disclaimer || CLINICAL_DISCLAIMERS.GRADCAM}
      </ClinicalDisclaimer>
    </section>
  );
}
