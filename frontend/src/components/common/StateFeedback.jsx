import { AlertCircle, RefreshCw, ServerOff } from 'lucide-react';

export function LoadingSkeleton({ rows = 4 }) {
  return (
    <div className="space-y-2.5" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="h-11 w-full animate-pulse rounded-lg border border-[#E6EBEF] bg-[#E8ECF0]/70"
        />
      ))}
    </div>
  );
}

export function CardGridSkeleton({ count = 4 }) {
  return (
    <div
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
      aria-busy="true"
      aria-label="Loading summary metrics"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-28 animate-pulse rounded-[10px] border border-[#E6EBEF] bg-white p-5"
        />
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action = null }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[10px] border border-dashed border-[#D8DEE5] bg-white px-6 py-10 text-center">
      {Icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-[#E6EBEF] bg-[#F2F4F6] text-[#426B80]">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      )}
      <h3 className="text-sm font-semibold text-[#1D2939]">{title}</h3>
      {description && (
        <p className="mt-1 max-w-md text-xs leading-relaxed text-[#667085]">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorAlert({ title = 'Unable to load data', message, onRetry = null }) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-[10px] border border-rose-200 bg-rose-50 px-4 py-3 text-rose-800 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[13px] font-semibold">{title}</p>
          {message && <p className="mt-0.5 text-xs leading-relaxed text-rose-800">{message}</p>}
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 self-start rounded-lg border border-rose-300 bg-white px-3 text-xs font-medium text-rose-800 transition-colors hover:bg-rose-100/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#426B80] sm:self-center"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </button>
      )}
    </div>
  );
}

export function UnavailableBanner({ title, message }) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-[10px] border border-[#D8DEE5] bg-[#F7F9FA] px-4 py-3 text-[#344054]"
    >
      <ServerOff className="mt-0.5 h-4 w-4 shrink-0 text-[#667085]" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-[#1D2939]">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-[#667085]">{message}</p>
      </div>
    </div>
  );
}
