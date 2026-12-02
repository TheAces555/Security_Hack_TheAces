import { describe, expect, it } from "vitest";
import { assessCityRisk, type CityMcdmInput, type RiskIncident } from "../src/analysis/mcdm.ts";
import type { CascadeNode, VerifiedServiceObservation } from "../src/analysis/cascade.ts";
import type { RiskReport } from "../src/analysis/mcdmCriteria.ts";
import { riskPolicy } from "../src/analysis/riskPolicy.ts";

const start = Date.parse("2026-08-01T10:00:00Z");
const at = (minutes: number) => new Date(start + minutes * 60_000);
const incident = (id: string, changes: Partial<RiskIncident> = {}): RiskIncident => ({
  id, city_id: "city-a", title_he: id, domains: ["INFRASTRUCTURE"], status: "OPEN", resolved_at: null,
  affected_service_keys: [], ...changes,
});
const report = (incidentId: string, service: string, changes: Partial<RiskReport> = {}): RiskReport => ({
  id: `report-${incidentId}`, city_id: "city-a", incident_id: incidentId, event_type: "POWER", domain: "INFRASTRUCTURE",
  occurred_at: at(0).toISOString(), created_at: at(0).toISOString(), observed_at: null, is_duplicate: false,
  affected_asset_keys: [service], claims: {}, reported_severity: 4, impact_value: 20, impact_unit: "PERCENT", impact_basis: null, ...changes,
});
const node = (key: string, criticality: CascadeNode["criticality"], depends_on: string[] = []): CascadeNode => ({
  city_id: "city-a", key, criticality, depends_on, backup_type: null, backup_minutes_remaining: null,
});
const graph = [node("power", 5), node("a_mid", 2, ["power"]), node("a_leaf", 5, ["a_mid"]),
  node("water", 3), node("b_mid", 2, ["water"]), node("b_leaf", 5, ["b_mid"])];
const snapshot = (overrides: Partial<CityMcdmInput> = {}): CityMcdmInput => ({
  cityId: "city-a", asOf: at(60), incidents: [incident("a")], reports: [report("a", "power")],
  nodes: graph, catalogueKeys: graph.map((service) => service.key), observations: [], ...overrides,
});
const assessed = (overrides: Partial<CityMcdmInput> = {}) => assessCityRisk(snapshot(overrides)).active[0]!;

describe("weighted-sum assessment", () => {
  it("normalises all factors and matches a fully worked weighted sum for one critical service", () => {
    const result = assessed();
    expect(result).toMatchObject({ assessment: "complete", score: 62.5, estimate: 62.5, coveragePercent: 100,
      range: { min: 62.5, max: 62.5 }, band: "high", reportedSeverity: 4, rank: 1 });
    expect(result.criteria.map(({ key, value, weightedPoints, estimatePoints }) => [key, value, weightedPoints, estimatePoints])).toEqual([
      ["criticality", 100, 30, 30], ["extent", 20, 5, 5], ["urgency", 75, 15, 15], ["time", 50, 7.5, 7.5], ["cascade", 50, 5, 5],
    ]);
  });

  it("returns the temporal and cascade evidence from the same evaluation as the ranking", () => {
    const evaluation = assessCityRisk(snapshot());
    expect(evaluation.incidentCriteria).toHaveLength(1);
    expect(evaluation.incidentCriteria[0]).toMatchObject({ incidentId: "a", asOf: evaluation.asOf,
      temporal: { score: 50, elapsedMinutes: 60 }, cascade: { possibleServiceCount: 2, farthestHop: 2 } });
    expect(evaluation.incidentCriteria[0]?.cascade.possible.map(({ path }) => path)).toEqual([
      ["power", "a_mid"], ["power", "a_mid", "a_leaf"],
    ]);
    expect(evaluation.active[0]?.criteria.find(({ key }) => key === "time")?.value).toBe(evaluation.incidentCriteria[0]?.temporal.score);
  });

  it("reports a distinct partial estimate, weighted coverage, unknown values, and a full-risk range", () => {
    const result = assessed({
      catalogueKeys: [...graph.map((service) => service.key), "missing"],
      reports: [report("a", "power", { occurred_at: null, reported_severity: 3, impact_value: 40, impact_unit: "PEOPLE" })],
    });
    expect(result).toMatchObject({ assessment: "partial", score: 80, estimate: 80, coveragePercent: 50, range: { min: 40, max: 90 } });
    expect(result.criteria.map((criterion) => criterion.value)).toEqual([100, null, 50, null, null]);
    expect(result.criteria.map((criterion) => criterion.estimatePoints)).toEqual([60, null, 20, null, null]);
  });

  it("keeps insufficient evidence out of the active ranking even when the provisional estimate is high", () => {
    expect(assessed({ nodes: [], reports: [report("a", "power", { occurred_at: null, impact_value: null, reported_severity: 5 })] }))
      .toMatchObject({ assessment: "insufficient", estimate: 100, score: null, band: null, rank: null, coveragePercent: 20, range: { min: 20, max: 100 } });
    expect(assessed({ reports: [], nodes: [] })).toMatchObject({ assessment: "insufficient", estimate: null,
      score: null, coveragePercent: 0, range: { min: 0, max: 100 }, rank: null });
  });

  it("uses a documented same-unit denominator and distinguishes zero impact from an unknown count", () => {
    const absolute = report("a", "power", { impact_value: 0, impact_unit: "HOUSEHOLDS", impact_basis: "שכונה א׳", claims: { "impact.basis_total": 800 } });
    expect(assessed({ reports: [absolute] }).criteria.find((criterion) => criterion.key === "extent")).toMatchObject({ value: 0, weightedPoints: 0 });
    const counts = [absolute, { ...absolute, id: "second", impact_value: 200 }, { ...absolute, id: "third", impact_value: 100 }];
    expect(assessed({ reports: counts }).criteria.find((criterion) => criterion.key === "extent")?.value).toBe(25);
    for (const incomplete of [{ ...absolute, impact_basis: null }, { ...absolute, claims: {} }, { ...absolute, impact_value: 900 }]) {
      expect(assessed({ reports: [incomplete] }).criteria.find((criterion) => criterion.key === "extent")?.value).toBeNull();
    }
  });

  it("counts services only in their distinct impact classes and never sums duplicate direct criticality", () => {
    const verification: VerifiedServiceObservation = { id: "check", city_id: "city-a", incident_id: "a", service_key: "a_mid",
      observed_service_status: "DOWN", ts: at(15).toISOString(), created_at: at(15).toISOString() };
    const result = assessed({ reports: [report("a", "water", { affected_asset_keys: ["water", "a_mid", "a_mid"] })], observations: [verification] });
    expect(result.impacts).toEqual({ reported: ["water"], verified: ["a_mid"], possible: ["a_leaf", "b_leaf", "b_mid"] });
    expect(result.criteria.find((criterion) => criterion.key === "criticality")?.value).toBe(60);
    expect(result.criteria.find((criterion) => criterion.key === "cascade")?.value).toBe(100);
  });

  it("uses zero for a completed graph search with no additional impact and null for a missing graph", () => {
    expect(assessed({ nodes: [node("power", 5)], catalogueKeys: ["power"] }).criteria.find((criterion) => criterion.key === "cascade")?.value).toBe(0);
    expect(assessed({ nodes: [], catalogueKeys: ["power"] }).criteria.find((criterion) => criterion.key === "cascade")?.value).toBeNull();
  });
});

describe("city priorities and sensitivity", () => {
  it("breaks equal scores by incident ID and never uses rounded scores when prioritising", () => {
    const incidents = [incident("z"), incident("a")];
    const reports = [report("z", "power"), report("a", "power")];
    const tied = assessCityRisk(snapshot({ incidents, reports })).active;
    expect(tied.map(({ incidentId, rank }) => [incidentId, rank])).toEqual([["a", 1], ["z", 2]]);
    const close = assessCityRisk(snapshot({ incidents, reports: [report("z", "power", { impact_value: 20.001 }), reports[1]!] })).active;
    expect(close.map(({ incidentId }) => incidentId)).toEqual(["z", "a"]);
    expect(close[0]!.score!.toFixed(2)).toBe(close[1]!.score!.toFixed(2));
  });

  it("changes priority as the shared evaluation time advances without any report updates", () => {
    const current = snapshot({ incidents: [incident("fire"), incident("power")], reports: [
      report("fire", "power", { event_type: "FIRE", impact_value: 40 }), report("power", "power", { impact_value: 60 }),
    ] });
    expect(assessCityRisk({ ...current, asOf: at(0) }).active.map(({ incidentId }) => incidentId)).toEqual(["power", "fire"]);
    expect(assessCityRisk({ ...current, asOf: at(45) }).active.map(({ incidentId }) => incidentId)).toEqual(["fire", "power"]);
  });

  it("compares the baseline and extent-heavy weight profiles against the identical snapshot", () => {
    const result = assessCityRisk(snapshot({ incidents: [incident("a"), incident("b")], reports: [
      report("a", "power"), report("b", "water", { impact_value: 70, reported_severity: 3 }),
    ] }));
    expect(result.sensitivity.changes).toEqual([
      { incidentId: "a", baselineRank: 1, baselineScore: 62.5, alternativeRank: 2, alternativeScore: 54.5 },
      { incidentId: "b", baselineRank: 2, baselineScore: 58, alternativeRank: 1, alternativeScore: 59 },
    ]);
  });

  it("re-evaluates coverage under alternative weights and accepts valid fractional calibration", () => {
    const input = snapshot({ catalogueKeys: [...graph.map((service) => service.key), "missing"],
      reports: [report("a", "power", { occurred_at: null, impact_value: null })] });
    expect(assessCityRisk(input).sensitivity.changes[0]).toMatchObject({ baselineRank: 1, alternativeRank: null, alternativeScore: null });
    const weights = { ...riskPolicy.weights, criticality: 29.5, extent: 25.5 };
    expect(assessCityRisk(snapshot(), { ...riskPolicy, weights }).active[0]).toMatchObject({ assessment: "complete", coveragePercent: 100, score: 62.1 });
  });

  it("excludes closed incidents from active rank and scopes incidents, reports, nodes and observations to the city", () => {
    const foreign: VerifiedServiceObservation = { id: "external", city_id: "city-b", incident_id: "a", service_key: "water",
      observed_service_status: "DOWN", ts: at(0).toISOString(), created_at: at(0).toISOString() };
    const result = assessCityRisk(snapshot({
      incidents: [incident("a"), incident("closed", { status: "RESOLVED", resolved_at: at(55).toISOString() }), incident("foreign", { city_id: "city-b" })],
      reports: [report("a", "power"), report("a", "water", { city_id: "city-b", reported_severity: 5 }), report("closed", "power")],
      nodes: [...graph, { ...node("power", 1), city_id: "city-b" }], observations: [foreign],
    }));
    expect(result.active).toMatchObject([{ incidentId: "a", rank: 1, score: 62.5, reportedSeverity: 4, impacts: { reported: ["power"], verified: [] } }]);
    expect(result.closed).toMatchObject([{ incidentId: "closed", rank: null }]);
    expect(result.sensitivity.changes.map((change) => change.incidentId)).toEqual(["a"]);
  });
});
