import { describe, expect, it } from "vitest";
import type { CityRiskAssessment, IncidentRiskResult, Resource, Task } from "@ccc/shared";
import { proposeResourceAllocation, type GreedyInput } from "../src/analysis/greedyAllocation.ts";
import { assessCityRisk, type CityMcdmInput, type RiskIncident } from "../src/analysis/mcdm.ts";
import type { RiskReport } from "../src/analysis/mcdmCriteria.ts";

const cityId = "city-a";
const start = new Date("2026-08-01T10:00:00Z");
const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
const event = (incidentId: string, rank: number | null, changes: Partial<IncidentRiskResult> = {}): IncidentRiskResult => ({
  incidentId, titleHe: incidentId, status: "OPEN", reportedSeverity: null, assessment: rank === null ? "insufficient" : "partial",
  score: rank === null ? null : 60, estimate: 60, rank, band: rank === null ? null : "high", coveragePercent: 70, range: { min: 42, max: 72 },
  criteria: [], impacts: { verified: [], reported: [], possible: [] }, ...changes,
});
const risk = (active: IncidentRiskResult[], closed: IncidentRiskResult[] = []): CityRiskAssessment => ({
  asOf: start.toISOString(), active, closed, sensitivity: { weights: { criticality: 20, extent: 35, urgency: 20, time: 15, cascade: 10 }, changes: [] },
});
const task = (id: string, incident_id: string, changes: Partial<Task> = {}): Task => ({
  id, incident_id, city_id: cityId, title_he: id, priority: "HIGH", status: "OPEN", origin: "MANUAL",
  assigned_resource_id: null, required_resource_types: ["TECHNICIAN"], due_at: null, created_at: start.toISOString(), updated_at: start.toISOString(), ...changes,
});
const resource = (id: string, changes: Partial<Resource> = {}): Resource => ({
  id, city_id: cityId, name_he: id, type: "TECHNICIAN", available: true, assignment_capacity: 1, lat: null, lng: null, created_at: start.toISOString(), ...changes,
});
function plan(ranking: CityRiskAssessment, tasks: Task[], resources: Resource[], extraIncidents: GreedyInput["incidents"] = []) {
  return proposeResourceAllocation({ cityId, risk: ranking, tasks, resources,
    incidents: [...ranking.active, ...ranking.closed].map(({ incidentId: id, status }) => ({ id, status, city_id: cityId })).concat([...extraIncidents]) });
}

describe("greedy resource proposals", () => {
  it("gives the only matching slot to the higher unrounded MCDM rank and exposes the basis", () => {
    const ranking = risk([event("lower", 2, { score: 60.0001 }), event("higher", 1, { score: 60.0002 })]);
    const result = plan(ranking, [task("low-task", "lower"), task("high-task", "higher")], [resource("tech")]);
    expect(result.ranked[0]).toMatchObject({ incidentId: "higher", rank: 1, coveragePercent: 70, range: { min: 42, max: 72 },
      proposals: [{ taskId: "high-task", resourceId: "tech", remainingBefore: 1, compatiblePendingTasks: 2 }], confirmed: [] });
    expect(result.ranked[1]).toMatchObject({ incidentId: "lower", proposals: [], shortages: [{ reason: "unavailable_or_at_capacity" }] });
  });

  it("respects documented capacity, excludes busy slots and shows a partial shortage", () => {
    const tasks = [task("a-last", "a", { priority: "LOW" }), task("z-first", "a", { priority: "CRITICAL" }),
      task("existing", "a", { assigned_resource_id: "tech" }), task("finished", "a", { status: "DONE", assigned_resource_id: "tech" })];
    const item = plan(risk([event("a", 1)]), tasks, [resource("tech", { assignment_capacity: 2 })]).ranked[0]!;
    expect(item.confirmed).toMatchObject([{ taskId: "existing", resourceId: "tech" }]);
    expect(item.proposals).toMatchObject([{ taskId: "z-first", resourceId: "tech", capacity: 2, remainingBefore: 1 }]);
    expect(item.shortages).toMatchObject([{ taskId: "a-last", reason: "unavailable_or_at_capacity" }]);
    expect(plan(risk([event("a", 1)]), tasks, [resource("tech")]).ranked[0]).toMatchObject({ proposals: [], shortages: [{ taskId: "z-first" }, { taskId: "a-last" }] });
  });

  it("distinguishes unknown requirements, explicit absence of demand, and resource data gaps", () => {
    const data = plan(risk([event("a", 1)]), [task("unknown", "a", { required_resource_types: null }), task("none", "a", { required_resource_types: [] }), task("known", "a")], [
      resource("availability", { available: null }), resource("capacity", { assignment_capacity: null }), resource("wrong", { type: "GENERATOR" }),
    ]);
    expect(data.ranked[0]).toMatchObject({ pendingKnown: 1, proposals: [], unknownRequirements: [{ taskId: "unknown" }], shortages: [{ taskId: "known", reason: "resource_data_missing" }] });
    expect(data.resourcesWithMissingData).toMatchObject([{ resourceId: "availability", availabilityUnknown: true }, { resourceId: "capacity", capacityUnknown: true }]);
    expect(plan(risk([event("a", 1)]), [task("known", "a")], [resource("wrong", { type: "GENERATOR" })]).ranked[0]?.shortages[0]?.reason)
      .toBe("no_compatible_resource");
  });

  it("skips closed and unranked events and retains outstanding confirmed occupancy", () => {
    const closed = event("closed", 1, { status: "RESOLVED" });
    const result = plan(risk([event("a", 1), event("unranked", null)], [closed]), [
      task("open", "a"), task("closed-task", "closed", { assigned_resource_id: "tech" }),
      task("closed-unassigned", "closed"), task("no-rank-task", "unranked"),
    ], [resource("tech", { assignment_capacity: 0 })]);
    expect(result.ranked.map((item) => item.incidentId)).toEqual(["a"]);
    expect(result.ranked[0]?.proposals).toEqual([]);
    expect(result.unranked[0]).toMatchObject({ incidentId: "unranked", pendingKnown: 1, rank: null, proposals: [], shortages: [] });
    expect(result.resourcesOverCapacity).toMatchObject([{ resourceId: "tech", activeAssignments: 1, capacity: 0 }]);
  });

  it("limits demand, supply and occupancy to the authenticated city and breaks ties by resource ID", () => {
    const result = plan(risk([event("a", 1), event("foreign", 2)]), [
      task("local", "a"), task("foreign", "a", { city_id: "city-b", assigned_resource_id: "c" }),
    ], [resource("d"), resource("c"), resource("a", { city_id: "city-b" })]);
    expect(result.ranked[0]?.proposals).toMatchObject([{ taskId: "local", resourceId: "c" }]);
    expect(result.ranked[1]?.activeTaskCount).toBe(0);
    const isolated = proposeResourceAllocation({ cityId, risk: risk([event("foreign", 1)]), incidents: [{ id: "foreign", city_id: "city-b", status: "OPEN" }],
      tasks: [task("borrowed", "foreign")], resources: [resource("tech")] });
    expect(isolated.ranked).toEqual([]);
  });

  it("documents a case where a locally selected multi-use resource costs a feasible assignment", () => {
    const tasks = [task("t1", "first", { required_resource_types: ["TECHNICIAN", "FIELD_TEAM"] }), task("t2", "second"),
      task("t3", "third", { required_resource_types: ["FIELD_TEAM", "GENERATOR"] })];
    const resources = [resource("01-tech"), resource("02-field", { type: "FIELD_TEAM" }), resource("03-generator", { type: "GENERATOR" })];
    const ranking = risk([event("first", 1), event("second", 2), event("third", 3)]);
    const result = plan(ranking, tasks, resources);
    expect(result.ranked.map((item) => item.proposals[0]?.resourceId ?? null)).toEqual(["01-tech", null, "03-generator"]);
    expect(result.ranked[0]?.proposals[0]?.compatiblePendingTasks).toBe(2);
    // A feasible witness for all three tasks, independent of the greedy output.
    const feasible = [resources[1]!, resources[0]!, resources[2]!];
    expect(new Set(feasible.map((r) => r.id)).size).toBe(3);
    expect(tasks.every((item, i) => item.required_resource_types!.includes(feasible[i]!.type))).toBe(true);
  });

  it("changes the proposal when the actual MCDM order changes over time", () => {
    const incidents: RiskIncident[] = ["fire", "power"].map((id) => ({ id, city_id: cityId, title_he: id, domains: ["INFRASTRUCTURE"],
      affected_service_keys: [], status: "OPEN", resolved_at: null }));
    const reports: RiskReport[] = incidents.map(({ id }) => ({ id, city_id: cityId, incident_id: id, occurred_at: start.toISOString(), created_at: start.toISOString(),
      observed_at: null, is_duplicate: false, domain: "INFRASTRUCTURE", event_type: id === "fire" ? "FIRE" : "POWER", affected_asset_keys: ["grid"],
      claims: {}, reported_severity: 4, impact_value: id === "fire" ? 40 : 60, impact_unit: "PERCENT", impact_basis: null }));
    const inputs: CityMcdmInput = { cityId, asOf: start, incidents, reports, nodes: [{ city_id: cityId, key: "grid", depends_on: [],
      criticality: 5, backup_type: null, backup_minutes_remaining: null }], catalogueKeys: ["grid"], observations: [] };
    const tasks = [task("task-fire", "fire"), task("task-power", "power")];
    expect(plan(assessCityRisk(inputs), tasks, [resource("only")]).ranked[0]?.proposals[0]?.taskId).toBe("task-power");
    expect(plan(assessCityRisk({ ...inputs, asOf: at(45) }), tasks, [resource("only")]).ranked[0]?.proposals[0]?.taskId).toBe("task-fire");
  });
});
