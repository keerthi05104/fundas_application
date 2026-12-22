const TONE_CLASSES = {
  success: 'bg-teal-50 text-teal-900 border-teal-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  critical: 'bg-rose-50 text-rose-800 border-rose-200',
  info: 'bg-blue-50 text-blue-800 border-blue-200',
  neutral: 'bg-bg text-text border-border',
};

export function StatusBadge({ children, tone = 'neutral', className = '' }) {
  const classes = TONE_CLASSES[tone] || TONE_CLASSES.neutral;
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium leading-4 ${classes} ${className}`}
    >
      {children}
    </span>
  );
}
