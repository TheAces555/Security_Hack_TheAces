import clsx from 'clsx';
import { FileText, LayoutDashboard, ListChecks, Map as MapIcon, Plus, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';

export type StatusView = 'overview' | 'events' | 'map';

export const STATUS_VIEWS: StatusView[] = ['overview', 'events', 'map'];

export const VIEW_META: Record<StatusView, { label: string; icon: LucideIcon }> = {
  overview: { label: 'סקירה', icon: LayoutDashboard },
  events: { label: 'אירועים פעילים', icon: ListChecks },
  map: { label: 'מפת העיר', icon: MapIcon },
};

export interface NavCounts {
  events: number;
  critical: number;
}

const viewHref = (v: StatusView) => ({ search: v === 'overview' ? '' : `?view=${v}` });

function Badge({ view, counts }: { view: StatusView; counts: NavCounts }) {
  const n = view === 'events' ? counts.events : 0;
  if (!n) return null;
  const urgent = view === 'events' && counts.critical > 0;
  return (
    <span
      className={clsx(
        'ms-auto min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums',
        urgent ? 'bg-ember text-white' : 'bg-paper text-muted group-aria-[current=page]:bg-paper',
      )}
    >
      <bdi>{n}</bdi>
      {urgent && <span className="sr-only">, מתוכם {counts.critical} קריטיים</span>}
    </span>
  );
}

/**
 * Section navigation for the status screen: a sticky sidebar on wide screens, a row of tabs on narrow ones.
 * Sections are links (?view=…) so the browser's back button and shared links work.
 */
export function StatusNav({ view, counts, onAddEvent, onReport }: { view: StatusView; counts: NavCounts; onAddEvent: () => void; onReport: () => void }) {
  return (
    <>
      {/* Wide screens */}
      <aside className="sticky top-5 hidden w-60 shrink-0 flex-col gap-4 self-start lg:flex">
        <button
          type="button"
          onClick={onAddEvent}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-forest px-4 text-sm font-medium text-white shadow-card transition-[background-color,transform] hover:bg-forest-2 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-ink"
        >
          <Plus aria-hidden className="size-4" />
          הוספת אירוע
        </button>
        <button
          type="button"
          onClick={onReport}
          className="-mt-2 inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink shadow-card transition-colors hover:border-forest/50 hover:text-forest focus-visible:outline-2 focus-visible:outline-sky-ink"
        >
          <FileText aria-hidden className="size-4" />
          דוח PDF
        </button>
        <nav aria-label="חלקי מסך תמונת המצב">
          <ul className="flex flex-col gap-1">
            {STATUS_VIEWS.map((v) => {
              const Icon = VIEW_META[v].icon;
              const active = v === view;
              return (
                <li key={v}>
                  <Link
                    to={viewHref(v)}
                    aria-current={active ? 'page' : undefined}
                    className={clsx(
                      'group flex h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-sky-ink',
                      active ? 'bg-white font-medium text-ink shadow-card' : 'text-muted hover:bg-white/70 hover:text-ink',
                    )}
                  >
                    <Icon aria-hidden className={clsx('size-[18px] shrink-0', active ? 'text-forest' : 'text-muted')} />
                    {VIEW_META[v].label}
                    <Badge view={v} counts={counts} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>

      {/* Narrow screens */}
      <div className="flex flex-col gap-3 lg:hidden">
        <nav aria-label="חלקי מסך תמונת המצב">
          {/* Three equal tabs across the screen: no sideways scrolling on phones. */}
          <ul className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-white p-1 shadow-card sm:flex sm:w-max">
            {STATUS_VIEWS.map((v) => {
              const Icon = VIEW_META[v].icon;
              const active = v === view;
              return (
                <li key={v}>
                  <Link
                    to={viewHref(v)}
                    aria-current={active ? 'page' : undefined}
                    className={clsx(
                      'group flex h-9 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-1.5 text-xs transition-colors sm:gap-2 sm:px-3 sm:text-sm',
                      active ? 'bg-forest font-medium text-white' : 'text-muted hover:text-ink',
                    )}
                  >
                    <Icon aria-hidden className="size-4" />
                    {VIEW_META[v].label}
                    {v === 'events' && counts.events > 0 && (
                      <span className={clsx('rounded-full px-1.5 text-xs font-semibold tabular-nums', counts.critical ? 'bg-ember text-white' : active ? 'bg-white/20' : 'bg-paper')}>
                        <bdi>{counts.events}</bdi>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <button
            type="button"
            onClick={onAddEvent}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-forest px-4 text-sm font-medium text-white shadow-card active:scale-[0.98]"
          >
            <Plus aria-hidden className="size-4" />
            הוספת אירוע
          </button>
          <button
            type="button"
            onClick={onReport}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink shadow-card active:scale-[0.98]"
          >
            <FileText aria-hidden className="size-4" />
            דוח PDF
          </button>
        </div>
      </div>
    </>
  );
}
