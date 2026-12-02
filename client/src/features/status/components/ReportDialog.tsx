import clsx from 'clsx';
import { FileText, Repeat, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { rangeFromDates, toYmd, type ReportRange } from '../utils/reportData';

export type ReportKind = 'events' | 'trends';

const inputCls =
  'h-10 w-full min-w-0 rounded-xl border border-line bg-white px-3 text-base text-ink sm:text-sm focus:outline-2 focus:outline-sky/60 aria-[invalid=true]:border-ember aria-[invalid=true]:bg-ember-soft/40';

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return toYmd(d);
};

const PRESETS = [
  { label: 'היום', from: 0, to: 0 },
  { label: 'אתמול', from: 1, to: 1 },
  { label: '7 הימים האחרונים', from: 6, to: 0 },
] as const;

/**
 * Picks a date range (whole days, default today) and which PDF to produce. The report itself is printed by
 * PrintReport; "Save as PDF" in the browser's print window saves the file.
 */
export function ReportDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (kind: ReportKind, range: ReportRange) => void }) {
  const [from, setFrom] = useState(() => daysAgo(0));
  const [to, setTo] = useState(() => daysAgo(0));
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const today = daysAgo(0);
  useFocusTrap(dialogRef, true, onClose);

  const create = (kind: ReportKind) => {
    const range = rangeFromDates(from, to, Date.now());
    if ('error' in range) return setError(range.error);
    setError(null);
    onCreate(kind, range);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div aria-hidden className="st-fade-in absolute inset-0 bg-forest/45 backdrop-blur-sm" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="st-modal-in relative w-full overflow-hidden bg-paper shadow-lift max-sm:rounded-t-3xl sm:max-w-md sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line bg-white px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-forest text-white">
              <FileText aria-hidden className="size-4" />
            </span>
            <div>
              <h2 id={`${id}-title`} className="text-lg font-medium text-ink">
                דוח PDF
              </h2>
              <p className="mt-0.5 text-xs text-muted">בחלון ההדפסה בחרו "שמירה כ־PDF"</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="סגירת החלון" className="rounded-xl p-2 text-muted hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-sky-ink">
            <X aria-hidden className="size-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 px-5 py-5">
          <div role="group" aria-label="טווחים מהירים" className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => {
              const active = from === daysAgo(p.from) && to === daysAgo(p.to);
              return (
                <button
                  key={p.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setFrom(daysAgo(p.from));
                    setTo(daysAgo(p.to));
                    setError(null);
                  }}
                  className={clsx(
                    'h-8 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-sky-ink',
                    active ? 'border-forest bg-forest text-white' : 'border-line bg-white text-ink hover:border-forest/50',
                  )}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-ink">
              מתאריך
              <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} aria-invalid={!!error} className={inputCls} />
            </label>
            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-ink">
              עד תאריך
              <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} aria-invalid={!!error} className={inputCls} />
            </label>
          </div>
          <p className={clsx('-mt-2 text-xs', error ? 'text-ember-ink' : 'text-muted')} role={error ? 'alert' : undefined}>
            {error ?? 'מ־00:00 ביום הראשון ועד סוף היום האחרון (או עד עכשיו, אם הוא היום)'}
          </p>

          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => create('events')}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-forest px-4 text-sm font-medium text-white shadow-card hover:bg-forest-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-ink"
            >
              <FileText aria-hidden className="size-4" />
              דוח אירועים
            </button>
            <button
              type="button"
              onClick={() => create('trends')}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink shadow-card hover:border-forest/50 hover:text-forest focus-visible:outline-2 focus-visible:outline-sky-ink"
            >
              <Repeat aria-hidden className="size-4" />
              דוח אירועים חוזרים
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
