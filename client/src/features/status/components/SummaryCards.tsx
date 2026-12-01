import { Activity, CircleCheck, Inbox, Layers, OctagonExclamationPoint, type LucideIcon } from 'lucide-react';
import { CARD } from '../constants';
import type { SummaryCounts } from '../utils/summary';

interface Card {
  key: keyof SummaryCounts;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  /** icon + label colour per data type (spec) */
  tone: string;
}

const CARDS: Card[] = [
  { key: 'total', title: 'סך אירועי הסייבר', subtitle: 'התקבלו מתחילת היום', icon: Layers, tone: 'text-forest' },
  { key: 'critical', title: 'קריטיים', subtitle: 'פעולה מיידית', icon: OctagonExclamationPoint, tone: 'text-ember-ink' },
  { key: 'inProgress', title: 'בטיפול', subtitle: 'כולל אירועים בבקרה', icon: Activity, tone: 'text-sage-ink' },
  { key: 'received', title: 'התקבלו', subtitle: 'עדיין לא טופלו', icon: Inbox, tone: 'text-sky-ink' },
  { key: 'resolved', title: 'טופלו', subtitle: 'אירועים שנסגרו', icon: CircleCheck, tone: 'text-brown-ink' },
];

/** One strip split by hairlines (gap-px over a line-coloured ground) instead of five boxes. */
export function SummaryCards({ counts }: { counts: SummaryCounts }) {
  return (
    <section aria-labelledby="summary-title">
      <h2 id="summary-title" className="sr-only">
        סיכום אירועים
      </h2>
      <ul className={`grid grid-cols-2 gap-px overflow-hidden bg-line md:grid-cols-5 ${CARD}`}>
        {CARDS.map((card, i) => {
          const Icon = card.icon;
          const value = counts[card.key];
          return (
            <li
              key={card.key}
              style={{ ['--i' as string]: i }}
              className={`st-reveal bg-white px-5 py-4 transition-colors hover:bg-paper ${i === 0 ? 'col-span-2 md:col-span-1' : ''}`}
            >
              <p className={`flex items-center gap-1.5 text-xs font-medium ${card.tone}`}>
                <Icon aria-hidden className="size-3.5" />
                {card.title}
              </p>
              {/* key={value} replays the pop when the number changes */}
              <p key={value} className="st-pop mt-2 text-3xl font-semibold tabular-nums text-ink">
                <bdi>{value}</bdi>
              </p>
              <p className="mt-0.5 truncate text-xs text-muted">{card.subtitle}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
