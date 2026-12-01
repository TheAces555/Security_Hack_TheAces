import type { ReactNode } from 'react';
import { Gauge, Minus, Timer, TrendingDown, TrendingUp, Users } from 'lucide-react';
import { CARD } from '../constants';
import { useFoldState } from '../hooks/useFoldState';
import { FoldBody, FoldToggle } from './Fold';
import type { StatusOverview } from '../types';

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

const TREND = {
  down: { icon: TrendingDown, cls: 'text-sage-ink', text: (p: number) => <>ירידה של <bdi>{p}%</bdi></> },
  up: { icon: TrendingUp, cls: 'text-ember-ink', text: (p: number) => <>עלייה של <bdi>{p}%</bdi></> },
  flat: { icon: Minus, cls: 'text-muted', text: () => <>ללא שינוי</> },
} as const;

const TONE = { sage: 'bg-sage', sky: 'bg-sky', brown: 'bg-brown' } as const;

function ReadinessGauge({ percent }: { percent: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative size-16 shrink-0" role="img" aria-label={`מדד כשירות ${percent}%`}>
      <svg viewBox="0 0 64 64" className="size-full -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-sage-soft" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          className="stroke-sage"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - percent / 100)}
        />
      </svg>
      <span aria-hidden className="absolute inset-0 grid place-items-center text-center leading-none">
        <span>
          <bdi className="block text-sm font-semibold text-ink">{percent}%</bdi>
        </span>
      </span>
    </div>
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
      <div className="grid gap-px border-t border-line bg-line md:grid-cols-3">
      {/* Response times */}
      <StatCard
        index={0}
        title="זמן תגובה ממוצע"
        icon={<Timer aria-hidden className="size-4" />}
        aside={
          overview.responseTimes.length > 0 && <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ember-ink">
            <span aria-hidden className="st-live-dot size-1.5 rounded-full bg-ember text-ember" />
            LIVE
          </span>
        }
      >
        {overview.responseTimes.length === 0 ? (
          <p className="text-sm text-muted">אין עדיין מדידות זמן תגובה</p>
        ) : (
        <table className="w-full text-sm">
          <caption className="sr-only">זמן תגובה ממוצע לפי גורם (דקות:שניות)</caption>
          <tbody>
            {overview.responseTimes.map((row, i) => {
              const t = TREND[row.trend];
              const Icon = t.icon;
              return (
                <tr key={row.id} style={{ ['--i' as string]: i + 8 }} className="st-reveal border-b border-line last:border-0">
                  <th scope="row" className="py-1.5 text-start font-medium text-ink">
                    {row.label}
                  </th>
                  <td className="py-1.5 text-end text-base font-semibold tabular-nums text-ink">
                    <bdi>{row.time}</bdi>
                  </td>
                  <td className={`py-1.5 ps-3 text-end text-xs whitespace-nowrap ${t.cls}`}>
                    <span className="inline-flex items-center gap-1">
                      <Icon aria-hidden className="size-3.5" />
                      {t.text(row.changePercent)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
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

      {/* Team readiness */}
      <StatCard index={2} title="כשירות צוותי תגובה" icon={<Users aria-hidden className="size-4" />}>
        <div className="flex items-center gap-4">
          <ul className="flex-1 space-y-2">
            {overview.teamReadiness.rows.length === 0 && <li className="text-sm text-muted">לא הוגדרו משאבים לעיר</li>}
            {overview.teamReadiness.rows.map((row, i) => (
              <li
                key={row.id}
                style={{ ['--i' as string]: i + 8 }}
                className="st-reveal flex items-center justify-between gap-2 text-sm"
              >
                <span className="flex items-center gap-2 text-ink">
                  <span aria-hidden className={`size-2 rounded-full ${TONE[row.tone]}`} />
                  {row.label}
                </span>
                <span className="flex items-center gap-2">
                  <span aria-hidden className="st-micro flex h-4 items-end gap-[2px] max-sm:hidden">
                    {[0.5, 0.85, 0.6, 1].map((h, j) => (
                      <span
                        key={j}
                        style={{ height: `${h * 100}%`, ['--i' as string]: i + j }}
                        className={`w-[3px] rounded-full ${TONE[row.tone]} opacity-70`}
                      />
                    ))}
                  </span>
                  <bdi className="w-6 text-end font-medium tabular-nums text-ink">{row.count}</bdi>
                </span>
              </li>
            ))}
          </ul>
          <ReadinessGauge percent={overview.teamReadiness.readinessPercent} />
        </div>
      </StatCard>
      </div>
      </FoldBody>
    </section>
  );
}
