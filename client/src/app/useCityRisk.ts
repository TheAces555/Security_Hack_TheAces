import { useEffect } from "react";
import type { CityRiskEvaluation } from "@ccc/shared";
import { api } from "../lib/api.ts";
import { watchAssessmentInputs } from "./assessmentUpdates.ts";
import { emptyRisk, useCityStore } from "./store.ts";

/** One city assessment supplies the header, map, alerts and both incident screens. */
export function useCityRisk(cityId: string | undefined) {
  useEffect(() => {
    useCityStore.setState(emptyRisk);
    if (!cityId) return;

    let disposed = false;

    const stop = watchAssessmentInputs(async () => {
      try {
        const risk = await api.get<CityRiskEvaluation>("/assessment/summary");
        if (!disposed) useCityStore.setState({
          risk,
          riskByIncident: new Map([...risk.active, ...risk.closed].map((item) => [item.incidentId, item])),
          criteriaByIncident: new Map(risk.incidentCriteria.map((item) => [item.incidentId, item])),
          riskError: null,
        });
      } catch (err) {
        if (!disposed) useCityStore.setState({ riskError: err instanceof Error ? err.message : "טעינת הערכת הסיכון נכשלה" });
      }
    });
    return () => {
      disposed = true;
      stop();
    };
  }, [cityId]);
}
