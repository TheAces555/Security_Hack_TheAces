import type { ReactNode } from 'react';
import { BrainCircuit, GitBranch, Sparkles, Target, TriangleExclamationPoint, type LucideIcon } from 'lucide-react';
import type { StatusOverview } from '../types';
import { RelativeTime } from './RelativeTime';

/** Renders "{percent}" inside the text as a <bdi>-wrapped percentage. */
function withPercent(template: string, percent: number) {
  const [before, after] = template.split('{percent}');
  return (
    <>
      {before}
      <bdi className="font-bold text-ember-ink">{percent}%</bdi>
      {after}
    </>
  );
}

export function AiInsights({ insights, now }: { insights: StatusOverview['aiInsights']; now: number }) {
  const items: Array<{ id: string; label: string; icon: LucideIcon; tone: string; body: ReactNode }> = [
    {
      id: 'risk',
      label: 'הערכת סיכון',
      icon: TriangleExclamationPoint,
      tone: 'bg-ember-soft text-ember-ink',
      body: withPercent(insights.riskAssessment.text, insights.riskAssessment.percent),
    },
    { id: 'related', label: 'אירועים קשורים', icon: GitBranch, tone: 'bg-sky-soft text-sky-ink', body: insights.relatedEvents },
    { id: 'priority', label: 'עדיפות מומלצת', icon: Target, tone: 'bg-sage-soft text-sage-ink', body: insights.recommendedPriority },
  ];

  return (
    <section
      aria-labelledby="ai-title"
      className="st-reveal relative overflow-hidden rounded-2xl border border-line bg-white shadow-card"
      style={{ ['--i' as string]: 5 }}
    >
      <div aria-hidden className="absolute inset-y-0 start-0 w-1 bg-linear-to-b from-sky via-sage to-brown" />
      <div className="flex flex-col gap-4 p-4 ps-5 lg:flex-row lg:items-center lg:gap-6">
        <div className="flex shrink-0 items-center gap-3 lg:w-44">
          <span className="relative grid size-10 place-items-center rounded-xl bg-forest text-white">
            <BrainCircuit aria-hidden className="size-5" />
            <Sparkles aria-hidden className="absolute -top-1 -end-1 size-3.5 text-sky" />
          </span>
          <div className="leading-tight">
            <h2 id="ai-title" className="text-sm font-bold text-ink">
              תובנות AI
            </h2>
            <p className="text-xs text-muted">
              עודכן <RelativeTime iso={insights.updatedAt} now={now} />
            </p>
          </div>
        </div>

        <ul className="grid flex-1 gap-3 md:grid-cols-3">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.id} className="flex items-start gap-2.5 rounded-xl bg-paper p-3">
                <span className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg ${item.tone}`}>
                  <Icon aria-hidden className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-muted">{item.label}</p>
                  <p className="text-sm leading-snug text-ink">{item.body}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="border-t border-line px-5 py-1.5 text-[11px] text-muted">
        ההמלצות הן הצעה בלבד. ההחלטה בידי מפקד האירוע.
      </p>
    </section>
  );
}
