import type { ReactNode } from 'react';
import { GitBranch, Sparkles, Target, TriangleExclamationPoint, type LucideIcon } from 'lucide-react';
import { CARD } from '../constants';
import { useFoldState } from '../hooks/useFoldState';
import type { StatusOverview } from '../types';
import { FoldBody, FoldToggle } from './Fold';
import { RelativeTime } from './RelativeTime';

/** Renders "{percent}" inside the text as a <bdi>-wrapped percentage. */
function withPercent(template: string, percent: number) {
  const [before, after] = template.split('{percent}');
  return (
    <>
      {before}
      <bdi className="font-medium text-ember-ink">{percent}%</bdi>
      {after}
    </>
  );
}

export function AiInsights({ insights, now }: { insights: NonNullable<StatusOverview['aiInsights']>; now: number }) {
  const { folded, toggle } = useFoldState('ai');
  const risk = insights.riskAssessment;
  const items: Array<{ id: string; label: string; icon: LucideIcon; tone: string; body: ReactNode }> = [
    ...(risk
      ? [{ id: 'risk', label: 'הערכת סיכון', icon: TriangleExclamationPoint, tone: 'text-ember-ink', body: withPercent(risk.text, risk.percent) }]
      : []),
    { id: 'related', label: 'תמונת מצב', icon: GitBranch, tone: 'text-sky-ink', body: insights.relatedEvents },
    ...(insights.recommendedPriority
      ? [{ id: 'priority', label: 'חלופה מומלצת', icon: Target, tone: 'text-sage-ink', body: insights.recommendedPriority }]
      : []),
  ];

  return (
    <section aria-labelledby="ai-title" className={`st-reveal px-5 py-3 ${CARD}`} style={{ ['--i' as string]: 5 }}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="ai-title" className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-ink">
          <Sparkles aria-hidden className="size-4 text-muted" />
          תובנות AI
          <span className="text-xs font-normal text-muted">
            עודכן <RelativeTime iso={insights.updatedAt} now={now} />
          </span>
        </h2>
        <FoldToggle folded={folded} onToggle={toggle} controls="ai-body" label="תובנות AI" />
      </div>

      <FoldBody id="ai-body" folded={folded}>
        <ul className="mt-2 grid gap-3 md:grid-cols-3 md:gap-0">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.id} className="md:px-4 md:first:ps-0 md:[&:not(:first-child)]:border-s md:[&:not(:first-child)]:border-line">
                <p className={`flex items-center gap-1.5 text-xs font-medium ${item.tone}`}>
                  <Icon aria-hidden className="size-3.5" />
                  {item.label}
                </p>
                <p className="mt-0.5 text-sm leading-snug text-ink">{item.body}</p>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 mb-1 text-[11px] text-muted">הצעה בלבד, ההחלטה בידי המפקד</p>
      </FoldBody>
    </section>
  );
}
