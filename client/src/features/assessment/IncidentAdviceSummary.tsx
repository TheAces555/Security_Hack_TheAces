import { Link } from "react-router";
import type { SyntheticIncidentAdviceSummary } from "@ccc/shared";
import { syntheticIncidentPath } from "../../app/nav.ts";
import { EmptyState, Panel } from "../../app/ui.tsx";
import { formatDateTime, Num } from "../../lib/format.tsx";
import { useIncidentAdviceResults } from "./useIncidentAdviceResults.ts";

export function IncidentAdviceSummary() {
  const { data, failed } = useIncidentAdviceResults<SyntheticIncidentAdviceSummary[]>("/assessment/incident-ai");
  return <Panel title="אירועים עם המלצות שמורות">
    {failed && <p role="alert" className="p-4 text-sm text-risk-high">לא ניתן לעדכן כרגע את תקציר ההמלצות.</p>}
    {!data && !failed && <EmptyState>טוען תקציר…</EmptyState>}
    {data?.length === 0 && <EmptyState>אין המלצות שמורות בארכיון.</EmptyState>}
    {data && <ol className="divide-y divide-line">
      {data.map((item) => <li key={item.incidentId} className="space-y-1 px-4 py-3 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Link to={syntheticIncidentPath(item.incidentId, "ai")} className="font-semibold text-ink underline-offset-4 hover:underline">
            {item.rank !== null && <Num className="me-1.5 text-ink-3">{item.rank}.</Num>}{item.titleHe}
          </Link>
        </div>
        {item.firstAction && <p className="text-ink-2">{item.firstAction}</p>}
        {item.generatedAt && <p className="text-xs text-ink-3"><Num>{formatDateTime(item.generatedAt)}</Num> · <Num>{item.count}</Num> המלצות</p>}
      </li>)}
    </ol>}
  </Panel>;
}
