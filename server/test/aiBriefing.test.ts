import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import knowledge from "../../CrisisMind_AI_Integration/crisismind_ai/data/crisismind_knowledge_base.json" with { type: "json" };
import { buildDecisionCase } from "../src/ai/decisionAdapter.ts";
import { validateDecisionResponse } from "../src/ai/decisionResponse.ts";
import { isBriefingCurrent } from "../src/ai/briefingStore.ts";
import { requestDecision } from "../src/ai/pythonClient.ts";
import { dynamicDecisionCase, exerciseRowSchema } from "../src/ai/dynamicExercise.ts";
import { assessmentDemoSeed, ASSESSMENT_DEMO_MODEL_ID } from "../src/ai/assessmentDemo.ts";
import { buildIncidentAdviceSnapshot } from "../src/ai/incidentAdviceSnapshot.ts";

const input = buildDecisionCase();
const decision = input.request.decision;
const testSource = knowledge[0]!;
const sampleQuote = testSource.text.replace(/\s+/g, " ").trim().slice(0, 72);

function mockReply(kind: "verify" | "review_allocation" = "verify") {
  const candidate = decision.candidates.find((item) => item.kind === kind)!;
  const rankings = decision.ranking.filter((item) => candidate.event_ids.includes(item.event_id)).map((item) => item.rank);
  return structuredClone({
    mode: "mock", source_ids: [testSource.chunk_id],
    decision: {
      scenario_id: decision.scenario_id, synthetic: true, status: "partial",
      recommendations: [{ candidate, rationale: "Mock rationale", engine_rank: rankings.length ? Math.min(...rankings) : null,
        allocation: decision.allocations.find((item) => item.allocation_id === candidate.allocation_id) ?? null,
        evidence: [{ chunk_id: testSource.chunk_id, quote: sampleQuote }] }],
      original_engine_ranking: decision.ranking,
      omitted_candidates: decision.candidates.filter((item) => item !== candidate).map((item) => item.candidate_id),
      ineligible_candidate_ids: [] as string[],
      missing_information: decision.missing_information, human_review_required: true, approval_status: "pending",
      execution_allowed: false, retrieved_ids: [testSource.chunk_id],
    },
  });
}

describe("exercise decision contract", () => {
  it("preserves structured provenance, multiple services, conflicting reports, and independent units", () => {
    const index = decision.event_ids.indexOf("E-R1");
    expect(decision.extracted_report.events[index]).toMatchObject({
      type: "power_outage", status: "unknown", source: "unknown_source", affected_units: null, affected_infrastructure: null,
    });
    const context = JSON.parse(decision.fusion.find((item) => item.finding_id === "F-E-R1")!.summary);
    expect(context.reports[0]).toMatchObject({
      impact_value: 200, impact_unit: "HOUSEHOLDS", claims: { "impact.basis_total": 800 },
      affected_asset_keys: ["exercise_power", "exercise_hub"],
    });
    expect(context.matches).toEqual(expect.arrayContaining([expect.objectContaining({ reportId: "R2", incidentId: "E-R1", created: false })]));
    expect(decision.fusion.some((item) => item.certainty === "conflicting")).toBe(true);
    expect(context.temporal.score).toBeTypeOf("number");
    expect(context.cascade.possible[0].path).toEqual(expect.arrayContaining(["exercise_comms"]));
    expect(context.resourcePlan.shortages).toHaveLength(1);
    expect(decision.candidates.map((item) => item.kind)).toEqual(expect.arrayContaining(["verify", "coordinate", "review_allocation"]));
  });

  it("normalises unrounded ranks and omits unranked rather than inventing zero", () => {
    expect(decision.ranking).toEqual(input.engine.risk.active.filter((row) => row.rank !== null)
      .map((row) => ({ event_id: row.incidentId, rank: row.rank, score: row.score! / 100 })));
    expect(decision.extracted_report.events[decision.event_ids.indexOf("E-R4")]).toMatchObject({
      type: "unknown_incident", time: null, status: "unknown", source: "unknown_source",
    });
    expect(input.engine.risk.active.find((row) => row.incidentId === "E-R4")).toMatchObject({ rank: null, score: null });
    expect(decision.ranking.some((row) => row.event_id === "E-R4")).toBe(false);
    expect(buildDecisionCase().inputFingerprint).toBe(input.inputFingerprint);
  });

  it("resolves allowed recommendations and citations from authoritative records", () => {
    const valid = validateDecisionResponse(mockReply("review_allocation"), input);
    expect(valid).toMatchObject({ mode: "mock", status: "partial",
      recommendations: [{ kind: "review_allocation", citations: [{ chunkId: testSource.chunk_id, quote: sampleQuote }] }],
    });
    expect(valid.missingInformation).toEqual(expect.arrayContaining(decision.missing_information));
  });

  type Reply = ReturnType<typeof mockReply>;
  type Recommendation = Reply["decision"]["recommendations"][number];
  const invalidCases: Array<[string, (reply: Reply, row: Recommendation) => void]> = [
    ["TS_SCENARIO_MISMATCH", (raw) => { raw.decision.scenario_id = "different-scenario"; }],
    ["TS_CANDIDATE_UNKNOWN", (_, row) => { row.candidate.candidate_id = "made-up"; }],
    ["TS_CANDIDATE_DUPLICATE", (raw, row) => { raw.decision.recommendations.push(row); }],
    ["TS_CANDIDATE_ACTION_CHANGED", (_, row) => { row.candidate.action = "made-up action"; }],
    ["TS_CANDIDATE_KIND_CHANGED", (_, row) => { row.candidate.kind = "coordinate"; }],
    ["TS_CANDIDATE_EVENTS_CHANGED", (_, row) => { row.candidate.event_ids = ["made-up"]; }],
    ["TS_CANDIDATE_ALLOCATION_REFERENCE_CHANGED", (_, row) => { row.candidate.allocation_id = null; }],
    ["TS_CITATION_SOURCE_UNKNOWN", (_, row) => { row.evidence[0]!.chunk_id = "made-up"; }],
    ["TS_CITATION_SOURCE_NOT_RETRIEVED", (raw) => { raw.decision.retrieved_ids = []; }],
    ["TS_CITATION_QUOTE_NOT_LITERAL", (_, row) => { row.evidence[0]!.quote = "A fictional citation that was not retrieved"; }],
    ["TS_CITATION_QUOTE_LENGTH", (_, row) => { row.evidence[0]!.quote = "short"; }],
    ["TS_RETRIEVED_SOURCE_UNKNOWN", (raw) => { raw.decision.retrieved_ids.push("made-up"); }],
    ["TS_RETRIEVED_SOURCE_DUPLICATE", (raw) => { raw.decision.retrieved_ids.push(testSource.chunk_id); }],
    ["TS_CITED_SOURCE_UNKNOWN", (raw) => { raw.source_ids.push("made-up"); }],
    ["TS_CITED_SOURCE_DUPLICATE", (raw) => { raw.source_ids.push(testSource.chunk_id); }],
    ["TS_CITED_SOURCE_SET_MISMATCH", (raw) => { raw.source_ids = []; }],
    ["TS_OMITTED_CANDIDATES_MISMATCH", (raw) => { raw.decision.omitted_candidates = []; }],
    ["TS_INELIGIBLE_CANDIDATES_MISMATCH", (raw, row) => { raw.decision.ineligible_candidate_ids = [row.candidate.candidate_id]; }],
    ["TS_ENGINE_RANKING_CHANGED", (raw) => { raw.decision.original_engine_ranking[0]!.score = 0; }],
    ["TS_RECOMMENDATION_RANK_CHANGED", (_, row) => { row.engine_rank = null; }],
    ["TS_ALLOCATION_CHANGED", (_, row) => { row.allocation!.resource_id = "made-up"; }],
    ["TS_STATUS_SUPPORTED_WITH_GAPS", (raw) => { raw.decision.status = "supported"; }],
    ["TS_STATUS_ABSTENTION_WITH_RECOMMENDATIONS", (raw) => { raw.decision.status = "insufficient_evidence"; }],
    ["TS_SCHEMA_INVALID_VALUE", (raw) => { raw.decision.execution_allowed = true; }],
    ["TS_SCHEMA_BELOW_MINIMUM", (_, row) => { row.evidence = []; }],
    ["TS_SCHEMA_UNEXPECTED_FIELD", (_, row) => { Object.assign(row, { "private-extra-field": true }); }],
  ];
  it.each(invalidCases)("rejects %s with a static diagnostic", (rule, mutate) => {
    const raw = mockReply("review_allocation");
    mutate(raw, raw.decision.recommendations[0]!);
    expect(() => validateDecisionResponse(raw, input)).toThrow(expect.objectContaining({
      code: "AI_RESPONSE_INVALID", details: { stage: "typescript_response_validation", rule },
    }));
  });

  it("checks partial against the authoritative list and the missing information", () => {
    const raw = mockReply();
    const complete = { ...input, request: { ...input.request, decision: { ...decision, missing_information: [],
      candidates: [raw.decision.recommendations[0]!.candidate] } } };
    raw.decision.omitted_candidates = [];
    raw.decision.missing_information = [];
    expect(() => validateDecisionResponse(raw, complete)).toThrow(expect.objectContaining({
      rule: "TS_STATUS_PARTIAL_WITHOUT_GAPS",
    }));
    raw.decision.status = "supported";
    expect(validateDecisionResponse(raw, complete).status).toBe("supported");
  });

  it("separates eligible but unselected candidates from candidates without eligible evidence", () => {
    const raw = mockReply();
    const [first, ...remaining] = raw.decision.omitted_candidates;
    raw.decision.ineligible_candidate_ids = [first!];
    const result = validateDecisionResponse(raw, input);
    expect(result.coverage).toMatchObject({
      total: decision.candidates.length, eligible: decision.candidates.length - 1, recommended: 1,
      withoutEvidence: [{ candidateId: first }],
    });
    expect(result.coverage.notSelected.map((item) => item.candidateId)).toEqual(remaining);
  });

  it("tracks freshness by both event snapshot fingerprint and deadline", () => {
    const generatedAt = "2026-08-01T12:00:00.000Z";
    const expiresAt = "2026-08-01T12:15:00.000Z";
    const briefing = { ...validateDecisionResponse(mockReply(), input), inputFingerprint: input.inputFingerprint,
      scenarioId: decision.scenario_id, engine: input.engine, generatedAt, expiresAt,
      version: 1 as const, executionAllowed: false as const, humanReviewRequired: true as const };
    expect(isBriefingCurrent(briefing, input.inputFingerprint, Date.parse(generatedAt))).toBe(true);
    expect(isBriefingCurrent(briefing, "changed", Date.parse(generatedAt))).toBe(false);
    expect(isBriefingCurrent(briefing, input.inputFingerprint, Date.parse(expiresAt))).toBe(false);
  });

  it("uses private authenticated transport and fails closed on service unavailability and timeout", async () => {
    const settings = { url: "http://127.0.0.1:8001/v1/decide", timeoutMs: 1000, token: "fixture-token" };
    await expect(requestDecision(input, settings, async (url, init) => {
      expect(url).toBe(settings.url);
      expect(init?.headers).toMatchObject({ Authorization: "Bearer fixture-token" });
      expect(init?.redirect).toBe("error");
      expect(JSON.parse(String(init?.body))).toEqual(input.request);
      return Response.json(mockReply());
    })).resolves.toMatchObject({ status: "partial" });
    await expect(requestDecision(input, null)).rejects.toMatchObject({ status: 503 });
    await expect(requestDecision(input, settings, async () => { throw new Error("connection failure"); })).rejects.toMatchObject({ status: 503 });
    await expect(requestDecision(input, settings, async () => Response.json({ detail: "AI decision unavailable" }, { status: 502 })))
      .rejects.toMatchObject({ status: 503, code: "AI_UNAVAILABLE" });
    await expect(requestDecision(input, settings, async () => new Response("", { status: 504 }))).rejects.toMatchObject({ code: "AI_TIMEOUT" });
  });

  it("rejects an unreadable success body and never forwards unknown upstream diagnostics", async () => {
    const settings = { url: "http://127.0.0.1:8001/v1/decide", timeoutMs: 1000, token: "fixture-token" };
    await expect(requestDecision(input, settings, async () => new Response("private-unparseable-model-output")))
      .rejects.toMatchObject({ code: "AI_RESPONSE_INVALID", details: {
        stage: "typescript_response_validation", rule: "TS_RESPONSE_INVALID_JSON",
      } });
    await expect(requestDecision(input, settings, async () => Response.json({ detail: {
      code: "AI_RESPONSE_INVALID", stage: "python_output_validation", rule: "PY_OUTPUT_PRIVATE_UNRECOGNISED",
    } }, { status: 502 }))).rejects.toMatchObject({ status: 503, code: "AI_UNAVAILABLE" });
    await expect(requestDecision(input, settings, async () => Response.json({ detail: {
      code: "AI_RESPONSE_INVALID", stage: "python_output_validation", rule: "PY_OUTPUT_CANDIDATE_UNKNOWN",
      raw_response: "private-model-output",
    } }, { status: 502 }))).rejects.toMatchObject({ status: 503, code: "AI_UNAVAILABLE" });
  });

  it("keeps oversized snapshots local instead of making an AI request", async () => {
    const fixture = structuredClone(input);
    fixture.request.decision.fusion[0]!.summary = "א".repeat(100_000);
    const send = async (): Promise<Response> => { throw new Error("oversized input was forwarded"); };
    await expect(requestDecision(fixture, settings, send)).rejects.toMatchObject({ status: 413, code: "AI_INPUT_TOO_LARGE" });
  });

  const pythonProbe = (probe: string, fixture = input) => {
    const python = spawnSync(process.env.CRISISMIND_TEST_PYTHON!, ["-B", "-m", "ai_service.tests.test_service", "--contract-probe", probe], {
      cwd: fileURLToPath(new URL("../../", import.meta.url)), input: JSON.stringify(fixture.request),
      encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" }, timeout: 20_000,
    });
    expect(python.status, python.error?.message ?? python.stderr).toBe(0);
    const result = JSON.parse(python.stdout) as { body: unknown; status: number };
    return async () => Response.json(result.body, { status: result.status });
  };
  const settings = { url: "http://127.0.0.1:8001/v1/decide", timeoutMs: 1000, token: "fixture-token" };
  it.runIf(Boolean(process.env.CRISISMIND_TEST_PYTHON))("round-trips the actual TypeScript payload through FastAPI, Python Mock, and Node validation", async () => {
    const validated = await requestDecision(input, settings, pythonProbe("valid"));
    expect(validated).toMatchObject({ mode: "mock", status: "partial" });
    expect(validated.recommendations[0]).toMatchObject({ kind: "verify" });
  }, 25_000);

  it.runIf(Boolean(process.env.CRISISMIND_TEST_PYTHON)).each([
    ["schema", "python_schema_validation", "PY_SCHEMA_INVALID_JSON"],
    ["output", "python_output_validation", "PY_OUTPUT_EVIDENCE_ID_UNKNOWN"],
    ["pair", "python_output_validation", "PY_OUTPUT_EVIDENCE_NOT_ELIGIBLE"],
  ])("transports the distinct Python %s rejection through Node", async (probe, stage, rule) => {
    await expect(requestDecision(input, settings, pythonProbe(probe))).rejects.toMatchObject({
      status: 502, code: "AI_RESPONSE_INVALID", details: { stage, rule },
    });
  }, 25_000);

  it.runIf(Boolean(process.env.CRISISMIND_TEST_PYTHON))("accepts a pre-generation abstention without altering the engine snapshot", async () => {
    const fixture = structuredClone(input);
    const candidate = fixture.request.decision.candidates.find((item) => item.candidate_id === "verify-E-R4")!;
    candidate.action = "לאמת את ערך הכיול של סמל התרגיל לפי אסמכתה ייעודית.";
    fixture.request.decision.candidates = [candidate];
    const originalEngine = structuredClone(fixture.engine);
    const result = await requestDecision(fixture, settings, pythonProbe("abstain", fixture));
    expect(result).toMatchObject({ status: "insufficient_evidence", recommendations: [] });
    expect(result.missingInformation.some((item) => item.includes(candidate.candidate_id))).toBe(true);
    expect(fixture.engine).toEqual(originalEngine);
  }, 25_000);

  it.runIf(Boolean(process.env.CRISISMIND_TEST_PYTHON))("runs the dynamic catalogue snapshot through the authenticated Python mock", async () => {
    const fixture = dynamicDecisionCase(exerciseRowSchema.parse({
      id: "55555555-1111-4444-8111-555555555555", catalog_id: "utilities-v1", revision: 2,
      operations: [
        { id: "12345678-1111-4444-8111-112233445566", kind: "report", key: "power-down" },
        { id: "12345678-1111-4444-8111-778899001122", kind: "report", key: "power-followup" },
      ],
    }));
    expect(fixture.request.decision.fusion.some((item) => item.certainty === "conflicting")).toBe(true);
    const result = await requestDecision(fixture, settings, pythonProbe("valid", fixture));
    expect(result).toMatchObject({ mode: "mock", status: "partial" });
    expect(result.coverage.withoutEvidence.some((item) => item.candidateId.startsWith("review-"))).toBe(true);
    expect(result.recommendations.map((item) => item.kind)).toContain("verify");
  }, 25_000);

  it.runIf(Boolean(process.env.CRISISMIND_TEST_PYTHON))("validates RAG citations for the initial assessment demo", async () => {
    const fixture = dynamicDecisionCase({ ...assessmentDemoSeed("fixture-city"), id: ASSESSMENT_DEMO_MODEL_ID });
    const originalEngine = structuredClone(fixture.engine);
    const result = await requestDecision(fixture, settings, pythonProbe("valid", fixture));
    expect(result.mode).toBe("mock");
    expect(result.recommendations.some(({ citations }) => citations.length > 0)).toBe(true);
    expect(fixture.engine).toEqual(originalEngine);
  }, 25_000);

  it.runIf(Boolean(process.env.CRISISMIND_TEST_PYTHON))("validates event-scoped recommendations without changing the global ranking", async () => {
    const snapshot = buildIncidentAdviceSnapshot(assessmentDemoSeed("fixture-city"));
    const event = snapshot.events.find((item) => item.id === "E-R1")!;
    const fixture = event.decision();
    const result = await requestDecision(fixture, settings, pythonProbe("valid", fixture));
    expect(result.recommendations.length).toBeGreaterThan(0);
    expect(result.recommendations.every((item) => item.eventIds.includes(event.id) && item.citations.length > 0)).toBe(true);
    expect(fixture.request.decision.ranking.find((item) => item.event_id === event.id)?.rank).toBe(event.risk.rank);
  }, 25_000);
});
