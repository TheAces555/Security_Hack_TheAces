import clsx from 'clsx';
import { SEVERITY_META, STATUS_META } from '../constants';
import type { CrisisEvent } from '../types';
import { ContradictionBadge } from './ContradictionBadge';
import { RelativeTime } from './RelativeTime';
import { SeverityTag } from './SeverityTag';

/** MCDM priority first, with unread updates and recency as display order for unranked incidents. */
export function sortByAttention(events: CrisisEvent[]): CrisisEvent[] {
  return [...events].sort(
    (a, b) =>
      (a.riskRank ?? Number.MAX_SAFE_INTEGER) - (b.riskRank ?? Number.MAX_SAFE_INTEGER) ||
      Number(b.hasUnseen) - Number(a.hasUnseen) ||
      b.updatedAt.localeCompare(a.updatedAt),
  );
}

/**
 * One incident row: severity rail, title, meta line, status and a details button.
 * `sinceReceived` shows when it was received ("התקבל לפני 20 דקות") instead of when it last changed.
 */
export function EventListItem({
  event: e,
  now,
  onOpen,
  sinceReceived = false,
}: {
  event: CrisisEvent;
  now: number;
  onOpen: (e: CrisisEvent) => void;
  sinceReceived?: boolean;
}) {
  const status = STATUS_META[e.status];
  return (
    <li className={clsx('flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors', SEVERITY_META[e.severity].row)}>
      <span aria-hidden className={clsx('h-9 w-1 shrink-0 rounded-full', SEVERITY_META[e.severity].bar)} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-ink">{e.title}</span>
          {e.hasOpenContradiction && <ContradictionBadge />}
          {e.hasUnseen && <span className="shrink-0 rounded-full bg-sky-soft px-1.5 text-[11px] font-medium text-sky-ink">חדש</span>}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <SeverityTag severity={e.severity} />
          {e.riskRank !== null && <span>עדיפות <bdi>{e.riskRank}</bdi></span>}
          <span aria-hidden>·</span>
          <span>{e.category}</span>
          <span aria-hidden>·</span>
          {sinceReceived ? (
            <span>
              התקבל <RelativeTime iso={e.createdAt} now={now} />
            </span>
          ) : (
            <RelativeTime iso={e.updatedAt} now={now} />
          )}
        </span>
      </span>
      <span className={clsx('hidden shrink-0 text-xs font-medium sm:inline', status.tone)}>{status.label}</span>
      <button
        type="button"
        onClick={() => onOpen(e)}
        aria-haspopup="dialog"
        aria-label={`פרטי האירוע: ${e.title}`}
        className="h-8 shrink-0 rounded-lg border border-line bg-white px-3 text-xs font-medium text-ink shadow-sm transition-colors hover:border-forest/50 hover:text-forest focus-visible:outline-2 focus-visible:outline-sky-ink"
      >
        פרטים
      </button>
    </li>
  );
}
