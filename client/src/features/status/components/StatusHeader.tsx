import { Bell, Plus } from 'lucide-react';
import { useNow } from '../hooks/useNow';
import { OperationalPulse } from './OperationalPulse';

const dateFmt = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
const clockFmt = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

/** Isolated so the per-second tick re-renders only the clock. */
function LiveClock() {
  const now = new Date(useNow(1000));
  return (
    <time dateTime={now.toISOString()} className="tabular-nums">
      <bdi className="font-medium text-ink">{clockFmt.format(now)}</bdi> {dateFmt.format(now)}
    </time>
  );
}

interface Props {
  cityName: string;
  cityCode: string;
  unreadCount: number;
  onNotifications: () => void;
  onAddEvent: () => void;
}

export function StatusHeader({ cityName, cityCode, unreadCount, onNotifications, onAddEvent }: Props) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="flex flex-wrap items-baseline gap-x-3 text-2xl font-semibold text-ink">
          תמונת מצב
          <span className="text-sm font-normal text-muted">אירועי סייבר והשפעתם על שירותי העיר</span>
        </h1>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5 font-medium text-sage-ink">
            <span aria-hidden className="st-live-dot size-2 rounded-full bg-sage text-sage" />
            תמונת מצב חיה
          </span>
          <span aria-hidden>·</span>
          <span title={`סמל יישוב ${cityCode}`}>
            {cityName}
            <span className="sr-only"> (סמל יישוב {cityCode})</span>
          </span>
          <span aria-hidden>·</span>
          <LiveClock />
        </p>
      </div>

      <div className="flex items-center gap-2">
        <OperationalPulse />
        <button
          type="button"
          onClick={onNotifications}
          aria-label={`עדכונים נכנסים שטרם קושרו: ${unreadCount}`}
          className="relative grid size-10 place-items-center rounded-xl text-ink transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-ink"
        >
          <Bell aria-hidden className="size-4" />
          {unreadCount > 0 && (
            <span
              aria-hidden
              className="absolute top-1 end-1 grid min-w-4 place-items-center rounded-full bg-ember px-1 text-[10px] font-medium leading-4 text-white"
            >
              <bdi>{unreadCount}</bdi>
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onAddEvent}
          className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl bg-forest px-4 text-sm font-medium text-white transition-colors hover:bg-forest-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-ink"
        >
          <Plus aria-hidden className="size-4" />
          הוספת אירוע
        </button>
      </div>
    </header>
  );
}
