import { describe, expect, it } from "vitest";
import type { Incident, IncidentRiskResult, Report } from "@ccc/shared";
import { criticalAlerts, newIncidentHeading } from "../../client/src/features/status/notifications/critical.ts";
import { collectChanges, resolvePending } from "../../client/src/features/status/notifications/detect.ts";

const inc = (id: string, risk_score: number, status: Incident["status"] = "OPEN", domains: Incident["domains"] = ["CYBER"]) =>
  ({ id, risk_score, status, domains, title_he: id, created_at: "2026-12-01T10:00:00Z", affected_service_keys: [] }) as unknown as Incident;
const rep = (id: string, incident_id: string, seen_by_city = false, source_channel: Report["source_channel"] = "API") =>
  ({ id, incident_id, seen_by_city, source_channel, is_duplicate: false, title_he: id, reported_severity: 5 }) as unknown as Report;
const assessment = (incidentId: string, score: number, band: IncidentRiskResult["band"], rank: number | null): IncidentRiskResult => ({
  incidentId, titleHe: incidentId, status: "OPEN", reportedSeverity: null, impacts: { verified: [], reported: [], possible: [] },
  criteria: [], assessment: "complete", score, estimate: score, coveragePercent: 100, range: { min: score, max: score }, band, rank,
});

describe("critical alerts", () => {
  const incidents = [inc("crit", 30), inc("high", 100), inc("done", 95, "RESOLVED"), inc("seen", 90), inc("manual", 90), inc("worse", 25), inc("update", 85), inc("legacy-only", 100)];
  const reports = [rep("r1", "crit"), rep("r2", "high"), rep("r3", "done"), rep("r4", "seen", true), rep("r5", "manual", false, "MANUAL"), rep("r6", "worse", false, "PORTAL"), rep("r7a", "update", true), rep("r7b", "update"), rep("r8", "legacy-only")];
  const riskByIncident = new Map([
    assessment("worse", 100, "critical", 1), assessment("crit", 95, "critical", 2), assessment("seen", 90, "critical", 3),
    assessment("manual", 90, "critical", 4), assessment("update", 85, "critical", 5), assessment("high", 70, "high", 6),
    assessment("done", 95, "critical", null),
  ].map((value) => [value.incidentId, value]));

  it("keeps open critical incidents with unseen external reports, worst first", () => {
    expect(criticalAlerts(incidents, reports, riskByIncident).map((a) => [a.incident.id, a.isNew])).toEqual([["worse", true], ["crit", true], ["update", false]]);
  });

  it("closes once the reports are seen", () => {
    expect(criticalAlerts(incidents, reports.map((r) => ({ ...r, seen_by_city: true })), riskByIncident)).toEqual([]);
  });

  it("does not also show a banner for a critical incident, but does for others", () => {
    const banners = resolvePending({ incidents, reports, riskByIncident }, ["crit", "high"], ["r1", "r2"]);
    expect(banners.map((b) => [b.incidentId, b.heading])).toEqual([["high", "התקבל אירוע סייבר חדש"]]);
  });

  it("names the domain only for cyber", () => {
    expect(newIncidentHeading(inc("x", 1, "OPEN", ["SECURITY"]))).toBe("התקבל אירוע חדש");
  });

  it("announces a new MCDM band even when no incident row changed", () => {
    const state = { incidents: [inc("timed", 10)], reports: [], contradictions: [] };
    const previous = new Map([["timed", assessment("timed", 59, "medium", 1)]]);
    const next = new Map([["timed", assessment("timed", 60, "high", 1)]]);
    expect(collectChanges({ ...state, riskByIncident: previous }, { ...state, riskByIncident: next }, () => false).immediate)
      .toMatchObject([{ incidentId: "timed", tone: "warning" }]);
  });
});
