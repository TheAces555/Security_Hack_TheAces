/**
 * Report processing pipeline. OWNER: Team C (correlation, risk, contradictions, predictions).
 * Foundation stub: every report opens its own incident with risk = reported_severity × 20.
 */
import type { Incident, Report } from "@ccc/shared";
import { db, must } from "../core/db.ts";
import { addTimeline } from "../core/timeline.ts";
import { onIncidentCreated } from "../handling/hooks.ts";

export async function processReport(cityId: string, reportId: string): Promise<void> {
  const report = must(
    await db().from("reports").select("*").eq("city_id", cityId).eq("id", reportId).single(),
    "processReport: load report",
  ) as Report;
  if (report.incident_id) return;

  const incident = must(
    await db()
      .from("incidents")
      .insert({
        city_id: cityId,
        title_he: report.title_he,
        domains: [report.domain],
        affected_service_keys: report.affected_asset_keys,
        risk_score: Math.min(100, report.reported_severity * 20),
        risk_breakdown: { note_he: "ציון זמני: חומרה מדווחת × 20" },
      })
      .select()
      .single(),
    "processReport: create incident",
  ) as Incident;

  must(await db().from("reports").update({ incident_id: incident.id }).eq("city_id", cityId).eq("id", report.id), "processReport: link report");
  await addTimeline(cityId, { kind: "INCIDENT", textHe: `נפתח אירוע: ${incident.title_he}`, incidentId: incident.id, refId: incident.id });
  await onIncidentCreated(cityId, incident);
}
