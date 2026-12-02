import { describe, expect, it } from "vitest";
import { cascadeReviewPriority, groupPossibleImpacts, inspectReportEvidence, type PossibleServiceImpact } from "@ccc/shared";
import { assessmentDemoSeed, ASSESSMENT_DEMO_MODEL_ID } from "../src/ai/assessmentDemo.ts";
import type { ExerciseOperation } from "../src/ai/dynamicExercise.ts";
import { adviceUpdateReasons, buildIncidentAdviceSnapshot, demoElapsedMs } from "../src/ai/incidentAdviceSnapshot.ts";
import { syntheticReport } from "../src/ai/exerciseScenario.ts";

const initial = assessmentDemoSeed("fixture-city");
const advice = (operations: ExerciseOperation[] = []) => buildIncidentAdviceSnapshot({
  ...initial, revision: initial.revision + operations.length, operations: [...initial.operations, ...operations],
}).events.find((event) => event.id === "E-R1")!;
const operationId = "bfe74bc2-62a3-42c6-95a2-128e1a3c6455";

describe("incident advice snapshot", () => {
  it("does not send the storage identity or register repeated identical information as a new signal", () => {
    const first = advice();
    const duplicate = advice([{ id: operationId, kind: "report", key: "power-down" }]);
    expect(duplicate.fingerprint).toBe(first.fingerprint);
    const request = first.decision().request;
    expect(request.decision.scenario_id).toBe(`SYN-EXERCISE-${ASSESSMENT_DEMO_MODEL_ID}`);
    expect(JSON.stringify(request)).not.toContain(initial.id);
    expect(request.decision.candidates.every((candidate) => candidate.event_ids.includes("E-R1"))).toBe(true);
    expect(request.decision.fusion.some((finding) => finding.summary.includes("reviewPriority"))).toBe(true);
  });

  it("tracks changed resources, verification, and closure independently", () => {
    const first = advice();
    const resources = advice([{ id: operationId, kind: "resource", key: "field-busy" }]);
    expect(adviceUpdateReasons(resources.signal, first.signal)).toContain("זמינות המשאבים או הצעת ההקצאה השתנתה");
    const verified = advice([{ id: operationId, kind: "verification", key: "E-R1:exercise_power:DOWN" }]);
    expect(verified.criteria.cascade.verified[0]?.serviceKey).toBe("exercise_power");
    expect(adviceUpdateReasons(verified.signal, first.signal)).toContain("נוסף או השתנה אימות של מידע");
    const closed = advice([{ id: operationId, kind: "status", key: "E-R1:RESOLVED" }]);
    expect(closed.risk.status).toBe("RESOLVED");
    expect(adviceUpdateReasons(closed.signal, first.signal)).toContain("סטטוס הטיפול השתנה");
  });

  it("advances temporal risk at the 30-second cadence without regenerating for a tiny score drift", () => {
    const start = "2026-08-01T10:00:00.000Z";
    const elapsed = demoElapsedMs(start, Date.parse(start) + 45_000);
    const updated = buildIncidentAdviceSnapshot(initial, elapsed).events.find((item) => item.id === "E-R1")!;
    expect(elapsed).toBe(30_000);
    expect(updated.criteria.temporal.elapsedMinutes).toBe((advice().criteria.temporal.elapsedMinutes ?? 0) + 0.5);
    expect(updated.fingerprint).toBe(advice().fingerprint);
  });
});

describe("evidence sources and cascade review", () => {
  it("counts concordant assertions by identified organisations and ignores duplicates", () => {
    const one = syntheticReport("one", "report", { agency_id: "agency-one", affected_asset_keys: ["asset"] });
    const sameAgency = { ...one, id: "repeated", submitted_by: "second-key" };
    const another = { ...one, id: "other", agency_id: "agency-two" };
    expect(inspectReportEvidence([one, sameAgency, { ...another, is_duplicate: true }]))
      .toMatchObject({ independentSources: 1, corroboratedClaims: 0 });
    expect(inspectReportEvidence([one, sameAgency, another]))
      .toMatchObject({ independentSources: 2, corroboratedClaims: 1 });
    expect(inspectReportEvidence([one, { ...another, observed_at: null }]).corroboratedClaims).toBe(0);
    const anonymous = { ...one, agency_id: null, reported_source: "FIELD_TEAM" as const };
    expect(inspectReportEvidence([anonymous]).independentSources).toBe(0);
  });

  it("orders within each BFS group without dropping far nodes or assigning a priority to a direct impact", () => {
    const impact = (serviceKey: string, distance: number, criticality: PossibleServiceImpact["criticality"]): PossibleServiceImpact =>
      ({ serviceKey, distance, criticality, path: ["source", serviceKey], backupsOnPath: [] });
    const impacts = [impact("far", 8, 5), impact("weak", 1, 1), impact("critical", 1, 5), impact("mid", 2, 3), impact("farther-priority", 3, 4)];
    expect(groupPossibleImpacts(impacts).map(({ items }) => items.map((item) => item.serviceKey)))
      .toEqual([["critical", "weak"], ["mid"], ["farther-priority", "far"]]);
    expect(cascadeReviewPriority(5, 2)).toBe(50);
    expect(cascadeReviewPriority(null, 2)).toBeNull();
    expect(cascadeReviewPriority(5, 0)).toBeNull();
  });
});
