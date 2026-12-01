import { once } from "node:events";
import type { Server } from "node:http";
import express from "express";
import type { Briefing, ExerciseBriefingResponse } from "@ccc/shared";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { aiRouter } from "../src/ai/router.ts";
import { HttpError, errorHandler } from "../src/core/errors.ts";
import { buildDecisionCase } from "../src/ai/decisionAdapter.ts";
import { AiResponseValidationError } from "../src/ai/responseErrors.ts";

const mocks = vi.hoisted(() => ({ requestDecision: vi.fn(), from: vi.fn(), rpc: vi.fn(), getUser: vi.fn() }));
vi.mock("../src/core/db.ts", async (original) => ({
  ...await original<typeof import("../src/core/db.ts")>(),
  db: () => ({ from: mocks.from, rpc: mocks.rpc, auth: { getUser: mocks.getUser } }),
}));
vi.mock("../src/ai/pythonClient.ts", () => ({
  requestDecision: mocks.requestDecision, getPythonServiceSettings: () => ({ url: "mock" }),
}));

const briefingId = "d0f30e7c-4de2-4f49-ae9f-871f8465a101";
const rows: Briefing[] = [];
const approvals: Array<{ city_id: string; briefing_id: string; option_id: string }> = [];
const profiles = new Map([
  ["alpha-commander", { role: "city_commander", city_id: "alpha" }],
  ["alpha-operator", { role: "city_operator", city_id: "alpha" }],
  ["beta-operator", { role: "city_operator", city_id: "beta" }],
  ["agency-user", { role: "agency_user", city_id: null }],
]);
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const ok = (data: unknown) => ({ data, error: null });
  mocks.getUser.mockImplementation(async (token: string) => ({ data: { user: profiles.has(token) ? { id: token } : null }, error: null }));
  mocks.from.mockImplementation((table: string) => {
    if (table === "profiles") return { select: () => ({ eq: (_: string, token: string) => ({
      maybeSingle: async () => ok({ ...profiles.get(token), user_id: token, cities: { city_code: "0000000001" } }),
    }) }) };
    if (table === "briefings") return {
      select: () => ({ eq: (_: string, city: string) => ({
        contains: () => ({ order: () => ({ order: () => ({ limit: () => ({
          maybeSingle: async () => ok(rows.findLast((row) => row.city_id === city) ?? null),
        }) }) }) }),
      }) }),
      insert: (row: Omit<Briefing, "id">) => {
        rows.push({ ...row, id: briefingId });
        return { select: () => ({ single: async () => ok({ id: briefingId }) }) };
      },
    };
    if (table === "decisions") return { select: () => ({ eq: (_: string, city: string) => ({
      eq: async (_: string, id: string) => ok(approvals.filter((row) => row.city_id === city && row.briefing_id === id)),
    }) }) };
    throw new Error(`Unexpected table ${table}`);
  });
  mocks.rpc.mockImplementation(async (_: string, args: { p_city: string; p_briefing: string; p_candidate: string }) => {
    approvals.push({ city_id: args.p_city, briefing_id: args.p_briefing, option_id: args.p_candidate });
    return ok("review-id");
  });
  const app = express().use(express.json()).use("/api", aiRouter).use(errorHandler);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing local HTTP listener");
  baseUrl = `http://127.0.0.1:${address.port}/api`;
});

afterAll(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
});

function http(path: string, token?: string, body?: unknown) {
  return fetch(baseUrl + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

it("isolates briefing generation, fallback and review via the authenticated HTTP routes", async () => {
  const input = buildDecisionCase();
  const candidate = input.request.decision.candidates[0]!;
  mocks.requestDecision.mockResolvedValueOnce({ mode: "mock", status: "partial",
    recommendations: [{ candidateId: candidate.candidate_id, kind: candidate.kind, eventIds: candidate.event_ids,
      actionHe: candidate.action, rationaleHe: "Verified by the service in another test", citations: [] }],
    missingInformation: input.request.decision.missing_information,
  }).mockRejectedValueOnce(new HttpError(503, "AI_UNAVAILABLE", "Unavailable"))
    .mockRejectedValueOnce(new AiResponseValidationError("python_output_validation", "PY_OUTPUT_CITATION_QUOTE_NOT_LITERAL"));

  expect((await http("/briefing")).status).toBe(401);
  expect((await http("/briefing", "agency-user", {})).status).toBe(403);
  expect((await http("/briefing", "alpha-operator", { synthetic: true, cityId: "beta" })).status).toBe(400);
  expect(mocks.requestDecision).not.toHaveBeenCalled();

  const generated = await http("/briefing", "alpha-operator", {});
  expect(generated.status).toBe(201);
  const data: ExerciseBriefingResponse = await generated.json();
  expect(data.briefing).toMatchObject({ id: briefingId, current: true, executionAllowed: false });
  expect(data.briefing?.engine).toEqual(input.engine);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ city_id: "alpha", generated_by: "FALLBACK" });
  expect((await (await http("/briefing", "beta-operator")).json()).briefing).toBeNull();

  expect((await http("/briefing", "alpha-operator", {})).status).toBe(503);
  const rejected = await http("/briefing", "alpha-operator", {});
  expect(rejected.status).toBe(502);
  expect((await rejected.json()).error).toMatchObject({ code: "AI_RESPONSE_INVALID",
    details: { stage: "python_output_validation", rule: "PY_OUTPUT_CITATION_QUOTE_NOT_LITERAL" },
  });
  expect(rows).toHaveLength(1);
  expect((await (await http("/briefing", "alpha-operator")).json()).briefing.id).toBe(briefingId);

  const review = { briefingId, candidateId: candidate.candidate_id };
  expect((await http("/decision", "alpha-operator", review)).status).toBe(403);
  expect(mocks.rpc).not.toHaveBeenCalled();
  const approved = await http("/decision", "alpha-commander", review);
  expect(approved.status).toBe(200);
  expect(await approved.json()).toEqual({ decisionId: "review-id", candidateId: review.candidateId, executionAllowed: false });
  expect(mocks.rpc).toHaveBeenCalledWith("confirm_exercise_recommendation", expect.objectContaining({
    p_actor: "alpha-commander", p_city: "alpha", p_briefing: briefingId, p_fingerprint: input.inputFingerprint,
  }));
  expect((await (await http("/briefing", "alpha-operator")).json()).briefing.approvedCandidateIds).toEqual([review.candidateId]);
});
