import { describe, expect, it } from "vitest";
import { isBriefingCurrent } from "../src/ai/briefingStore.ts";
import {
  calculateDynamicExercise, dynamicDecisionCase, exerciseOperationSchema, exerciseOptions, exerciseRowSchema, MAX_EXERCISE_OPERATIONS,
  type ExerciseOperation,
} from "../src/ai/dynamicExercise.ts";

const first = "55555555-1111-4444-8111-555555555555";
const second = "66666666-1111-4444-8111-555555555555";
const row = (operations: Array<Omit<ExerciseOperation, "id">> = [], id = first) => exerciseRowSchema.parse({
  id, catalog_id: "utilities-v1", revision: operations.length,
  operations: operations.map((item, index) => ({ ...item, id: `12345678-1111-4444-8111-${String(index + 1).padStart(12, "0")}` })),
});
const power = { kind: "report", key: "power-down" } as const;
const followup = { kind: "report", key: "power-followup" } as const;
const water = { kind: "report", key: "water-pressure" } as const;

describe("catalogued exercise snapshots", () => {
  it("adds a report and runs all deterministic engines on one snapshot", () => {
    const before = dynamicDecisionCase(row());
    const after = dynamicDecisionCase(row([power]));
    expect(before.request.decision.event_ids).toEqual([]);
    expect(before.request.decision.fusion).toEqual([]);
    expect(after.request.decision.event_ids).toEqual(["E-R1"]);
    expect(after.engine.risk.active[0]?.rank).toBe(1);
    expect(after.engine.criteria[0]?.cascade.possible.map((item) => item.serviceKey)).toEqual(expect.arrayContaining(["exercise_hub", "exercise_comms"]));
    expect(after.engine.allocation.ranked[0]?.proposals.map((item) => item.resourceId)).toEqual(["field"]);
    expect(after.inputFingerprint).toBe(dynamicDecisionCase(row([power])).inputFingerprint);
  });

  it("links the follow-up and preserves contrary observations without rewriting the event status", () => {
    expect(exerciseOptions(row()).reports.map((item) => item.key)).not.toContain("power-followup");
    expect(exerciseOptions(row([power])).reports.map((item) => item.key)).toContain("power-followup");
    const snapshot = calculateDynamicExercise(row([power, followup]));
    expect(snapshot.incidents).toHaveLength(1);
    expect(snapshot.reports.map((item) => item.incident_id)).toEqual(["E-R1", "E-R1"]);
    expect(snapshot.contradictions.length).toBeGreaterThan(0);
    expect(snapshot.incidents[0]?.status).toBe("OPEN");
  });

  it("re-ranks a more severe incident, computes its cascade and reflects changes to supply", () => {
    const baseline = dynamicDecisionCase(row([power]));
    const updated = dynamicDecisionCase(row([power, water, { kind: "resource", key: "field-busy" }, { kind: "resource", key: "technician-free" }]));
    expect(baseline.engine.risk.active[0]?.incidentId).toBe("E-R1");
    expect(updated.engine.risk.active[0]?.incidentId).toBe("E-R2");
    expect(updated.engine.criteria.find((item) => item.incidentId === "E-R2")?.cascade.possible.map((item) => item.path))
      .toContainEqual(["exercise_water", "exercise_comms"]);
    expect(updated.engine.allocation.ranked.flatMap((entry) => entry.proposals.map((item) => item.resourceId))).toEqual(["technician"]);
    expect(updated.engine.allocation.ranked.flatMap((entry) => entry.shortages)).toHaveLength(1);
    const missing = dynamicDecisionCase(row([power, water, { kind: "report", key: "transport-unknown" }]));
    expect(missing.engine.allocation.resourcesWithMissingData[0]?.resourceId).toBe("technician");
    expect(missing.engine.risk.active.some((event) => event.rank === null)).toBe(true);
  });

  it("marks the previous briefing stale after changes and across exercise IDs", () => {
    const input = dynamicDecisionCase(row([power]));
    const now = Date.parse("2026-08-01T12:00:00Z");
    const briefing = {
      version: 1 as const, scenarioId: input.request.decision.scenario_id, inputFingerprint: input.inputFingerprint,
      generatedAt: new Date(now).toISOString(), expiresAt: new Date(now + 60_000).toISOString(),
      humanReviewRequired: true as const, executionAllowed: false as const, mode: "mock" as const, status: "partial" as const,
      engine: input.engine, missingInformation: [], recommendations: [],
    };
    expect(isBriefingCurrent(briefing, input.inputFingerprint, now)).toBe(true);
    expect(isBriefingCurrent(briefing, dynamicDecisionCase(row([power, followup])).inputFingerprint, now)).toBe(false);
    expect(isBriefingCurrent(briefing, dynamicDecisionCase(row([power], second)).inputFingerprint, now)).toBe(false);
  });

  it("accepts catalogue IDs only, including when reconstructing persisted state", () => {
    const op = row([power]).operations[0]!;
    expect(exerciseOperationSchema.safeParse({ ...op, description: "Text from an operational report" }).success).toBe(false);
    expect(exerciseOperationSchema.safeParse({ ...op, synthetic: true, key: "real-city-event" }).success).toBe(false);
    expect(exerciseRowSchema.safeParse({ ...row(), catalog_id: "real" }).success).toBe(false);
    expect(exerciseRowSchema.safeParse({ ...row([power]), operations: [{ ...op, key: "real-city-event" }] }).success).toBe(false);
    expect(JSON.stringify(dynamicDecisionCase(row([power])))).not.toContain(op.id);
  });

  it("keeps a full exercise with many conflicting reports within the current AI body limit", () => {
    const count = MAX_EXERCISE_OPERATIONS / 2;
    const result = dynamicDecisionCase(row([...Array(count).fill(power), ...Array(count).fill(followup)]));
    // Each pair disagrees on both the incident status and the service status.
    expect(result.request.decision.fusion.filter((item) => item.certainty === "conflicting")).toHaveLength(2 * count ** 2);
    expect(Buffer.byteLength(JSON.stringify(result.request))).toBeLessThan(150_000);
  });
});
