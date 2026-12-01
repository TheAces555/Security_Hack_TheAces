import { forwardRef, useEffect, useRef, useState } from 'react';
import { Link, Plus, RadioTower, X } from 'lucide-react';
import { SEVERITY_META, STATUS_META } from '../constants';
import type { CrisisEvent, IncomingReport } from '../types';
import { formatClockTime } from '../utils/time';
import { RelativeTime } from './RelativeTime';
import { SeverityTag } from './SeverityTag';

interface Props {
  reports: IncomingReport[];
  events: CrisisEvent[];
  now: number;
  pendingIds: ReadonlySet<string>;
  onLink: (reportId: string, eventId: string) => void;
  onCreateFromReport: (report: IncomingReport) => void;
}

export const IncomingFeed = forwardRef<HTMLHeadingElement, Props>(function IncomingFeed(
  { reports, events, now, pendingIds, onLink, onCreateFromReport },
  headingRef,
) {
  const unlinked = reports.filter((r) => !r.linkedEventId).length;
  return (
    <section
      aria-labelledby="feed-title"
      className="st-reveal flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-card"
      style={{ ['--i' as string]: 10 }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line p-4 pb-3">
        <h2
          id="feed-title"
          ref={headingRef}
          tabIndex={-1}
          className="flex items-center gap-2 text-base font-bold text-ink focus:outline-none"
        >
          <RadioTower aria-hidden className="size-5 text-forest" />
          עדכונים נכנסים
        </h2>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-paper px-2.5 py-0.5 text-[11px] font-semibold text-muted">
          <span aria-hidden className="st-live-dot size-1.5 rounded-full bg-sage text-sage" />
          <bdi>{unlinked}</bdi> ממתינים לשיוך
        </span>
      </div>

      <ol className="st-scroll relative flex-1 space-y-1 overflow-y-auto p-4 min-[1380px]:max-h-[46rem]" aria-label="דיווחים אחרונים">
        {/* timeline rail */}
        <span aria-hidden className="absolute inset-y-6 start-[2.25rem] w-px bg-line" />
        {reports.length === 0 && <li className="py-8 text-center text-sm text-muted">אין דיווחים נכנסים.</li>}
        {reports.map((r, i) => (
          <ReportItem
            key={r.id}
            report={r}
            index={i}
            now={now}
            events={events}
            pending={pendingIds.has(r.id)}
            onLink={onLink}
            onCreate={onCreateFromReport}
          />
        ))}
      </ol>
    </section>
  );
});

function ReportItem({
  report: r,
  index,
  now,
  events,
  pending,
  onLink,
  onCreate,
}: {
  report: IncomingReport;
  index: number;
  now: number;
  events: CrisisEvent[];
  pending: boolean;
  onLink: Props['onLink'];
  onCreate: Props['onCreateFromReport'];
}) {
  const [picking, setPicking] = useState(false);
  const linkBtn = useRef<HTMLButtonElement>(null);
  const sev = SEVERITY_META[r.severity];
  const linkedEvent = r.linkedEventId ? events.find((e) => e.id === r.linkedEventId) : undefined;

  const closePicker = (restoreFocus = true) => {
    setPicking(false);
    if (restoreFocus) requestAnimationFrame(() => linkBtn.current?.focus());
  };

  return (
    <li style={{ ['--i' as string]: Math.min(index, 8) }} className="st-reveal relative flex gap-3 rounded-xl p-2 transition-colors hover:bg-paper">
      {/* timeline dot: color + icon (never color alone) */}
      <span
        aria-hidden
        className={`relative z-10 mt-1 grid size-6 shrink-0 place-items-center rounded-full ring-4 ring-white ${sev.bar} ${
          r.severity === 'critical' && !r.linkedEventId ? 'st-halo' : ''
        }`}
      >
        <sev.icon className={`size-3.5 ${r.severity === 'low' ? 'text-sky-ink' : 'text-white'}`} />
      </span>

      <article className="min-w-0 flex-1" aria-labelledby={`${r.id}-src`}>
        <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <h3 id={`${r.id}-src`} className="text-sm font-bold text-ink">
            {r.sourceLabel}
          </h3>
          <span className="text-xs text-muted">
            <bdi className="font-semibold tabular-nums text-ink">{formatClockTime(r.receivedAt)}</bdi>
            <span aria-hidden> · </span>
            <RelativeTime iso={r.receivedAt} now={now} />
          </span>
        </header>
        <p className="mt-1 text-sm leading-relaxed text-ink">{r.text}</p>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <SeverityTag severity={r.severity} size="sm" />
          {r.linkedEventId ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2 py-0.5 text-[11px] font-semibold text-sage-ink">
              <Link aria-hidden className="size-3" />
              מקושר לאירוע <bdi>{r.linkedEventId}</bdi>
              {linkedEvent && <span className="sr-only">: {linkedEvent.title}</span>}
            </span>
          ) : (
            <>
              <button
                ref={linkBtn}
                type="button"
                disabled={pending}
                aria-expanded={picking}
                aria-controls={`${r.id}-picker`}
                onClick={() => setPicking((p) => !p)}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-line bg-white px-2 text-xs font-semibold text-forest transition-colors hover:border-forest/30 hover:bg-sage-soft focus-visible:outline-2 focus-visible:outline-sky-ink disabled:opacity-60"
              >
                <Link aria-hidden className="size-3.5" />
                קישור לאירוע
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => onCreate(r)}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-line bg-white px-2 text-xs font-semibold text-forest transition-colors hover:border-forest/30 hover:bg-sky-soft focus-visible:outline-2 focus-visible:outline-sky-ink disabled:opacity-60"
              >
                <Plus aria-hidden className="size-3.5" />
                אירוע חדש
              </button>
            </>
          )}
        </div>

        {picking && !r.linkedEventId && (
          <EventPicker
            id={`${r.id}-picker`}
            events={events}
            onCancel={() => closePicker()}
            onPick={(eventId) => {
              closePicker(false);
              onLink(r.id, eventId);
            }}
          />
        )}
      </article>
    </li>
  );
}

function EventPicker({
  id,
  events,
  onPick,
  onCancel,
}: {
  id: string;
  events: CrisisEvent[];
  onPick: (eventId: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Open events first, newest first within each group.
  const sorted = [...events].sort(
    (a, b) => Number(a.status === 'resolved') - Number(b.status === 'resolved') || b.updatedAt.localeCompare(a.updatedAt),
  );

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button[data-pick]')?.focus();
  }, []);

  return (
    <div
      ref={ref}
      id={id}
      role="group"
      aria-label="בחירת אירוע לקישור"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onCancel();
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button[data-pick]') ?? []);
          const i = items.indexOf(document.activeElement as HTMLButtonElement);
          const next = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
          next?.focus();
          e.preventDefault();
        }
      }}
      className="st-fade-in mt-2 rounded-xl border border-line bg-white p-2 shadow-lift"
    >
      <div className="mb-1 flex items-center justify-between px-1">
        <p className="text-xs font-semibold text-muted">בחרו אירוע מהעיר שלכם</p>
        <button
          type="button"
          onClick={onCancel}
          aria-label="סגירת בחירת אירוע"
          className="rounded-md p-1 text-muted hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-sky-ink"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      </div>
      {sorted.length === 0 ? (
        <p className="px-1 py-2 text-xs text-muted">אין אירועים זמינים לקישור.</p>
      ) : (
        <ul className="st-scroll max-h-56 space-y-0.5 overflow-y-auto">
          {sorted.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                data-pick
                onClick={() => onPick(e.id)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-xs hover:bg-paper focus-visible:bg-sky-soft focus-visible:outline-2 focus-visible:outline-sky-ink"
              >
                <bdi className="font-mono text-muted">{e.id}</bdi>
                <span className="min-w-0 flex-1 truncate font-medium text-ink">{e.title}</span>
                <span className={`shrink-0 ${STATUS_META[e.status].tone}`}>{STATUS_META[e.status].label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
