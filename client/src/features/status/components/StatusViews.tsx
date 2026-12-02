import clsx from 'clsx';
import { Activity, ChevronLeft, Inbox, Layers, OctagonExclamationPoint, Timer, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CARD } from '../constants';
import type { CrisisEvent, StatusOverview } from '../types';
import { RepeatingReports } from '../../../app/RepeatingReports';
import { formatDuration, type SummaryCounts } from '../utils/summary';
import { EventListItem, sortByAttention } from './EventListItem';

/** How many incidents the overview lists before pointing to the full list. */
const ATTENTION_LIMIT = 5;

function Card({ title, subtitle, action, children, className }: { title?: string; subtitle?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx(CARD, 'shadow-card', className)}>
      {title && (
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-2">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const MoreLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={{ search: to }} className="inline-flex items-center gap-0.5 text-xs font-medium text-forest hover:underline underline-offset-4">
    {children}
    <ChevronLeft aria-hidden className="size-3.5" />
  </Link>
);

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

const KPIS: { key: keyof SummaryCounts; label: string; icon: LucideIcon; tone: string; wash: string }[] = [
  { key: 'critical', label: 'קריטיים פתוחים', icon: OctagonExclamationPoint, tone: 'text-ember-ink', wash: 'bg-ember-soft' },
  { key: 'received', label: 'ממתינים לטיפול', icon: Inbox, tone: 'text-sky-ink', wash: 'bg-sky-soft' },
  { key: 'inProgress', label: 'בטיפול', icon: Activity, tone: 'text-sage-ink', wash: 'bg-sage-soft' },
  { key: 'total', label: 'התקבלו היום', icon: Layers, tone: 'text-forest', wash: 'bg-paper' },
];

function Kpis({ counts }: { counts: SummaryCounts }) {
  return (
    <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {KPIS.map((k) => {
        const Icon = k.icon;
        const value = counts[k.key];
        const alarming = k.key === 'critical' && value > 0;
        return (
          <li key={k.key} className={clsx(CARD, 'flex items-center gap-4 p-4 shadow-card', alarming && 'border-ember/40')}>
            <span className={clsx('grid size-11 shrink-0 place-items-center rounded-xl', k.wash, k.tone)}>
              <Icon aria-hidden className="size-5" />
            </span>
            <div className="min-w-0">
              <p key={value} className={clsx('st-pop text-2xl font-semibold leading-none tabular-nums', alarming ? 'text-ember-ink' : 'text-ink')}>
                <bdi>{value}</bdi> <span className="text-base font-medium">{value === 1 ? 'אירוע' : 'אירועים'}</span>
              </p>
              <p className="mt-1.5 text-xs leading-snug text-muted">{k.label}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function AttentionList({ events, now, onOpen }: { events: CrisisEvent[]; now: number; onOpen: (e: CrisisEvent) => void }) {
  const top = sortByAttention(events).slice(0, ATTENTION_LIMIT);

  return (
    <Card title="דורש תשומת לב" action={events.length > ATTENTION_LIMIT && <MoreLink to="?view=events">כל {events.length} האירועים</MoreLink>}>
      {top.length === 0 ? (
        <p className="px-5 pt-2 pb-6 text-sm text-muted">אין אירועים פתוחים. כל שירותי העיר בשגרה.</p>
      ) : (
        <ul className="flex flex-col gap-1.5 px-3 pb-3">
          {top.map((e) => (
            <EventListItem key={e.id} event={e} now={now} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function ServiceBars({ load }: { load: StatusOverview['sectorLoad'] }) {
  const rows = load;
  if (rows.length === 0) return <p className="px-5 pt-2 pb-5 text-sm text-muted">אין אירועים פתוחים שפוגעים בשירותי העיר</p>;
  // The most-hit service(s) stand out; compare counts, not rounded percents.
  const top = load[0]?.count ?? 0;
  return (
    <ul className="space-y-4 px-5 pt-2 pb-5">
      {rows.map((s, i) => (
        <li key={s.id}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-medium text-ink">{s.label}</span>
            <span className="shrink-0 text-xs text-muted">
              {s.count === 1 ? 'אירוע אחד' : <><bdi>{s.count}</bdi> אירועים</>} · <bdi className="font-semibold text-ink">{s.percent}%</bdi>
            </span>
          </div>
          <div role="progressbar" aria-label={`חלק השירות ${s.label} מהפגיעה`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.percent} className="h-2 overflow-hidden rounded-full bg-paper">
            <div style={{ width: `${s.percent}%`, ['--i' as string]: i }} className={clsx('st-grow h-full rounded-full', s.count === top ? 'bg-flame' : 'bg-sage')} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Average time from receiving an incident to closing it, for incidents closed today. */
function ResponseTime({ rt }: { rt: StatusOverview['responseTime'] }) {
  return (
    <section aria-labelledby="rt-title" className={clsx(CARD, 'flex items-center gap-4 px-5 py-4 shadow-card')}>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-paper text-forest">
        <Timer aria-hidden className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="rt-title" className="text-sm font-semibold text-ink">
          זמן טיפול ממוצע היום
        </h2>
        <p className="mt-0.5 text-xs text-muted">
          {rt ? (
            <>
              מקבלה ועד סגירה, לפי <bdi>{rt.count}</bdi> {rt.count === 1 ? 'אירוע שנסגר' : 'אירועים שנסגרו'}
            </>
          ) : (
            'עדיין לא נסגרו אירועים היום'
          )}
        </p>
      </div>
      {rt && (
        <p className="shrink-0 text-2xl font-semibold tabular-nums text-ink">
          <bdi>{formatDuration(rt.averageMs)}</bdi>
        </p>
      )}
    </section>
  );
}

export function OverviewView({
  counts,
  overview,
  events,
  now,
  onOpen,
}: {
  counts: SummaryCounts;
  overview: StatusOverview;
  events: CrisisEvent[];
  now: number;
  onOpen: (e: CrisisEvent) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <ResponseTime rt={overview.responseTime} />
      <RepeatingReports className={clsx(CARD, 'shadow-card')} iconClassName="bg-paper text-forest" mutedClassName="text-muted" />
      <Kpis counts={counts} />
      {/* AI insights banner hidden for now; restore with <AiInsights insights={overview.aiInsights} now={now} /> from './AiInsights'. */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <AttentionList events={events} now={now} onOpen={onOpen} />
        <Card title="שירותים שנפגעו" subtitle="חלוקת הפגיעה של האירועים הפתוחים" className="self-start">
          <ServiceBars load={overview.sectorLoad} />
        </Card>
      </div>
    </div>
  );
}
