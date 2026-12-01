import { useId, useMemo, useState } from 'react';
import { ChevronRight, Funnel, ListChecks, MapPin, RefreshCw, Search } from 'lucide-react';
import { SEVERITY_META, STATUSES, STATUS_META, UNASSIGNED_LABEL } from '../constants';
import { getDepartment } from '../mock/presets';
import type { CrisisEvent, EventStatus } from '../types';
import { CriticalBadge } from './CriticalBadge';
import { RelativeTime } from './RelativeTime';
import { SeverityTag, StatusDot } from './SeverityTag';

type StatusFilter = 'all' | EventStatus;

export function teamLabel(e: CrisisEvent): string {
  return e.teamName ?? getDepartment(e.deptCode)?.name ?? UNASSIGNED_LABEL;
}

function matches(e: CrisisEvent, q: string): boolean {
  if (!q) return true;
  const hay = [e.title, e.id, e.category, teamLabel(e), e.location].join(' ').toLowerCase();
  return hay.includes(q.toLowerCase());
}

interface Props {
  events: CrisisEvent[];
  now: number;
  pendingIds: ReadonlySet<string>;
  onStatusChange: (id: string, status: EventStatus) => void;
  onOpenDetails: (event: CrisisEvent) => void;
}

export function EventsTable({ events, now, pendingIds, onStatusChange, onOpenDetails }: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const searchId = useId();
  const filterId = useId();

  const visible = useMemo(
    () => events.filter((e) => (filter === 'all' || e.status === filter) && matches(e, query.trim())),
    [events, filter, query],
  );
  const isFiltered = filter !== 'all' || query.trim() !== '';

  return (
    <section
      aria-labelledby="events-title"
      className="st-reveal overflow-hidden rounded-2xl border border-line bg-white shadow-card"
      style={{ ['--i' as string]: 9 }}
    >
      <div aria-hidden className="st-scanline" />

      {/* Toolbar */}
      <div className="flex flex-col gap-3 p-4 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h2 id="events-title" className="flex items-center gap-2 text-base font-bold text-ink">
              <ListChecks aria-hidden className="size-5 text-forest" />
              אירועים פעילים
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sage-soft px-2.5 py-0.5 text-[11px] font-semibold text-sage-ink">
              <RefreshCw aria-hidden className="size-3" />
              מסונכרן בזמן אמת
            </span>
          </div>
          <p className="text-xs text-muted" aria-live="polite">
            מוצגים <bdi className="font-bold text-ink">{visible.length}</bdi> אירועים
            {isFiltered && (
              <>
                {' '}
                מתוך <bdi>{events.length}</bdi>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <label htmlFor={searchId} className="sr-only">
              חיפוש אירועים לפי שם, מזהה, קטגוריה או צוות
            </label>
            <Search aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="חיפוש לפי שם, מזהה, קטגוריה או צוות…"
              className="h-10 w-full rounded-xl border border-line bg-paper ps-9 pe-3 text-sm text-ink placeholder:text-muted focus:border-sky-ink focus:bg-white focus:outline-2 focus:outline-sky/60"
            />
          </div>
          <div className="relative">
            <label htmlFor={filterId} className="sr-only">
              סינון לפי סטטוס
            </label>
            <Funnel aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <select
              id={filterId}
              value={filter}
              onChange={(e) => setFilter(e.target.value as StatusFilter)}
              className="h-10 w-full appearance-none rounded-xl border border-line bg-paper ps-9 pe-8 text-sm text-ink focus:border-sky-ink focus:bg-white focus:outline-2 focus:outline-sky/60 sm:w-44"
            >
              <option value="all">כל הסטטוסים</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_META[s].label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFilter('all');
            }}
            className="h-10 rounded-xl border border-forest/15 px-3 text-sm font-semibold text-forest transition-colors hover:bg-forest hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-ink"
          >
            צפייה בכל האירועים
          </button>
        </div>
      </div>

      {/* Table: scrolls horizontally on small screens */}
      <div className="st-scroll overflow-x-auto" tabIndex={0} role="region" aria-labelledby="events-title">
        <table className="w-full min-w-[700px] border-collapse text-sm">
          <thead>
            <tr className="border-y border-line bg-paper/70 text-xs text-muted">
              <th scope="col" className="py-2.5 ps-5 pe-3 text-start font-semibold">אירוע</th>
              <th scope="col" className="px-3 py-2.5 text-start font-semibold">קטגוריה</th>
              <th scope="col" className="px-3 py-2.5 text-start font-semibold">חומרה</th>
              <th scope="col" className="px-3 py-2.5 text-start font-semibold">סטטוס</th>
              <th scope="col" className="px-3 py-2.5 text-start font-semibold">צוות אחראי</th>
              <th scope="col" className="px-3 py-2.5 text-start font-semibold">עדכון אחרון</th>
              <th scope="col" className="py-2.5 ps-3 pe-4 text-end font-semibold">
                <span className="sr-only">פעולות</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-sm text-muted">
                  לא נמצאו אירועים התואמים לחיפוש.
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

  return (
    <tr
      style={{ ['--i' as string]: Math.min(index, 10) }}
      className={`st-reveal st-row group border-b border-line last:border-0 hover:bg-paper ${
        e.status === 'resolved' ? 'text-muted' : ''
      }`}
    >
      <td className="relative py-3 ps-5 pe-2 align-middle">
        <span aria-hidden className={`absolute inset-y-2 start-1.5 w-1 rounded-full ${sev.bar} ${glow ? 'st-sev-glow' : ''}`} />
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink">{e.title}</span>
          {isLevel4 && <CriticalBadge level={4} />}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <bdi className="font-mono tracking-tight">{e.id}</bdi>
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-0.5">
            <MapPin aria-hidden className="size-3" />
            {e.location}
          </span>
        </div>
      </td>
      <td className="px-3 py-3 align-middle whitespace-nowrap text-ink">{e.category}</td>
      <td className="px-3 py-3 align-middle">
        <SeverityTag severity={e.severity} />
      </td>
      <td className="px-3 py-3 align-middle">
        <div className="flex items-center gap-2">
          <StatusDot status={e.status} />
          <select
            value={e.status}
            disabled={pending}
            aria-label={`שינוי סטטוס לאירוע ${e.id}`}
            onChange={(ev) => onStatusChange(e.id, ev.target.value as EventStatus)}
            className={`h-8 rounded-lg border border-line bg-white ps-2 pe-7 text-xs font-semibold focus:border-sky-ink focus:outline-2 focus:outline-sky/60 disabled:opacity-60 ${STATUS_META[e.status].tone}`}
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
      <td className={`px-3 py-3 align-middle text-[13px] ${unassigned ? 'text-muted italic' : 'text-ink'}`}>
        {teamLabel(e)}
      </td>
      <td className="px-3 py-3 align-middle whitespace-nowrap text-xs text-muted">
        <RelativeTime iso={e.updatedAt} now={now} />
      </td>
      <td className="py-3 ps-3 pe-4 text-end align-middle">
        <button
          type="button"
          onClick={() => onOpenDetails(e)}
          aria-label={`פתיחת פרטי האירוע ${e.id}: ${e.title}`}
          title="פתיחת פרטי האירוע"
          className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-forest hover:text-white focus-visible:outline-2 focus-visible:outline-sky-ink"
        >
          {/* Points "forward" in reading direction: mirrored under RTL */}
          <ChevronRight aria-hidden className="size-4 rtl:-scale-x-100" />
        </button>
      </td>
    </tr>
  );
}
