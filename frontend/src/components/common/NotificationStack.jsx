import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext.jsx';

const STYLE_BY_TONE = {
  success: {
    box: 'border-[var(--color-positive)]/35 bg-white text-[var(--color-text)]',
    icon: <CheckCircle2 className="h-4 w-4 text-[var(--color-positive)]" />,
  },
  error: {
    box: 'border-rose-200 bg-white text-[var(--color-text)]',
    icon: <AlertCircle className="h-4 w-4 text-rose-700" />,
  },
  warning: {
    box: 'border-amber-200 bg-white text-[var(--color-text)]',
    icon: <AlertCircle className="h-4 w-4 text-amber-700" />,
  },
  info: {
    box: 'border-[var(--color-secondary)]/25 bg-white text-[var(--color-text)]',
    icon: <Info className="h-4 w-4 text-[var(--color-secondary)]" />,
  },
};

export function NotificationStack() {
  const { notifications, dismiss } = useNotifications();
  if (notifications.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
    >
      {notifications.map((item) => {
        const style = STYLE_BY_TONE[item.tone] || STYLE_BY_TONE.info;
        return (
          <div
            key={item.id}
            className={`flex items-start gap-2.5 rounded-lg border p-3.5 shadow-sm ${style.box}`}
          >
            <div className="mt-0.5 shrink-0">{style.icon}</div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[var(--color-text-strong)]">{item.title}</p>
              {item.message && (
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">{item.message}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-[var(--color-muted)] hover:bg-[var(--color-bg)] hover:text-[var(--color-text-strong)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
