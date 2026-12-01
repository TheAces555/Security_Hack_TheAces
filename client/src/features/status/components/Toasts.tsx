import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CircleCheck, Info, TriangleExclamationPoint, X } from 'lucide-react';

type ToastTone = 'success' | 'info' | 'error';

interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  detail?: string;
}

interface ToastApi {
  show: (title: string, opts?: { tone?: ToastTone; detail?: string }) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

const TONE = {
  success: { icon: CircleCheck, cls: 'text-sage-ink', bar: 'bg-sage', label: 'הצלחה' },
  info: { icon: Info, cls: 'text-sky-ink', bar: 'bg-sky', label: 'מידע' },
  error: { icon: TriangleExclamationPoint, cls: 'text-ember-ink', bar: 'bg-ember', label: 'שגיאה' },
} as const;

const TOAST_MS = 4500;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const show = useCallback<ToastApi['show']>((title, opts) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, title, tone: opts?.tone ?? 'success', detail: opts?.detail }]);
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* Live region is always mounted so screen readers announce new toasts. */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-3 bottom-3 z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:end-6 sm:bottom-6 sm:items-end"
      >
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const tone = TONE[toast.tone];
  const Icon = tone.icon;
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const id = setTimeout(() => onDismiss(toast.id), TOAST_MS);
    return () => clearTimeout(id);
  }, [paused, toast.id, onDismiss]);

  return (
    <div
      className="st-toast-in pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-2xl border border-line bg-white/95 py-3 ps-4 pe-3 shadow-lift backdrop-blur"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span aria-hidden className={`absolute inset-y-0 start-0 w-1 ${tone.bar}`} />
      <Icon aria-hidden className={`mt-0.5 size-5 shrink-0 ${tone.cls}`} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">
          <span className="sr-only">{tone.label}: </span>
          {toast.title}
        </p>
        {toast.detail && <p className="mt-0.5 text-xs text-muted">{toast.detail}</p>}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="סגירת ההודעה"
        className="rounded-lg p-1 text-muted hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-sky-ink"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
