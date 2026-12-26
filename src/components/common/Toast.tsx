import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
}

export function ToastContainer({
  toasts,
  onDismiss
}: {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed right-5 bottom-5 z-50 flex w-full max-w-sm flex-col gap-2"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const colors =
          toast.kind === 'error'
            ? { bg: 'var(--danger-soft)', fg: 'var(--danger)', Icon: AlertCircle }
            : toast.kind === 'success'
              ? { bg: 'var(--success-soft)', fg: 'var(--success)', Icon: CheckCircle2 }
              : { bg: 'var(--accent-soft)', fg: 'var(--accent)', Icon: Info };

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 shadow-lg backdrop-blur-md"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: colors.fg
            }}
          >
            <colors.Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: colors.fg }} />
            <p className="flex-1 text-xs leading-relaxed" style={{ color: 'var(--text-primary)' }}>
              {toast.text}
            </p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 opacity-70 hover:opacity-100"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
