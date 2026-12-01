/**
 * Report processing pipeline. OWNER: Team C.
 * Correlates a new report into an existing open incident when it looks like the same real-world
 * event (same domain, within a recency window, and either a shared affected asset or the same
 * reported area), otherwise opens a new incident. When it merges into an existing incident, also
 * checks the incident's other reports for a conflicting claim and records a Contradiction.
 */
import type { Domain, Incident, Report } from "@ccc/shared";
import { db, must } from "../core/db.ts";
import { addTimeline } from "../core/timeline.ts";
import { onIncidentCreated, onIncidentDomainsChanged } from "../handling/hooks.ts";

/** Middle of each level's band (see riskLevel), so every choice is shown as the level that was chosen. */
const SEVERITY_SCORE: Record<number, number> = { 1: 10, 2: 30, 3: 50, 4: 70, 5: 90 };
export const scoreFromReportedSeverity = (severity: number): number => SEVERITY_SCORE[severity] ?? 50;

/** A second independent report about the same incident is itself corroborating signal. */
const CORROBORATION_BONUS = 5;
/** Don't silently fold a new report into an incident that's gone quiet for a long while. */
const CORRELATION_WINDOW_MS = 6 * 60 * 60 * 1000;

export async function processReport(cityId: string, reportId: string): Promise<void> {
  const report = must(
    await db().from("reports").select("*").eq("city_id", cityId).eq("id", reportId).single(),
    "processReport: load report",
  ) as Report;
  if (report.incident_id) return;

  const openIncidents = must(
    await db().from("incidents").select("*").eq("city_id", cityId).neq("status", "RESOLVED"),
    "processReport: load open incidents",
  ) as Incident[];

  const match = await findMatch(cityId, report, openIncidents);

  if (match) {
    const incident = await mergeIntoIncident(cityId, report, match);
    must(await db().from("reports").update({ incident_id: incident.id }).eq("city_id", cityId).eq("id", report.id), "processReport: link report");
    await addTimeline(cityId, { kind: "REPORT", textHe: `דיווח נוסף צורף לאירוע: ${incident.title_he}`, incidentId: incident.id, refId: report.id });
    await detectContradictions(cityId, incident, report);
    return;
  }

  const incident = must(
    await db()
      .from("incidents")
      .insert({
        city_id: cityId,
        title_he: report.title_he,
        domains: [report.domain],
        affected_service_keys: report.affected_asset_keys,
        risk_score: scoreFromReportedSeverity(report.reported_severity),
        risk_breakdown: { note_he: "ציון ראשוני לפי החומרה המדווחת בלבד" },
        correlation_reasons: ["אירוע חדש: לא נמצא אירוע פתוח תואם"],
      })
      .select()
      .single(),
    "processReport: create incident",
  ) as Incident;

  must(await db().from("reports").update({ incident_id: incident.id }).eq("city_id", cityId).eq("id", report.id), "processReport: link report");
  await addTimeline(cityId, { kind: "INCIDENT", textHe: `נפתח אירוע: ${incident.title_he}`, incidentId: incident.id, refId: incident.id });
  await onIncidentCreated(cityId, incident);
}

/** Same domain, within the recency window, and either a shared affected asset or the same reported area. */
async function findMatch(cityId: string, report: Report, candidates: Incident[]): Promise<Incident | null> {
  const recent = candidates.filter((i) => Date.now() - Date.parse(i.updated_at) <= CORRELATION_WINDOW_MS && i.domains.includes(report.domain));
  if (!recent.length) return null;

  const bySharedAsset = recent.find((i) => report.affected_asset_keys.some((k) => i.affected_service_keys.includes(k)));
  if (bySharedAsset) return bySharedAsset;

  const area = report.area_name?.trim().toLowerCase();
  if (!area) return null;

  const linkedAreas = must(
    await db()
      .from("reports")
      .select("incident_id, area_name")
      .eq("city_id", cityId)
      .in("incident_id", recent.map((i) => i.id)),
    "findMatch: load incident areas",
  ) as { incident_id: string | null; area_name: string | null }[];
  const matchId = linkedAreas.find((r) => r.area_name?.trim().toLowerCase() === area)?.incident_id;
  return recent.find((i) => i.id === matchId) ?? null;
}

async function mergeIntoIncident(cityId: string, report: Report, incident: Incident): Promise<Incident> {
  const domains: Domain[] = incident.domains.includes(report.domain) ? incident.domains : [...incident.domains, report.domain];
  const affected_service_keys = Array.from(new Set([...incident.affected_service_keys, ...report.affected_asset_keys]));
  const risk_score = Math.min(100, Math.max(incident.risk_score, scoreFromReportedSeverity(report.reported_severity)) + CORROBORATION_BONUS);
  const correlation_reasons = [
    ...incident.correlation_reasons,
    `דיווח נוסף (${report.source_channel}) על אותו ${report.affected_asset_keys.length ? "נכס" : "אזור"} ותחום`,
  ].slice(-10);

  const updated = must(
    await db()
      .from("incidents")
      .update({ domains, affected_service_keys, risk_score, trend: "ESCALATING", correlation_reasons })
      .eq("city_id", cityId)
      .eq("id", incident.id)
      .select()
      .single(),
    "mergeIntoIncident: update incident",
  ) as Incident;

  if (!incident.domains.includes(report.domain)) await onIncidentDomainsChanged(cityId, updated, domains);
  return updated;
}

/** Flags a conflict when this report's claims disagree with another report already on the incident. */
async function detectContradictions(cityId: string, incident: Incident, report: Report): Promise<void> {
  const claimKeys = Object.keys(report.claims ?? {});
  if (!claimKeys.length) return;

  const others = must(
    await db().from("reports").select("*").eq("city_id", cityId).eq("incident_id", incident.id).neq("id", report.id),
    "detectContradictions: load other reports",
  ) as Report[];

  for (const key of claimKeys) {
    const mine = report.claims[key];
    const conflicting = others.find((o) => key in (o.claims ?? {}) && o.claims[key] !== mine);
    if (!conflicting) continue;

    const { data: existing } = await db()
      .from("contradictions")
      .select("id")
      .eq("city_id", cityId)
      .eq("incident_id", incident.id)
      .eq("claim_key", key)
      .eq("resolved", false)
      .maybeSingle();
    if (existing) continue;

    must(
      await db()
        .from("contradictions")
        .insert({
          city_id: cityId,
          incident_id: incident.id,
          report_a: conflicting.id,
          report_b: report.id,
          claim_key: key,
          description_he: `דיווח אחד טוען "${key}: ${conflicting.claims[key]}" ואחר טוען "${key}: ${mine}". נדרש אימות.`,
        }),
      "detectContradictions: insert contradiction",
    );
    await addTimeline(cityId, { kind: "ALERT", textHe: `זוהתה סתירה בדיווחים על האירוע: ${incident.title_he}`, incidentId: incident.id });
  }
}
