import { ShieldCheck } from 'lucide-react';
import { CLINICAL_DISCLAIMERS, REFERRAL_LEVEL_META } from '../../constants/clinical.js';
import { ClinicalDisclaimer } from '../common/ClinicalDisclaimer.jsx';
import { StatusBadge } from '../common/StatusBadge.jsx';
import { UnavailableBanner } from '../common/StateFeedback.jsx';

export function ReferralSupportCard({ referral }) {
  if (!referral) {
    return (
      <UnavailableBanner
        title="Referral Support Unavailable"
        message="No referral-support recommendation was generated for this prediction."
      />
    );
  }

  const meta = REFERRAL_LEVEL_META[referral.recommendation_level] || {
    label: referral.recommendation_level,
    tone: 'neutral',
  };
  const reasons = Array.isArray(referral.reasons) ? referral.reasons : [];
  const rules = Array.isArray(referral.triggered_rules) ? referral.triggered_rules : [];

  return (
    <section className="ui-surface space-y-3.5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[var(--color-text-strong)]">Clinical Referral Support</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
          <StatusBadge tone="neutral">Urgency: {referral.urgency}</StatusBadge>
        </div>
      </div>

      {reasons.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-[var(--color-text)]">
          {reasons.map((reason, idx) => (
            <li key={idx}>{reason}</li>
          ))}
        </ul>
      )}

      {rules.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--color-border-subtle)] pt-3">
          <span className="text-[11px] font-medium text-[var(--color-muted)]">Triggered rules:</span>
          {rules.map((rule) => (
            <span
              key={rule}
              className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--color-text)]"
            >
              {rule}
            </span>
          ))}
        </div>
      )}

      <ClinicalDisclaimer title="Screening Support Notice">
        {referral.disclaimer || CLINICAL_DISCLAIMERS.REFERRAL}
      </ClinicalDisclaimer>
    </section>
  );
}
