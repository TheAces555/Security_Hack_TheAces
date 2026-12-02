import type { IncidentCriteriaResponse } from "@ccc/shared";
import { db, must } from "../core/db.ts";
import { notFound } from "../core/errors.ts";
import { assessCascade, type CascadeInput, type CascadeIncident, type CascadeReport } from "./cascade.ts";
import { assessTemporalRisk, type TemporalIncident, type TemporalReport } from "./temporalRisk.ts";

interface CriteriaSnapshot extends Omit<CascadeInput, "incident" | "reports" | "asOf"> {
  incident: (TemporalIncident & CascadeIncident) | null;
  reports: Array<TemporalReport & CascadeReport>;
}

export async function getIncidentCriteria(cityId: string, incidentId: string, asOf: Date): Promise<IncidentCriteriaResponse> {
  const evaluatedAt = asOf.toISOString();
  const snapshot = must(await db().rpc("get_incident_criteria_snapshot", { p_city: cityId, p_incident: incidentId, p_as_of: evaluatedAt }),
    "assessment: load incident criteria") as CriteriaSnapshot;
  const { incident, reports } = snapshot;
  if (!incident || incident.city_id !== cityId || incident.id !== incidentId) throw notFound("האירוע לא נמצא בעיר הזו");
  return {
    incidentId, asOf: evaluatedAt,
    temporal: assessTemporalRisk(incident, reports, asOf),
    cascade: assessCascade({ ...snapshot, incident, asOf }),
  };
}
