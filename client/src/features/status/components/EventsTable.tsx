import { useId, useMemo, useState } from 'react';
import { Funnel, Search } from 'lucide-react';
import { CARD, STATUSES, STATUS_META, UNASSIGNED_LABEL } from '../constants';
import type { CrisisEvent, EventStatus } from '../types';
import { EventListItem, sortByAttention } from './EventListItem';

type StatusFilter = 'all' | EventStatus;

function teamLabel(e: CrisisEvent): string {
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
  /** Opens the quick-view (details) window for an incident. */
  onOpen: (event: CrisisEvent) => void;
}

const control =
  'h-8 rounded-lg border border-line bg-white text-sm text-ink transition-colors hover:border-forest/25 focus:border-sky-ink focus:outline-2 focus:outline-sky/60';

/** All active incidents, in the same list style as the overview's "needs attention" card. */
export function EventsTable({ events, now, onOpen }: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const searchId = useId();
  const filterId = useId();

  const visible = useMemo(
    () => sortByAttention(events.filter((e) => (filter === 'all' || e.status === filter) && matches(e, query.trim()))),
    [events, filter, query],
  );
  const isFiltered = filter !== 'all' || query.trim() !== '';

  return (
    <section aria-labelledby="events-title" className={`${CARD} shadow-card`}>
      {/* Toolbar: one line on wide screens */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3 pb-2">
        <div className="min-w-0 flex-1">
          <h2 id="events-title" className="text-sm font-semibold text-ink">
            האירועים הפעילים
          </h2>
          <p className="mt-0.5 text-xs text-muted" aria-live="polite">
            מוצגים <bdi className="text-ink">{visible.length}</bdi>
            {isFiltered && (
              <>
                {' '}
                מתוך <bdi>{events.length}</bdi>
              </>
            )}{' '}
            אירועים
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-36 sm:flex-none">
            <label htmlFor={searchId} className="sr-only">
              חיפוש אירועים לפי שם, מזהה, סוג אירוע, צוות או שירות
            </label>
            <Search aria-hidden className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="חיפוש"
              title="חיפוש לפי שם, מזהה, סוג אירוע, צוות או שירות"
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
              className="h-8 rounded-lg px-2 text-sm font-medium text-forest underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-sky-ink"
            >
              ניקוי סינון
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="px-4 pt-1 pb-4 text-sm text-muted">
          {isFiltered ? 'לא נמצאו אירועים התואמים לחיפוש' : 'אין אירועים שממתינים לטיפול או בטיפול'}
        </p>
      ) : (
        // Long lists scroll inside the card instead of stretching the page.
        <ul className="st-scroll flex max-h-[60vh] flex-col gap-1 overflow-y-auto px-2 pb-2">
          {visible.map((e) => (
            <EventListItem key={e.id} event={e} now={now} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </section>
  );
}
