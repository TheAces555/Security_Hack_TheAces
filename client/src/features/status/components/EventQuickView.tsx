import clsx from 'clsx';
import { ExternalLink, MapPin, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCityStore } from '../../../app/store';
import { SEVERITY_META, STATUSES, STATUS_META } from '../constants';
import type { CrisisEvent, EventStatus } from '../types';
import { RelativeTime } from './RelativeTime';
import { SeverityTag } from './SeverityTag';

/** How many linked reports the window lists. */
const REPORTS_SHOWN = 4;

/**
 * Quick look at one event from the overview, without leaving the status screen.
 * Status changes go through the same handler as the table ("טופל" still asks for a closing note).
 */
export function EventQuickView({
  event,
  now,
  pending,
  onStatusChange,
  onOpenFull,
  onClose,
}: {
  event: CrisisEvent;
  now: number;
  pending: boolean;
  onStatusChange: (id: string, status: EventStatus) => void;
  onOpenFull: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const allReports = useCityStore((s) => s.reports);
  const reports = useMemo(
    () => allReports.filter((r) => r.incident_id === event.id && !r.is_duplicate).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [allReports, event.id],
  );
  const sev = SEVERITY_META[event.severity];
  const [leaving, setLeaving] = useState(false);

  // Play the exit first, then unmount. The timer covers a missed transitionend (e.g. a background tab).
  const close = () => setLeaving(true);
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(onClose, 200);
    return () => window.clearTimeout(t);
  }, [leaving, onClose]);

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="quick-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      // A click on the backdrop lands on the dialog element itself.
      onClick={(e) => e.target === e.currentTarget && close()}
      onTransitionEnd={(e) => leaving && e.target === e.currentTarget && e.propertyName === 'opacity' && onClose()}
      data-leaving={leaving || undefined}
      className="st-quick m-auto w-[min(36rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl border border-line bg-white p-0 text-ink shadow-card backdrop:bg-forest/40"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <header className={clsx('relative border-b border-line px-5 pt-5 pb-4', sev.row)}>
          <span aria-hidden className={clsx('absolute inset-y-0 start-0 w-1', sev.bar)} />
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                <SeverityTag severity={event.severity} />
                <span>{event.category}</span>
              </p>
              <h2 id="quick-title" className="mt-1.5 text-xl font-semibold leading-snug [overflow-wrap:anywhere]">
                {event.title}
              </h2>
              <p className="mt-1 text-xs text-muted">
                התקבל <RelativeTime iso={event.createdAt} now={now} />
                {event.updatedAt !== event.createdAt && (
                  <>
                    , עודכן <RelativeTime iso={event.updatedAt} now={now} />
                  </>
                )}
              </p>
            </div>
            <button type="button" onClick={close} aria-label="סגירת החלון" className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-white hover:text-ink">
              <X aria-hidden className="size-5" />
            </button>
          </div>
        </header>

        <div className="flex flex-col gap-5 overflow-y-auto px-5 py-5">
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">מצב הטיפול</legend>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {STATUSES.map((s) => {
                const meta = STATUS_META[s];
                const Icon = meta.icon;
                const current = s === event.status;
                return (
                  <button
                    key={s}
                    type="button"
                    disabled={pending || current}
                    aria-pressed={current}
                    onClick={() => onStatusChange(event.id, s)}
                    className={clsx(
                      'inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border text-sm transition-colors disabled:cursor-default',
                      current ? 'border-forest bg-forest font-semibold text-white' : 'border-line bg-white text-ink hover:border-forest/50 hover:bg-paper disabled:opacity-50',
                    )}
                  >
                    <Icon aria-hidden className="size-4" />
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {(event.location || event.affectedServices?.length) && (
            <dl className="grid gap-4 sm:grid-cols-2">
              {event.location && (
                <div>
                  <dt className="text-xs text-muted">מיקום</dt>
                  <dd className="mt-1 flex items-center gap-1.5 text-sm">
                    <MapPin aria-hidden className="size-4 shrink-0 text-muted" />
                    <span className="[overflow-wrap:anywhere]">{event.location}</span>
                  </dd>
                </div>
              )}
              {event.affectedServices && event.affectedServices.length > 0 && (
                <div>
                  <dt className="text-xs text-muted">שירותים שנפגעו</dt>
                  <dd className="mt-1 flex flex-wrap gap-1.5">
                    {event.affectedServices.map((s) => (
                      <span key={s} className="rounded-full bg-paper px-2.5 py-1 text-xs">
                        {s}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          )}

          {/* Untrusted external text: plain text only. */}
          {event.description && (
            <div>
              <h3 className="text-xs text-muted">תיאור</h3>
              <p className="mt-1 text-sm leading-relaxed [overflow-wrap:anywhere]">{event.description}</p>
            </div>
          )}

          <div>
            <h3 className="text-sm font-semibold">
              דיווחים <bdi className="font-normal text-muted">({reports.length})</bdi>
            </h3>
            {reports.length === 0 ? (
              <p className="mt-1 text-sm text-muted">אין דיווחים מקושרים</p>
            ) : (
              <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                {reports.slice(0, REPORTS_SHOWN).map((r) => (
                  <li key={r.id} className="flex items-baseline justify-between gap-3 px-3 py-2.5">
                    <span className="min-w-0 text-sm [overflow-wrap:anywhere]">{r.title_he}</span>
                    <span className="shrink-0 text-xs text-muted">
                      <RelativeTime iso={r.created_at} now={now} />
                    </span>
                  </li>
                ))}
                {reports.length > REPORTS_SHOWN && (
                  <li className="px-3 py-2 text-xs text-muted">
                    ועוד <bdi>{reports.length - REPORTS_SHOWN}</bdi> בדף הטיפול
                  </li>
                )}
              </ul>
            )}
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3">
          <button type="button" onClick={onOpenFull} className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-forest hover:bg-paper">
            <ExternalLink aria-hidden className="size-4" />
            לדף הטיפול המלא
          </button>
          <button type="button" onClick={close} className="h-10 rounded-xl border border-line px-4 text-sm hover:bg-paper">
            סגירה
          </button>
        </footer>
      </div>
    </dialog>
  );
}
