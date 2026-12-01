import { describe, expect, it } from "vitest";
import type { Incident, Report } from "@ccc/shared";
import { criticalAlerts, newIncidentHeading } from "../../client/src/features/status/notifications/critical.ts";
import { resolvePending } from "../../client/src/features/status/notifications/detect.ts";

const inc = (id: string, risk_score: number, status: Incident["status"] = "OPEN", domains: Incident["domains"] = ["CYBER"]) =>
  ({ id, risk_score, status, domains, title_he: id, created_at: "2026-12-01T10:00:00Z", affected_service_keys: [] }) as unknown as Incident;
const rep = (id: string, incident_id: string, seen_by_city = false, source_channel: Report["source_channel"] = "API") =>
  ({ id, incident_id, seen_by_city, source_channel, is_duplicate: false, title_he: id, reported_severity: 5 }) as unknown as Report;

describe("critical alerts", () => {
  const incidents = [inc("crit", 90), inc("high", 70), inc("done", 95, "RESOLVED"), inc("seen", 90), inc("manual", 90), inc("worse", 100), inc("update", 85)];
  const reports = [rep("r1", "crit"), rep("r2", "high"), rep("r3", "done"), rep("r4", "seen", true), rep("r5", "manual", false, "MANUAL"), rep("r6", "worse", false, "PORTAL"), rep("r7a", "update", true), rep("r7b", "update")];

  it("keeps open critical incidents with unseen external reports, worst first", () => {
    expect(criticalAlerts(incidents, reports).map((a) => [a.incident.id, a.isNew])).toEqual([["worse", true], ["crit", true], ["update", false]]);
  });

  it("closes once the reports are seen", () => {
    expect(criticalAlerts(incidents, reports.map((r) => ({ ...r, seen_by_city: true })))).toEqual([]);
  });

  it("does not also show a banner for a critical incident, but does for others", () => {
    const banners = resolvePending({ incidents, reports }, ["crit", "high"], ["r1", "r2"]);
    expect(banners.map((b) => [b.incidentId, b.heading])).toEqual([["high", "התקבל אירוע סייבר חדש"]]);
  });

  it("names the domain only for cyber", () => {
    expect(newIncidentHeading(inc("x", 1, "OPEN", ["SECURITY"]))).toBe("התקבל אירוע חדש");
  });
});
