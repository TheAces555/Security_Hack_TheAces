import { Bell, MapPin, Plus } from 'lucide-react';
import { useNow } from '../hooks/useNow';
import { OperationalPulse } from './OperationalPulse';

const dateFmt = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const clockFmt = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

/** Isolated so the per-second tick re-renders only the clock. */
function LiveClock() {
  const now = new Date(useNow(1000));
  return (
    <div className="text-end leading-tight">
      <time dateTime={now.toISOString()} className="block text-lg font-bold tabular-nums text-ink">
        <bdi>{clockFmt.format(now)}</bdi>
      </time>
      <span className="block text-xs text-muted">{dateFmt.format(now)}</span>
    </div>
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
    <header className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">תמונת מצב</h1>
          <span className="inline-flex items-center gap-2 rounded-full border border-sage/40 bg-sage-soft px-3 py-1 text-xs font-semibold text-sage-ink">
            <span aria-hidden className="st-live-dot size-2 rounded-full bg-sage text-sage" />
            תמונת מצב חיה
          </span>
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted">
          <span>סקירה מבצעית אחודה בזמן אמת</span>
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-1 font-medium text-ink">
            <MapPin aria-hidden className="size-3.5 text-brown" />
            {cityName}
            <span className="text-xs text-muted">
              (סמל <bdi>{cityCode}</bdi>)
            </span>
          </span>
        </p>
      </div>

      <OperationalPulse />

      <div className="flex items-center gap-3">
        <LiveClock />
        <button
          type="button"
          onClick={onNotifications}
          aria-label={`עדכונים נכנסים שטרם קושרו: ${unreadCount}`}
          className="relative grid size-11 place-items-center rounded-xl border border-line bg-white text-ink shadow-card transition-colors hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-ink"
        >
          <Bell aria-hidden className="size-5" />
          {unreadCount > 0 && (
            <span
              aria-hidden
              className="absolute -top-1.5 -end-1.5 grid min-w-5 place-items-center rounded-full bg-ember px-1 text-[11px] font-bold text-white ring-2 ring-paper"
            >
              <bdi>{unreadCount}</bdi>
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onAddEvent}
          className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-forest px-4 text-sm font-semibold text-white shadow-card transition hover:bg-forest-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-ink"
        >
          <Plus aria-hidden className="size-4" />
          הוספת אירוע
        </button>
      </div>
    </header>
  );
}
