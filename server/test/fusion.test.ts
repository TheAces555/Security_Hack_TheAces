import { describe, expect, it } from "vitest";
import type { Report } from "@ccc/shared";
import { detectConflicts } from "../src/analysis/conflicts.ts";
import { matchReport } from "../src/analysis/fusion.ts";
import { fusionPolicy } from "../src/analysis/fusionPolicy.ts";
import { submissionDigest } from "../src/ingestion/registerReport.ts";
import { toReportPayload } from "../../client/src/features/status/data/live.ts";

const at = "2026-08-01T10:00:00Z";
const witness = (changes: Partial<Report> = {}): Report => ({
  id: "field", city_id: "city-a", agency_id: "agency-a", submitted_by: null, source_channel: "API", fusion_source: "agency:a",
  external_report_id: "field-1", external_event_id: null, related_incident_id: null, incident_id: "incident-1",
  occurred_at: at, observed_at: at, domain: "INFRASTRUCTURE", event_type: "POWER", attack_type: null,
  title_he: "הפסקת חשמל", description_he: "", area_name: "שכונה א׳", lat: null, lng: null, affected_asset_keys: ["power_grid"],
  reported_severity: null, reported_status: null, reported_source: null, verification_level: null, impact_unit: null, impact_value: null,
  impact_basis: null, claims: {}, confidence: .6, is_duplicate: false, seen_by_city: false, created_at: at, ...changes,
});

describe("observation precision of ordinary event form submissions", () => {
  const formReport = (id: string, status: "ACTIVE" | "RESOLVED", observedAt: string) => {
    const payload = toReportPayload({ title: "הפסקת חשמל", eventType: "POWER", attackType: "", severity: null,
      location: "שכונה א׳", occurredAt: "2026-08-01T09:00", observedAt, reportedStatus: status, reportedSource: "",
      verificationLevel: "", impactValue: "", impactUnit: "", affectedServices: ["power_grid"] });
    return witness({ id, occurred_at: payload.occurredAt ?? null, observed_at: payload.observedAt ?? null,
      reported_status: payload.reportedStatus ?? null });
  };

  it("does not use a shared start as an observation when either form leaves it blank", () => {
    const first = formReport("one", "ACTIVE", "2026-08-01T09:10");
    const second = formReport("two", "RESOLVED", "");
    expect(second.observed_at).toBeNull();
    expect(second.occurred_at).toBe(first.occurred_at);
    expect(detectConflicts(second, [first], incident.id)).toEqual([]);
    expect(detectConflicts(second, [{ ...first, observed_at: null }], incident.id)).toEqual([]);
  });

  it("flags a discrepancy at the same entered minute but makes no finding across distinct minutes", () => {
    const first = formReport("one", "ACTIVE", "2026-08-01T09:10");
    const same = formReport("two", "RESOLVED", "2026-08-01T09:10");
    expect(detectConflicts(same, [first], incident.id).map((c) => c.claimKey)).toEqual(["event.status"]);
    for (const time of ["2026-08-01T09:11", "2026-08-01T09:40"]) {
      const recovery = formReport("two", "RESOLVED", time);
      expect(detectConflicts(recovery, [first], incident.id)).toEqual([]);
      expect(detectConflicts(first, [recovery], incident.id)).toEqual([]);
    }
  });
});
const incoming = (changes: Partial<Report> = {}) => witness({ id: "call", agency_id: "agency-b", fusion_source: "agency:b",
  external_report_id: "call-1", incident_id: null, ...changes });
const incident = { id: "incident-1", city_id: "city-a" };

describe("report matching", () => {
  it("groups independent reports without treating either as a duplicate", () => {
    const result = matchReport(incoming(), [incident], [witness()]);
    expect(result.incidentId).toBe(incident.id);
    expect(result.reasons[0]).toContain("100.0%");
  });

  it("keeps similar events at different locations separate", () => {
    expect(matchReport(incoming({ area_name: "שכונה ב׳" }), [incident], [witness()]).incidentId).toBeNull();
    expect(matchReport(incoming({ lat: 31.20, lng: 34.80 }), [incident], [witness({ lat: 31.23, lng: 34.80 })]).incidentId).toBeNull();
  });

  it("rejects cross-city matches even with an identical event identifier", () => {
    const foreign = { ...incident, city_id: "city-b" };
    const report = incoming({ related_incident_id: incident.id, external_event_id: "event-1" });
    const peer = witness({ city_id: foreign.city_id, fusion_source: report.fusion_source, external_event_id: report.external_event_id });
    expect(matchReport(report, [foreign], [peer]).incidentId).toBeNull();
  });

  it("requires corroboration when information is missing, but can use two anchors without start time", () => {
    expect(matchReport(incoming({ area_name: null, occurred_at: null, affected_asset_keys: [] }), [incident], [witness()]).incidentId).toBeNull();
    expect(matchReport(incoming({ occurred_at: null }), [incident], [witness()]).incidentId).toBe(incident.id);
    expect(matchReport(incoming({ area_name: "לא ידוע" }), [incident], [witness()]).incidentId).toBe(incident.id);
  });

  it("leaves close matches for review", () => {
    const other = { ...incident, id: "incident-2" };
    const peer = witness({ id: "peer-2", incident_id: other.id });
    const decision = matchReport(incoming(), [incident, other], [peer, witness()]);
    expect(decision.incidentId).toBeNull();
    expect(decision.reasons[0]).toContain("בדיקת שיוך");
    expect(matchReport(incoming(), [other, incident], [witness(), peer])).toEqual(decision);
  });

  it("scopes external event identifiers and gives same-source mismatches precedence over resemblance", () => {
    const peer = witness({ external_event_id: "event-1" });
    const identical = incoming({ fusion_source: peer.fusion_source, external_event_id: "event-1", occurred_at: null, area_name: null, affected_asset_keys: [] });
    expect(matchReport(identical, [incident], [peer]).incidentId).toBe(incident.id);
    expect(matchReport({ ...identical, fusion_source: "agency:b" }, [incident], [peer]).incidentId).toBeNull();
    expect(matchReport(incoming({ fusion_source: peer.fusion_source, external_event_id: "event-2" }), [incident], [peer]).incidentId).toBeNull();
    expect(matchReport({ ...identical, area_name: "שכונה ב׳" }, [incident], [peer]).reasons[0]).toContain("בדיקת שיוך");
  });

  it("uses attack subtype, start windows and a higher threshold for suspected reports", () => {
    const cyber = { domain: "CYBER", event_type: "CYBER", attack_type: "כופר" } as const;
    expect(matchReport(incoming({ ...cyber, attack_type: "פישינג" }), [incident], [witness(cyber)]).incidentId).toBeNull();
    expect(matchReport(incoming({ occurred_at: "2026-08-01T15:00:00Z" }), [incident], [witness()]).incidentId).toBeNull();
    const halfServices = incoming({ affected_asset_keys: ["power_grid", "water_supply"], occurred_at: null });
    expect(matchReport(halfServices, [incident], [witness()]).incidentId).toBe(incident.id);
    expect(matchReport({ ...halfServices, verification_level: "SUSPECTED" }, [incident], [witness()]).incidentId).toBeNull();
  });
});

describe("potential contradictions", () => {
  const previous = witness({ reported_status: "ACTIVE", impact_value: 100, impact_unit: "HOUSEHOLDS", impact_basis: "שכונה א׳",
    claims: { "service.power_grid.status": "DOWN", "damage.confirmed_by_sensor": true, "service.water_supply.affected": false } });
  const update = incoming({ reported_status: "RESOLVED", impact_value: 60, impact_unit: "HOUSEHOLDS", impact_basis: "שכונה א׳",
    affected_asset_keys: ["water_supply"], claims: { "service.power_grid.status": "OK", "damage.confirmed_by_sensor": false } });

  it("identifies inconsistent contemporaneous claims and preserves both reporting sides", () => {
    const conflicts = detectConflicts(update, [previous], incident.id);
    expect(conflicts.map((c) => c.claimKey)).toEqual([
      "claim:damage.confirmed_by_sensor", "claim:service.power_grid.status", "claim:service.water_supply.affected", "event.impact", "event.status",
    ]);
    expect(conflicts.every((c) => c.peerId === previous.id)).toBe(true);
    expect(previous.claims["service.power_grid.status"]).toBe("DOWN");
  });

  it("treats later recovery as a change, regardless of submission order", () => {
    expect(detectConflicts({ ...update, observed_at: "2026-08-01T10:05:00Z" }, [previous], incident.id)).toEqual([]);
    expect(detectConflicts(previous, [{ ...update, observed_at: "2026-08-01T10:05:00Z", incident_id: incident.id }], incident.id)).toEqual([]);
  });

  it("does not compare missing observation times, incomplete measurement scopes or unknown claims", () => {
    expect(detectConflicts({ ...update, observed_at: null }, [previous], incident.id)).toEqual([]);
    const sparse = incoming({ claims: { "service.power_grid.status": "לא ידוע" }, impact_value: 0, impact_unit: "HOUSEHOLDS" });
    expect(detectConflicts(sparse, [previous], incident.id)).toEqual([]);
    expect(detectConflicts({ ...sparse, impact_basis: "אזור אחר" }, [previous], incident.id)).toEqual([]);
    expect(detectConflicts({ ...sparse, impact_basis: previous.impact_basis, impact_unit: "PEOPLE" }, [previous], incident.id)).toEqual([]);
  });

  it("uses relative impact tolerance and excludes duplicate or foreign observations", () => {
    const close = incoming({ impact_value: 95, impact_unit: "HOUSEHOLDS", impact_basis: previous.impact_basis });
    expect(detectConflicts(close, [previous], incident.id)).toEqual([]);
    expect(detectConflicts(close, [previous], incident.id, { ...fusionPolicy, impactRelativeTolerance: 0 })).toHaveLength(1);
    expect(detectConflicts(update, [{ ...previous, is_duplicate: true }, { ...previous, city_id: "city-b" }], incident.id)).toEqual([]);
  });
});

it("fingerprints reordered objects and service selections consistently while distinguishing changed facts", () => {
  const first = { affectedAssetKeys: ["water_supply", "power_grid"], claims: { a: 2, b: true } };
  const reordered = { claims: { b: true, a: 2 }, affectedAssetKeys: ["power_grid", "water_supply", "power_grid"] };
  expect(submissionDigest(first)).toBe(submissionDigest(reordered));
  expect(submissionDigest(first)).not.toBe(submissionDigest({ ...first, claims: { a: 3, b: true } }));
});
