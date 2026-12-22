import { ChevronLeft, ChevronRight } from 'lucide-react';

export function DataTablePagination({
  page = 1,
  totalPages = 1,
  total = 0,
  hasPrevPage = false,
  hasNextPage = false,
  onPageChange,
  itemLabel = 'records',
}) {
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-col gap-2 border-t border-border-subtle bg-surface px-4 py-3 text-xs text-muted sm:flex-row sm:items-center sm:justify-between"
    >
      <span className="tabular-nums">
        Page <strong className="font-medium text-text">{page}</strong> of{' '}
        <strong className="font-medium text-text">{totalPages}</strong> ({total} {itemLabel})
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!hasPrevPage}
          onClick={() => onPageChange?.(page - 1)}
          aria-label="Previous page"
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-text transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Prev
        </button>
        <button
          type="button"
          disabled={!hasNextPage}
          onClick={() => onPageChange?.(page + 1)}
          aria-label="Next page"
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-text transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-45"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
