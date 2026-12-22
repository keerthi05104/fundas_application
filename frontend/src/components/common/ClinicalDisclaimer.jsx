import { AlertTriangle, Info } from 'lucide-react';

export function ClinicalDisclaimer({
  title = 'Clinical Decision Support Notice',
  children,
  tone = 'info',
}) {
  const isWarning = tone === 'warning';
  const Icon = isWarning ? AlertTriangle : Info;
  const containerClass = isWarning
    ? 'border-amber-200 bg-amber-50 text-amber-800'
    : 'border-border bg-surface-subtle text-text';
  const iconClass = isWarning ? 'text-amber-700' : 'text-secondary';

  return (
    <div
      role="note"
      className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${containerClass}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconClass}`} aria-hidden="true" />
      <div className="min-w-0">
        {title && <span className="font-semibold text-text-strong">{title}: </span>}
        <span>{children}</span>
      </div>
    </div>
  );
}
