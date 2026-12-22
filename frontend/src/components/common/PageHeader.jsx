export function PageHeader({ title, subtitle = '', eyebrow = null, backLink = null, actions = null }) {
  return (
    <header className="flex flex-col gap-3 border-b border-border-subtle pb-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1">
        {backLink && <div className="mb-1">{backLink}</div>}
        {eyebrow && (
          <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
            {eyebrow}
          </p>
        )}
        <h1 className="text-page-title">{title}</h1>
        {subtitle && (
          <p className="max-w-3xl text-sm leading-relaxed text-muted">{subtitle}</p>
        )}
      </div>

      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
}
