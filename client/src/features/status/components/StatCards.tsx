import type { ReactNode } from 'react';
import { Gauge, Timer } from 'lucide-react';
import { CARD } from '../constants';
import { useFoldState } from '../hooks/useFoldState';
import { FoldBody, FoldToggle } from './Fold';
import type { StatusOverview } from '../types';
import { formatDuration } from '../utils/summary';

function StatCard({
  title,
  icon,
  aside,
  index,
  children,
}: {
  title: string;
  icon: ReactNode;
  aside?: ReactNode;
  index: number;
  children: ReactNode;
}) {
  const id = `stat-${index}`;
  return (
    <section aria-labelledby={id} style={{ ['--i' as string]: index + 6 }} className="st-reveal bg-white px-5 py-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 id={id} className="flex items-center gap-2 text-sm font-medium text-ink">
          <span className="text-muted">{icon}</span>
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function StatCards({ overview }: { overview: StatusOverview }) {
  const { folded, toggle } = useFoldState('stats');
  return (
    <section aria-labelledby="stats-title" className={`relative overflow-hidden ${CARD}`}>
      <div aria-hidden className="st-topline" />
      <div className="flex items-center justify-between gap-3 px-5 py-2">
        <h2 id="stats-title" className="text-sm font-medium text-ink">
          מדדים מבצעיים
        </h2>
        <FoldToggle folded={folded} onToggle={toggle} controls="stats-body" label="מדדים מבצעיים" />
      </div>
      <FoldBody id="stats-body" folded={folded}>
      <div className="grid gap-px border-t border-line bg-line md:grid-cols-2">
      {/* Response time: today's incidents, received → resolved */}
      <StatCard index={0} title="זמן תגובה ממוצע" icon={<Timer aria-hidden className="size-4" />}>
        {overview.responseTime ? (
          <>
            <p className="text-3xl font-semibold tabular-nums text-ink">
              <bdi>{formatDuration(overview.responseTime.averageMs)}</bdi>
            </p>
            <p className="mt-1 text-xs text-muted">
              מקבלת האירוע עד "טופל". ממוצע של <bdi>{overview.responseTime.count}</bdi> אירועים שהתקבלו היום וטופלו
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">אין עדיין אירועים שהתקבלו היום וטופלו</p>
        )}
      </StatCard>

      {/* Sector load */}
      <StatCard index={1} title="פגיעה בשירותים" icon={<Gauge aria-hidden className="size-4" />}>
        {overview.sectorLoad.length === 0 && <p className="text-sm text-muted">כל שירותי העיר תקינים</p>}
        <ul className="space-y-3">
          {overview.sectorLoad.map((s, i) => {
            const tone = s.percent >= 75 ? 'bg-ember' : s.percent >= 45 ? 'bg-brown' : 'bg-sage';
            const level = s.percent >= 75 ? 'פגיעה גבוהה' : s.percent >= 45 ? 'פגיעה בינונית' : 'פגיעה נמוכה';
            return (
              <li key={s.id} style={{ ['--i' as string]: i + 8 }} className="st-reveal">
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="font-medium text-ink">{s.label}</span>
                  <span className="text-xs text-muted">
                    {level} · <bdi className="text-sm font-medium text-ink">{s.percent}%</bdi>
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`פגיעה בשירות ${s.label}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={s.percent}
                  className="h-1.5 overflow-hidden rounded-full bg-paper"
                >
                  <div
                    style={{ width: `${s.percent}%`, ['--i' as string]: i }}
                    className={`st-grow st-shimmer h-full rounded-full ${tone}`}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </StatCard>

      </div>
      </FoldBody>
    </section>
  );
}
