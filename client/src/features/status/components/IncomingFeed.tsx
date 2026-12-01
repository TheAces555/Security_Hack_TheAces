import { forwardRef } from 'react';
import { Link, RadioTower } from 'lucide-react';
import { CARD, SEVERITY_META } from '../constants';
import type { CrisisEvent, IncomingReport } from '../types';
import { formatClockTime } from '../utils/time';
import { FoldBody, FoldToggle } from './Fold';
import { RelativeTime } from './RelativeTime';
import { SeverityTag } from './SeverityTag';

interface Props {
  reports: IncomingReport[];
  events: CrisisEvent[];
  now: number;
  /** Fold state is owned by the page so the bell button can open the feed. */
  folded: boolean;
  onToggleFold: () => void;
}

export const IncomingFeed = forwardRef<HTMLHeadingElement, Props>(function IncomingFeed(
  { reports, events, now, folded, onToggleFold },
  headingRef,
) {
  const unseen = reports.filter((r) => !r.seen).length;
  return (
    <section
      aria-labelledby="feed-title"
      className={`st-reveal flex flex-col overflow-hidden ${CARD}`}
      style={{ ['--i' as string]: 10 }}
    >
      <div className="flex items-center justify-between gap-2 px-4 py-2">
        <h2
          id="feed-title"
          ref={headingRef}
          tabIndex={-1}
          className="flex items-center gap-2 text-sm font-medium text-ink focus:outline-none"
        >
          <RadioTower aria-hidden className="size-4 text-muted" />
          עדכונים נכנסים
        </h2>
        <span className="ms-auto inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
          <span aria-hidden className="st-live-dot size-1.5 rounded-full bg-sage text-sage" />
          <bdi>{unseen}</bdi> חדשים
        </span>
        <FoldToggle folded={folded} onToggle={onToggleFold} controls="feed-body" label="עדכונים נכנסים" />
      </div>

      <FoldBody id="feed-body" folded={folded}>
      <ol className="st-scroll relative flex-1 border-t border-line divide-y divide-line overflow-y-auto px-4 py-1 min-[1380px]:max-h-[46rem]" aria-label="דיווחים אחרונים">
        {/* timeline rail */}
        <span aria-hidden className="absolute inset-y-5 start-[1.3rem] w-px bg-line" />
        {reports.length === 0 && <li className="py-8 text-center text-sm text-muted">אין דיווחים נכנסים</li>}
        {reports.map((r, i) => (
          <ReportItem
            key={r.id}
            report={r}
            index={i}
            now={now}
            events={events}
          />
        ))}
      </ol>
      </FoldBody>
    </section>
  );
});

function ReportItem({
  report: r,
  index,
  now,
  events,
}: {
  report: IncomingReport;
  index: number;
  now: number;
  events: CrisisEvent[];
}) {
  const sev = SEVERITY_META[r.severity];
  const linkedEvent = r.linkedEventId ? events.find((e) => e.id === r.linkedEventId) : undefined;

  return (
    <li style={{ ['--i' as string]: Math.min(index, 8) }} className="st-reveal group relative flex gap-3 py-3.5">
      {/* timeline dot: color + icon (never color alone) */}
      <span
        aria-hidden
        className={`relative z-10 mt-1.5 size-2.5 shrink-0 rounded-full ring-4 ring-white ${sev.bar} ${
          r.severity === 'critical' && !r.seen ? 'st-halo' : ''
        }`}
      />

      <article className="min-w-0 flex-1" aria-labelledby={`${r.id}-src`}>
        <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <h3 id={`${r.id}-src`} className="text-sm font-medium text-ink">
            {r.sourceLabel}
            {!r.seen && <span className="ms-2 rounded bg-sky-soft px-1.5 py-0.5 text-[10px] font-medium text-sky-ink">חדש</span>}
          </h3>
          <span className="text-xs text-muted">
            <bdi className="tabular-nums">{formatClockTime(r.receivedAt)}</bdi>
            <span className="sr-only">, </span>
            <RelativeTime iso={r.receivedAt} now={now} className="sr-only" />
          </span>
        </header>
        {/* Untrusted external text: rendered as plain text only. */}
        <p className="mt-0.5 text-sm leading-relaxed text-ink">{r.text}</p>

        <div className="mt-2 flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1">
          <SeverityTag severity={r.severity} />
          {linkedEvent ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-sage-ink">
              <Link aria-hidden className="size-3.5" />
              שויך לאירוע <bdi className="font-mono">{linkedEvent.ref}</bdi>
              <span className="sr-only">: {linkedEvent.title}</span>
            </span>
          ) : (
            <span className="text-xs text-muted">בעיבוד</span>
          )}
        </div>
      </article>
    </li>
  );
}
