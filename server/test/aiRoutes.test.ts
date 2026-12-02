import { once } from "node:events";
import type { Server } from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { aiRouter } from "../src/ai/router.ts";
import { errorHandler, notFound } from "../src/core/errors.ts";

const mocks = vi.hoisted(() => ({ from: vi.fn(), getUser: vi.fn(), read: vi.fn(), approve: vi.fn(), archive: vi.fn() }));
vi.mock("../src/core/db.ts", async (original) => ({
  ...await original<typeof import("../src/core/db.ts")>(),
  db: () => ({ from: mocks.from, auth: { getUser: mocks.getUser } }),
}));
vi.mock("../src/ai/incidentWorkflowStore.ts", () => ({ readReportedAdvice: mocks.read, approveReportedAdvice: mocks.approve }));
vi.mock("../src/ai/incidentAdviceStore.ts", () => ({
  syntheticIncidentAdvice: mocks.archive, syntheticRecommendationsSummary: async () => [],
}));

const incidentId = "24f3579e-de9f-48e5-ac44-9a120aec9c6d";
const briefingId = "d0f30e7c-4de2-4f49-ae9f-871f8465a101";
const profiles = new Map([
  ["alpha-commander", { role: "city_commander", city_id: "alpha" }],
  ["alpha-operator", { role: "city_operator", city_id: "alpha" }],
  ["beta-operator", { role: "city_operator", city_id: "beta" }],
  ["agency-user", { role: "agency_user", city_id: null }],
]);
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  mocks.getUser.mockImplementation(async (token: string) => ({ data: { user: profiles.has(token) ? { id: token } : null }, error: null }));
  mocks.from.mockImplementation((table: string) => {
    if (table !== "profiles") throw new Error(`Unexpected table ${table}`);
    return { select: () => ({ eq: (_: string, token: string) => ({
      maybeSingle: async () => ({ data: { ...profiles.get(token), user_id: token, cities: { city_code: "0000000001" } }, error: null }),
    }) }) };
  });
  const app = express().use(express.json()).use("/api", aiRouter).use(errorHandler);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing local HTTP listener");
  baseUrl = `http://127.0.0.1:${address.port}/api`;
});
beforeEach(() => {
  mocks.read.mockReset().mockImplementation(async ({ cityId }) => {
    if (cityId !== "alpha") throw notFound("No such incident in this city");
    return { workerStatus: "waiting" };
  });
  mocks.approve.mockReset().mockResolvedValue({ decisionId: "review", candidateId: "verify", executionAllowed: false });
  mocks.archive.mockReset().mockResolvedValue({ workerStatus: "archived", history: [{ approvedCandidateIds: ["verify"] }] });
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

it("requires the regular incident city identity and commander review", async () => {
  const path = `/incidents/${incidentId}/ai-recommendations`;
  expect((await http(path)).status).toBe(401);
  expect((await http(path, "agency-user")).status).toBe(403);
  expect((await http(path, "beta-operator")).status).toBe(404);
  expect(await (await http(path, "alpha-operator")).json()).toEqual({ workerStatus: "waiting" });
  expect(mocks.read).toHaveBeenLastCalledWith(expect.objectContaining({ cityId: "alpha" }), incidentId);
  const review = { briefingId, candidateId: "verify" };
  expect((await http(`${path}/decision`, "alpha-operator", review)).status).toBe(403);
  expect(mocks.approve).not.toHaveBeenCalled();
  expect((await http(`${path}/decision`, "alpha-commander", { ...review, cityId: "beta" })).status).toBe(400);
  expect((await http(`${path}/decision`, "alpha-commander", review)).status).toBe(200);
  expect(mocks.approve).toHaveBeenCalledWith(expect.objectContaining({ cityId: "alpha", userId: "alpha-commander" }),
    incidentId, briefingId, review.candidateId);
});

it("keeps approved historical recommendations readable and retires legacy generation and mutation routes", async () => {
  const path = "/assessment/incident-ai/E-R1";
  expect((await http(path)).status).toBe(401);
  expect(await (await http(path, "alpha-operator")).json()).toEqual({
    workerStatus: "archived", history: [{ approvedCandidateIds: ["verify"] }],
  });
  for (const retired of ["/briefing", "/decision", "/assessment/ai-recommendations", "/assessment/ai-recommendations/operations",
    `${path}/decision`, "/exercises", `/exercises/${incidentId}/briefing`]) {
    const reply = await http(retired, "alpha-commander", {});
    expect(reply.status, retired).toBe(410);
    expect((await reply.json()).error.code).toBe("AI_WORKFLOW_RETIRED");
  }
  expect(mocks.approve).not.toHaveBeenCalled();
});
