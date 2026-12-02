import { useEffect, useState } from "react";
import type { CityResourceAllocation, ResourceShortage } from "@ccc/shared";
import { watchAssessmentInputs } from "./assessmentUpdates.ts";
import { useCityStore } from "./store.ts";
import { api } from "../lib/api.ts";

export const allocationShortageText: Record<ResourceShortage["reason"], string> = {
  no_compatible_resource: "אין במלאי משאב מסוג מתאים",
  unavailable_or_at_capacity: "המשאבים המתאימים אינם זמינים או שקיבולתם תפוסה",
  resource_data_missing: "חסרים נתוני זמינות או קיבולת למשאב מתאים",
};

export function useCityAllocation(enabled = true) {
  const cityId = useCityStore((state) => enabled ? state.city?.id : undefined);
  const [result, setResult] = useState<{ cityId: string; data: CityResourceAllocation | null; error: string | null }>();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!cityId) return;
    let cancelled = false;
    const stop = watchAssessmentInputs(async () => {
      try {
        const data = await api.get<CityResourceAllocation>("/assessment/resource-allocation");
        if (!cancelled) setResult({ cityId, data, error: null });
      } catch (error) {
        if (!cancelled) setResult({ cityId, data: null, error: error instanceof Error ? error.message : "טעינת תוכנית ההקצאה נכשלה" });
      }
    }, true);
    return () => {
      cancelled = true;
      stop();
    };
  }, [cityId, revision]);

  return {
    data: result?.cityId === cityId ? result?.data ?? null : null,
    error: result?.cityId === cityId ? result?.error ?? null : null,
    refresh: () => setRevision((value) => value + 1),
  };
}
