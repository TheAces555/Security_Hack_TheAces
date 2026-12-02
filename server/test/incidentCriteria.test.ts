import { describe, expect, it } from "vitest";
import { assessCascade, type CascadeInput, type CascadeNode, type CascadeReport, type VerifiedServiceObservation } from "../src/analysis/cascade.ts";
import { assessTemporalRisk, temporalPolicy, type TemporalIncident, type TemporalReport } from "../src/analysis/temporalRisk.ts";

const origin = Date.parse("2026-08-01T10:00:00Z");
const at = (minutes: number) => new Date(origin + minutes * 60_000);
const stamp = (minutes: number) => at(minutes).toISOString();
const incident: TemporalIncident & CascadeInput["incident"] = {
  id: "event", city_id: "city-a", status: "OPEN", domains: ["INFRASTRUCTURE"], resolved_at: null, affected_service_keys: [],
};
const report = (changes: Partial<TemporalReport & CascadeReport> = {}): TemporalReport & CascadeReport => ({
  id: "report", city_id: incident.city_id, incident_id: incident.id, event_type: "POWER", domain: "INFRASTRUCTURE",
  occurred_at: stamp(0), observed_at: null, created_at: stamp(10), is_duplicate: false, affected_asset_keys: ["power"], claims: {}, ...changes,
});

describe("temporal risk", () => {
  it("starts at zero, increases with elapsed time, and saturates without a new report", () => {
    const snapshot = [report()];
    expect(assessTemporalRisk(incident, snapshot, at(0))).toMatchObject({ elapsedMinutes: 0, score: 0 });
    expect(assessTemporalRisk(incident, snapshot, at(30))).toMatchObject({ startedAt: stamp(0), firstReceivedAt: stamp(10), elapsedMinutes: 30, score: 25 });
    expect(assessTemporalRisk(incident, snapshot, at(60)).score).toBe(50);
    expect(assessTemporalRisk(incident, snapshot, at(300))).toMatchObject({ elapsedMinutes: 300, score: 100 });
    expect(assessTemporalRisk(incident, snapshot, at(60))).toEqual(assessTemporalRisk(incident, snapshot, at(60)));
  });

  it("applies the event horizon and the four municipal handling states separately", () => {
    expect(assessTemporalRisk(incident, [report({ event_type: "FIRE" })], at(30)).score).toBeCloseTo(66.6667, 4);
    expect(assessTemporalRisk({ ...incident, status: "IN_TREATMENT" }, [report()], at(120)).score).toBe(75);
    expect(assessTemporalRisk({ ...incident, status: "CONTAINED" }, [report()], at(120)).score).toBe(25);
    const closed = { ...incident, status: "RESOLVED", resolved_at: stamp(45) } as const;
    expect(assessTemporalRisk(closed, [report()], at(120))).toMatchObject({ score: 0, elapsedMinutes: 45, resolvedAt: stamp(45) });
    expect(assessTemporalRisk(closed, [report()], at(240)).elapsedMinutes).toBe(45);
  });

  it("preserves a known receipt without substituting it for an unknown start", () => {
    expect(assessTemporalRisk(incident, [report({ occurred_at: null })], at(100))).toMatchObject({
      issue: "missing_start", startedAt: null, elapsedMinutes: null, score: null, firstReceivedAt: stamp(10),
    });
  });

  it("distinguishes future and malformed times and contradictory resolution times", () => {
    expect(assessTemporalRisk(incident, [report({ occurred_at: stamp(61) })], at(60))).toMatchObject({ issue: "future_start", score: null });
    expect(assessTemporalRisk(incident, [report({ occurred_at: "invalid" })], at(60))).toMatchObject({ issue: "invalid_start", score: null });
    expect(assessTemporalRisk({ ...incident, status: "RESOLVED", resolved_at: stamp(-1) }, [report()], at(60)).issue).toBe("invalid_resolution");
    expect(assessTemporalRisk({ ...incident, status: "RESOLVED", resolved_at: stamp(61) }, [report()], at(60)).issue).toBe("future_resolution");
    expect(assessTemporalRisk({ ...incident, status: "RESOLVED" }, [report()], at(60)).issue).toBe("missing_resolution");
    expect(() => assessTemporalRisk(incident, [], new Date(NaN))).toThrow("asOf");
  });

  it("uses only eligible city and incident reports and supports calibration", () => {
    const snapshot = [report({ id: "early", occurred_at: stamp(1), created_at: stamp(15) }), report({ occurred_at: stamp(6) }),
      report({ city_id: "city-b", occurred_at: stamp(-90) }), report({ incident_id: "other", occurred_at: stamp(-90) }), report({ is_duplicate: true, occurred_at: stamp(-90) })];
    const policy = { ...temporalPolicy, horizonMinutes: { ...temporalPolicy.horizonMinutes, POWER: 60 } };
    expect(assessTemporalRisk(incident, snapshot, at(31), policy)).toMatchObject({ startedAt: stamp(1), startReportId: "early", firstReceivedAt: stamp(10), score: 50 });
    expect(assessTemporalRisk(incident, snapshot.toReversed(), at(31), policy)).toEqual(assessTemporalRisk(incident, snapshot, at(31), policy));
  });
});

const node = (key: string, depends_on: string[] = [], changes: Partial<CascadeNode> = {}): CascadeNode => ({
  city_id: incident.city_id, key, depends_on, criticality: 5, backup_type: null, backup_minutes_remaining: null, ...changes,
});
const observation = (service_key: string, changes: Partial<VerifiedServiceObservation> = {}): VerifiedServiceObservation => ({
  id: `verified-${service_key}`, city_id: incident.city_id, incident_id: incident.id, service_key, observed_service_status: "DOWN",
  ts: stamp(15), created_at: stamp(15), ...changes,
});
const cascade = (nodes: CascadeNode[], extras: Partial<CascadeInput> = {}) => assessCascade({
  incident, nodes, catalogueKeys: [], reports: [report()], observations: [], asOf: at(30), ...extras,
});

describe("cascade analysis", () => {
  it("distinguishes complete topology with no cascade from missing topology or source", () => {
    expect(cascade([node("power"), node("water")])).toMatchObject({ coverage: "complete", possible: [], possibleServiceCount: 0, farthestHop: 0 });
    expect(cascade([])).toMatchObject({ coverage: "missing", possible: [], possibleServiceCount: null, unknownSourceKeys: ["power"] });
    expect(cascade([node("power")], { reports: [] })).toMatchObject({ coverage: "complete", possibleServiceCount: null });
  });

  it("follows prerequisites to their dependents, preserving path, distance and backup documentation", () => {
    const nodes = [node("power"), node("network", ["power"], { backup_type: "UPS", backup_minutes_remaining: 60 }), node("water", ["network"])];
    const result = cascade(nodes);
    expect(result.possible.map(({ serviceKey, distance, path }) => ({ serviceKey, distance, path }))).toEqual([
      { serviceKey: "network", distance: 1, path: ["power", "network"] },
      { serviceKey: "water", distance: 2, path: ["power", "network", "water"] },
    ]);
    expect(result.farthestHop).toBe(2);
    expect(result.possible[1]?.backupsOnPath).toEqual([{ serviceKey: "network", type: "UPS", documentedMinutes: 60, availability: "unknown" }]);
    expect(cascade(nodes, { reports: [report({ affected_asset_keys: ["water"] })] }).possible).toEqual([]);
  });

  it("uses multiple sources and keeps one globally shortest path per possible impact", () => {
    const graph = [node("power"), node("network", ["power"]), node("other"), node("water", ["network", "other"]), node("hospital", ["water", "network"])];
    const sources = { reports: [report({ affected_asset_keys: ["power", "power", "other"] })] };
    const result = cascade(graph, sources);
    expect(result.possible).toHaveLength(3);
    expect(result.possible.find((p) => p.serviceKey === "water")).toMatchObject({ distance: 1, path: ["other", "water"] });
    expect(result.possible.find((p) => p.serviceKey === "hospital")).toMatchObject({ distance: 2, path: ["other", "water", "hospital"] });
    expect(cascade(graph.toReversed(), sources)).toEqual(result);
  });

  it("visits each node once despite cycles and multiple edges", () => {
    const result = cascade([node("power", ["water"]), node("network", ["power", "power"]), node("water", ["network", "power"])]);
    expect(result.possible.map((p) => [p.serviceKey, p.distance])).toEqual([["network", 1], ["water", 1]]);
  });

  it("preserves useful paths on partial graphs without returning the incomplete count as a criterion", () => {
    const result = cascade([node("power"), node("network", ["power", "missing"])], { catalogueKeys: ["power", "network", "water"] });
    expect(result).toMatchObject({ coverage: "partial", possibleServiceCount: null, farthestHop: null,
      missingCatalogueKeys: ["water"], missingDependencies: [{ serviceKey: "network", dependencyKey: "missing" }] });
    expect(result.possible.map((p) => p.serviceKey)).toEqual(["network"]);
  });

  it("keeps reported, explicitly verified and possible services disjoint and honours verified recovery", () => {
    const graph = [node("power"), node("water"), node("hospital", ["water"])];
    const options = { reports: [report({ claims: { "service.water.status": "DEGRADED", verified: true } })],
      observations: [observation("water"), observation("water", { id: "restored", observed_service_status: "OK", ts: stamp(40) })] };
    expect(cascade(graph, options)).toMatchObject({ reported: [{ serviceKey: "power", reportIds: ["report"] }],
      verified: [{ serviceKey: "water", status: "DOWN", reportIds: ["report"], evidenceId: "verified-water" }], possible: [{ serviceKey: "hospital" }] });
    expect(cascade(graph, { ...options, asOf: at(50) })).toMatchObject({ recoveredSourceKeys: ["water"], verified: [], possible: [] });
    const newReport = report({ id: "new-water", observed_at: stamp(45), affected_asset_keys: ["water"], claims: { verified: true } });
    expect(cascade(graph, { ...options, asOf: at(50), reports: [...options.reports, newReport] })).toMatchObject({
      recoveredSourceKeys: [], reported: [{ serviceKey: "power" }, { serviceKey: "water" }], verified: [], possible: [{ serviceKey: "hospital" }],
    });
  });

  it("ignores graph nodes, claims and verifications outside the scoped city or incident", () => {
    const result = cascade([node("power"), node("water", ["power"], { city_id: "city-b" }), node("local", ["water"])], {
      reports: [report(), report({ city_id: "city-b", affected_asset_keys: ["foreign"] }), report({ incident_id: "other", affected_asset_keys: ["unrelated"] })],
      observations: [observation("power", { city_id: "city-b" }), observation("local", { incident_id: "other" })],
    });
    expect(result).toMatchObject({ coverage: "partial", verified: [], possible: [], reported: [{ serviceKey: "power" }],
      missingDependencies: [{ serviceKey: "local", dependencyKey: "water" }] });
  });
});
