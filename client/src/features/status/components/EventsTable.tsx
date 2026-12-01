import { useId, useMemo, useState } from 'react';
import { ChevronRight, Funnel, RefreshCw, Search } from 'lucide-react';
import { CARD, SEVERITY_META, STATUSES, STATUS_META, UNASSIGNED_LABEL } from '../constants';
import { useFoldState } from '../hooks/useFoldState';
import type { CrisisEvent, EventStatus } from '../types';
import { ContradictionBadge } from './ContradictionBadge';
import { CriticalBadge } from './CriticalBadge';
import { FoldBody, FoldToggle } from './Fold';
import { RelativeTime } from './RelativeTime';
import { SeverityTag, StatusDot } from './SeverityTag';

type StatusFilter = 'all' | EventStatus;

export function teamLabel(e: CrisisEvent): string {
  return e.teamName ?? UNASSIGNED_LABEL;
}

function matches(e: CrisisEvent, q: string): boolean {
  if (!q) return true;
  const hay = [e.title, e.ref, e.category, teamLabel(e), e.location, ...(e.affectedServices ?? [])].join(' ').toLowerCase();
  return hay.includes(q.toLowerCase());
}

interface Props {
  events: CrisisEvent[];
  now: number;
  pendingIds: ReadonlySet<string>;
  onStatusChange: (id: string, status: EventStatus) => void;
  onOpenDetails: (event: CrisisEvent) => void;
}

const control =
  'h-9 rounded-lg border border-line bg-white text-sm text-ink transition-colors hover:border-forest/25 focus:border-sky-ink focus:outline-2 focus:outline-sky/60';

export function EventsTable({ events, now, pendingIds, onStatusChange, onOpenDetails }: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const searchId = useId();
  const filterId = useId();
  const { folded, toggle } = useFoldState('events');

  const visible = useMemo(
    () => events.filter((e) => (filter === 'all' || e.status === filter) && matches(e, query.trim())),
    [events, filter, query],
  );
  const isFiltered = filter !== 'all' || query.trim() !== '';

  return (
    <section aria-labelledby="events-title" className={`st-reveal overflow-hidden ${CARD}`} style={{ ['--i' as string]: 9 }}>
      <div aria-hidden className="st-scanline" />

      {/* Toolbar: one line on wide screens */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
        <div className="min-w-0 flex-1">
          <h2 id="events-title" className="text-sm font-medium text-ink">
            אירועים פעילים
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <span aria-live="polite">
              מוצגים <bdi className="text-ink">{visible.length}</bdi>
              {isFiltered && (
                <>
                  {' '}
                  מתוך <bdi>{events.length}</bdi>
                </>
              )}{' '}
              אירועים
            </span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1 text-sage-ink">
              <RefreshCw aria-hidden className="size-3" />
              מסונכרן בזמן אמת
            </span>
          </p>
        </div>

        <div className="sm:order-last">
          <FoldToggle folded={folded} onToggle={toggle} controls="events-body" label="טבלת האירועים" />
        </div>
        {!folded && (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-36 sm:flex-none">
            <label htmlFor={searchId} className="sr-only">
              חיפוש אירועים לפי שם, מזהה, סוג תקיפה, צוות או שירות
            </label>
            <Search aria-hidden className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="חיפוש"
              title="חיפוש לפי שם, מזהה, סוג תקיפה, צוות או שירות"
              className={`${control} w-full ps-8 pe-3 placeholder:text-muted`}
            />
          </div>
          <div className="relative">
            <label htmlFor={filterId} className="sr-only">
              סינון לפי סטטוס
            </label>
            <Funnel aria-hidden className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <select
              id={filterId}
              value={filter}
              onChange={(e) => setFilter(e.target.value as StatusFilter)}
              className={`${control} appearance-none ps-8 pe-3`}
            >
              <option value="all">כל הסטטוסים</option>
              {STATUSES.filter((s) => s !== 'resolved').map((s) => (
                <option key={s} value={s}>
                  {STATUS_META[s].label}
                </option>
              ))}
            </select>
          </div>
          {isFiltered && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setFilter('all');
              }}
              className="h-10 rounded-lg px-2 text-sm font-medium text-forest underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-sky-ink"
            >
              ניקוי סינון
            </button>
          )}
        </div>
        )}
      </div>

      {/* Table: scrolls horizontally on small screens */}
      <FoldBody id="events-body" folded={folded}>
      <div className="st-scroll overflow-x-auto" tabIndex={0} role="region" aria-labelledby="events-title">
        <table className="w-full min-w-[680px] border-collapse text-sm">
          <thead>
            <tr className="border-y border-line text-xs text-muted">
              <th scope="col" className="py-2 ps-5 pe-3 text-start font-normal">אירוע</th>
              <th scope="col" className="px-3 py-2 text-start font-normal">סוג תקיפה</th>
              <th scope="col" className="px-3 py-2 text-start font-normal">חומרה</th>
              <th scope="col" className="px-3 py-2 text-start font-normal">סטטוס</th>
              <th scope="col" className="px-3 py-2 text-start font-normal">צוות אחראי</th>
              <th scope="col" className="px-3 py-2 text-start font-normal">עדכון אחרון</th>
              <th scope="col" className="py-2 ps-3 pe-4">
                <span className="sr-only">פעולות</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-12 text-center text-sm text-muted">
                  {isFiltered ? 'לא נמצאו אירועים התואמים לחיפוש' : 'אין אירועים שממתינים לטיפול או בטיפול'}
                </td>
              </tr>
            )}
            {visible.map((e, i) => (
              <EventRow
                key={e.id}
                event={e}
                index={i}
                now={now}
                pending={pendingIds.has(e.id)}
                onStatusChange={onStatusChange}
                onOpenDetails={onOpenDetails}
              />
            ))}
          </tbody>
        </table>
      </div>
      </FoldBody>
    </section>
  );
}

function EventRow({
  event: e,
  index,
  now,
  pending,
  onStatusChange,
  onOpenDetails,
}: {
  event: CrisisEvent;
  index: number;
  now: number;
  pending: boolean;
  onStatusChange: Props['onStatusChange'];
  onOpenDetails: Props['onOpenDetails'];
}) {
  const sev = SEVERITY_META[e.severity];
  const isLevel4 = e.emergencyLevel === 4;
  const glow = isLevel4 && e.status !== 'resolved';
  const unassigned = !e.teamName && !e.deptCode;
  const resolved = e.status === 'resolved';

  return (
    <tr
      style={{ ['--i' as string]: Math.min(index, 10) }}
      className="st-reveal st-row group border-b border-line last:border-0 hover:bg-paper"
    >
      <td className="relative py-3 ps-5 pe-3 align-middle">
        {/* signature: the severity rail */}
        <span aria-hidden className={`absolute inset-y-3 start-0 w-[3px] rounded-e-full ${sev.bar} ${glow ? 'st-sev-glow' : ''}`} />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span title={e.location} className={`font-medium ${resolved ? 'text-muted' : 'text-ink'}`}>
            {e.title}
          </span>
          {isLevel4 && <CriticalBadge level={4} />}
          {e.hasOpenContradiction && <ContradictionBadge />}
          {e.hasUnseen && <span className="rounded-md bg-sky-wash px-1.5 text-[11px] font-medium text-sky-ink">חדש</span>}
        </div>
        <p className="mt-0.5 text-xs text-muted">
          <bdi className="font-mono">{e.ref}</bdi>
          {e.affectedServices && e.affectedServices.length > 0 && (
            <>
              <span aria-hidden> · </span>
              <span className="sr-only">שירותים מושפעים: </span>
              {e.affectedServices.join(', ')}
            </>
          )}
          {e.location && <span className="sr-only">, מיקום: {e.location}</span>}
        </p>
      </td>
      <td className="px-3 py-3 align-middle whitespace-nowrap text-muted">{e.category}</td>
      <td className="px-3 py-3 align-middle">
        <SeverityTag severity={e.severity} />
      </td>
      <td className="px-3 py-3 align-middle">
        <div className="flex items-center gap-1.5">
          <StatusDot status={e.status} />
          <select
            value={e.status}
            disabled={pending}
            aria-label={`שינוי סטטוס לאירוע ${e.ref}`}
            onChange={(ev) => onStatusChange(e.id, ev.target.value as EventStatus)}
            className={`h-8 rounded-md border border-transparent bg-transparent ps-1 pe-6 text-xs font-medium hover:border-line focus:border-sky-ink focus:outline-2 focus:outline-sky/60 disabled:opacity-60 ${STATUS_META[e.status].tone}`}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_META[s].label}
              </option>
            ))}
          </select>
          {pending && <span className="sr-only">מעדכן…</span>}
        </div>
      </td>
      <td className={`px-3 py-3 align-middle ${unassigned ? 'text-muted' : 'text-ink'}`}>{teamLabel(e)}</td>
      <td className="px-3 py-3 align-middle whitespace-nowrap text-xs text-muted">
        <RelativeTime iso={e.updatedAt} now={now} />
      </td>
      <td className="py-3 ps-3 pe-4 text-end align-middle">
        <button
          type="button"
          onClick={() => onOpenDetails(e)}
          aria-label={`פתיחת חלון הטיפול באירוע ${e.ref}: ${e.title}`}
          title="פתיחת חלון הטיפול באירוע"
          className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-white hover:text-ink focus-visible:outline-2 focus-visible:outline-sky-ink"
        >
          {/* Points "forward" in reading direction: mirrored under RTL */}
          <ChevronRight aria-hidden className="size-4 rtl:-scale-x-100" />
        </button>
      </td>
    </tr>
  );
}
