/**
 * Report processing pipeline. OWNER: Team C (correlation, risk, contradictions, predictions).
 * Foundation stub: every report opens its own incident, scored from the reported severity only.
 */
import type { Incident, Report } from "@ccc/shared";
import { db, must } from "../core/db.ts";
import { addTimeline } from "../core/timeline.ts";
import { onIncidentCreated } from "../handling/hooks.ts";

/** Middle of each level's band (see riskLevel), so every choice is shown as the level that was chosen. */
const SEVERITY_SCORE: Record<number, number> = { 1: 10, 2: 30, 3: 50, 4: 70, 5: 90 };
export const scoreFromReportedSeverity = (severity: number): number => SEVERITY_SCORE[severity] ?? 50;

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
        risk_score: scoreFromReportedSeverity(report.reported_severity),
        risk_breakdown: { note_he: "ציון זמני לפי החומרה המדווחת בלבד" },
      })
      .select()
      .single(),
    "processReport: create incident",
  ) as Incident;

  must(await db().from("reports").update({ incident_id: incident.id }).eq("city_id", cityId).eq("id", report.id), "processReport: link report");
  await addTimeline(cityId, { kind: "INCIDENT", textHe: `נפתח אירוע: ${incident.title_he}`, incidentId: incident.id, refId: incident.id });
  await onIncidentCreated(cityId, incident);
}
