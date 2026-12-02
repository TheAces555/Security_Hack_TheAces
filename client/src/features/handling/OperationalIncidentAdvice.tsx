import { useState } from "react";
import type { SyntheticIncidentAdvice } from "@ccc/shared";
import { useAuth } from "../../app/auth.ts";
import { EmptyState, Panel } from "../../app/ui.tsx";
import { api, ApiError } from "../../lib/api.ts";
import { useIncidentAdviceResults } from "../assessment/useIncidentAdviceResults.ts";
import { IncidentRecommendationsPanel } from "./IncidentRecommendationsPanel.tsx";

export function OperationalIncidentAdvice({ incidentId }: { incidentId: string }) {
  const path = `/incidents/${incidentId}/ai-recommendations`;
  const { data, failed, errorCode, refresh } = useIncidentAdviceResults<SyntheticIncidentAdvice>(path);
  const role = useAuth((state) => state.me?.profile.role);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function approve(briefingId: string, candidateId: string) {
    if (working) return;
    setWorking(true);
    setError(null);
    try {
      await api.post(`${path}/decision`, { briefingId, candidateId });
    } catch (failure) {
      setError(failure instanceof ApiError && failure.code === "AI_BRIEFING_STALE"
        ? "ההמלצה אינה מעודכנת. האישור לא נרשם." : "לא ניתן לשמור את האישור כרגע.");
    } finally {
      refresh();
      setWorking(false);
    }
  }

  if (!data) return <Panel title="המלצות AI"><EmptyState>
    {errorCode === "AI_QUEUE_NOT_INSTALLED" ? "תור ההמלצות ממתין להתקנת מיגרציה 015."
      : failed ? "לא ניתן לטעון את ההמלצות לאירוע." : "טוען המלצות…"}
  </EmptyState></Panel>;
  return <div className="space-y-3">
    {error && <p role="alert" className="text-sm text-risk-high">{error}</p>}
    <IncidentRecommendationsPanel data={data} failed={failed} canReview={role === "city_commander" || role === "admin"}
      working={working} approve={(briefingId, candidateId) => void approve(briefingId, candidateId)} />
  </div>;
}
