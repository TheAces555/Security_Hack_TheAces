import clsx from "clsx";
import { useSearchParams } from "react-router";

export const incidentTabs = ["impact", "ai", "tasks", "reports", "log"] as const;
export type IncidentTab = typeof incidentTabs[number];
const labels: Record<IncidentTab, string> = { impact: "מצב והשפעה", ai: "המלצות AI", tasks: "משימות", reports: "דיווחים", log: "יומן" };

export function useIncidentTab() {
  const [params, setParams] = useSearchParams();
  const tab = incidentTabs.find((value) => value === params.get("tab")) ?? "impact";
  const select = (value: IncidentTab) => setParams((current) => {
    const next = new URLSearchParams(current);
    if (value === "impact") next.delete("tab");
    else next.set("tab", value);
    return next;
  }, { replace: true });
  return { tab, select };
}

export function IncidentTabs({ tab, select, badges }: {
  tab: IncidentTab; select: (tab: IncidentTab) => void;
  badges?: Partial<Record<IncidentTab, { n: number; alert?: boolean } | null>>;
}) {
  return <div role="tablist" aria-label="חלקי הטיפול באירוע" className="flex flex-wrap gap-1 sm:w-fit sm:flex-nowrap sm:rounded-xl sm:bg-sunken sm:p-1">
    {incidentTabs.map((value) => {
      const active = value === tab;
      const badge = badges?.[value];
      return <button key={value} type="button" role="tab" id={`tab-${value}`} aria-selected={active} aria-controls={`panel-${value}`}
        onClick={() => select(value)} className={clsx("inline-flex h-10 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs transition-colors sm:flex-none sm:shrink-0 sm:gap-2 sm:px-4 sm:text-sm",
          active ? "bg-surface font-semibold text-ink shadow-[0_1px_3px_rgb(38_51_45/0.12)]" : "text-ink-2 hover:text-ink")}>
        {labels[value]}
        {badge && <span className={clsx("min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold tabular-nums",
          badge.alert ? "bg-risk-high text-white" : "bg-line text-ink-2")}><bdi>{badge.n}</bdi></span>}
      </button>;
    })}
  </div>;
}
