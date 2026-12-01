import type { ReactNode } from 'react';
import { Gauge, Minus, Timer, TrendingDown, TrendingUp, Users } from 'lucide-react';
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
    <section
      aria-labelledby={id}
      style={{ ['--i' as string]: index + 6 }}
      className="st-reveal st-lift relative w-[85%] max-w-sm shrink-0 snap-start overflow-hidden rounded-2xl border border-line bg-white shadow-card sm:w-80 md:w-auto md:max-w-none"
    >
      <div aria-hidden className="st-topline bg-sage/15" />
      <div className="p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id={id} className="flex items-center gap-2 text-sm font-bold text-ink">
            <span className="grid size-7 place-items-center rounded-lg bg-paper text-forest">{icon}</span>
            {title}
          </h2>
          {aside}
        </div>
        {children}
      </div>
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
    <div className="relative size-20 shrink-0" role="img" aria-label={`מדד כשירות ${percent}%`}>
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
          <bdi className="block text-lg font-extrabold text-ink">{percent}%</bdi>
          <span className="text-[10px] text-muted">כשירות</span>
        </span>
      </span>
    </div>
  );
}

export function StatCards({ overview }: { overview: StatusOverview }) {
  return (
    <div className="st-scroll -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0 md:pb-0">
      {/* Response times */}
      <StatCard
        index={0}
        title="זמן תגובה ממוצע"
        icon={<Timer aria-hidden className="size-4" />}
        aside={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ember-soft px-2 py-0.5 text-[11px] font-bold text-ember-ink">
            <span aria-hidden className="st-live-dot size-1.5 rounded-full bg-ember text-ember" />
            LIVE
          </span>
        }
      >
        <table className="w-full text-sm">
          <caption className="sr-only">זמן תגובה ממוצע לפי גורם (דקות:שניות)</caption>
          <tbody>
            {overview.responseTimes.map((row, i) => {
              const t = TREND[row.trend];
              const Icon = t.icon;
              return (
                <tr key={row.id} style={{ ['--i' as string]: i + 8 }} className="st-reveal border-b border-line last:border-0">
                  <th scope="row" className="py-2 text-start font-medium text-ink">
                    {row.label}
                  </th>
                  <td className="py-2 text-end text-base font-bold tabular-nums text-ink">
                    <bdi>{row.time}</bdi>
                  </td>
                  <td className={`py-2 ps-3 text-end text-xs whitespace-nowrap ${t.cls}`}>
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
      </StatCard>

      {/* Sector load */}
      <StatCard index={1} title="עומס לפי גזרה" icon={<Gauge aria-hidden className="size-4" />}>
        <ul className="space-y-3">
          {overview.sectorLoad.map((s, i) => {
            const tone = s.percent >= 75 ? 'bg-ember' : s.percent >= 45 ? 'bg-brown' : 'bg-sage';
            const level = s.percent >= 75 ? 'עומס גבוה' : s.percent >= 45 ? 'עומס בינוני' : 'עומס נמוך';
            return (
              <li key={s.id} style={{ ['--i' as string]: i + 8 }} className="st-reveal">
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="font-medium text-ink">{s.label}</span>
                  <span className="text-xs text-muted">
                    {level} · <bdi className="text-sm font-bold text-ink">{s.percent}%</bdi>
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`עומס בגזרת ${s.label}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={s.percent}
                  className="h-2 overflow-hidden rounded-full bg-paper ring-1 ring-line"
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
      <StatCard index={2} title="כשירות צוותים" icon={<Users aria-hidden className="size-4" />}>
        <div className="flex items-center gap-4">
          <ul className="flex-1 space-y-2">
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
                  <bdi className="w-6 text-end font-bold tabular-nums text-ink">{row.count}</bdi>
                </span>
              </li>
            ))}
          </ul>
          <ReadinessGauge percent={overview.teamReadiness.readinessPercent} />
        </div>
      </StatCard>
    </div>
  );
}
