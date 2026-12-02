import { Link } from "react-router";
import type { SyntheticIncidentAdvice } from "@ccc/shared";
import { EmptyState, PageHeader } from "../../app/ui.tsx";
import { useIncidentAdviceResults } from "../assessment/useIncidentAdviceResults.ts";
import { IncidentRecommendationsPanel } from "./IncidentRecommendationsPanel.tsx";

export function SyntheticIncidentHandling({ id }: { id: string }) {
  const { data, failed } = useIncidentAdviceResults<SyntheticIncidentAdvice>(`/assessment/incident-ai/${id}`);

  return <div className="mx-auto flex max-w-6xl flex-col gap-5 p-3 sm:p-6">
    <Link to="/incident?data=demo" className="w-fit text-sm text-ink-2 underline underline-offset-4">לארכיון ההמלצות</Link>
    {data ? <>
      <PageHeader title={data.risk.titleHe} />
      <IncidentRecommendationsPanel data={data} failed={failed} canReview={false} working={false} />
    </> : <EmptyState>{failed ? "האירוע אינו זמין בארכיון." : "טוען את הארכיון…"}</EmptyState>}
  </div>;
}
