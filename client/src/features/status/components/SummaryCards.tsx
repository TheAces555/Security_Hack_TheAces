import { Activity, CircleCheck, Inbox, Layers, OctagonExclamationPoint, type LucideIcon } from 'lucide-react';
import type { SummaryCounts } from '../utils/summary';

interface Card {
  key: keyof SummaryCounts;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  /** icon chip + accent line */
  chip: string;
  accent: string;
}

const CARDS: Card[] = [
  { key: 'total', title: 'סך האירועים', subtitle: 'מתחילת המשמרת', icon: Layers, chip: 'bg-forest text-white', accent: 'bg-forest' },
  { key: 'critical', title: 'אירועים קריטיים', subtitle: 'דורשים פעולה מיידית', icon: OctagonExclamationPoint, chip: 'bg-ember-soft text-ember-ink', accent: 'bg-ember' },
  { key: 'inProgress', title: 'בטיפול', subtitle: 'צוותים פועלים בשטח', icon: Activity, chip: 'bg-sage-soft text-sage-ink', accent: 'bg-sage' },
  { key: 'received', title: 'התקבלו', subtitle: 'ממתינים לשיוך צוות', icon: Inbox, chip: 'bg-sky-soft text-sky-ink', accent: 'bg-sky' },
  { key: 'resolved', title: 'טופלו', subtitle: 'נסגרו במשמרת הנוכחית', icon: CircleCheck, chip: 'bg-brown-soft text-brown-ink', accent: 'bg-brown' },
];

export function SummaryCards({ counts }: { counts: SummaryCounts }) {
  return (
    <section aria-labelledby="summary-title">
      <h2 id="summary-title" className="sr-only">
        סיכום אירועים
      </h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {CARDS.map((card, i) => {
          const Icon = card.icon;
          const value = counts[card.key];
          return (
            <li
              key={card.key}
              style={{ ['--i' as string]: i }}
              className={`st-reveal st-lift relative overflow-hidden rounded-2xl border border-line bg-white p-4 shadow-card ${
                i === 0 ? 'col-span-2 sm:col-span-1' : ''
              }`}
            >
              <span aria-hidden className={`absolute inset-x-0 top-0 h-0.5 ${card.accent} opacity-80`} />
              <div className="flex items-start justify-between gap-2">
                <span className={`grid size-9 place-items-center rounded-xl ${card.chip}`}>
                  <Icon aria-hidden className="size-[18px]" />
                </span>
                {/* key={value} replays the pop when the number changes */}
                <span key={value} className="st-pop text-3xl font-extrabold tabular-nums text-ink">
                  <bdi>{value}</bdi>
                </span>
              </div>
              <p className="mt-3 text-sm font-bold text-ink">{card.title}</p>
              <p className="text-xs text-muted">{card.subtitle}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
