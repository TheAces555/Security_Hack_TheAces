import { beforeEach, expect, it, vi } from "vitest";
import type { Incident } from "@ccc/shared";
import { runIncidentWorkflowWorker } from "../src/ai/incidentWorkflowWorker.ts";
import { buildIncidentWorkflowAdvice } from "../src/ai/incidentWorkflowSnapshot.ts";

const mocks = vi.hoisted(() => ({
  snapshot: vi.fn(), enqueue: vi.fn(), claim: vi.fn(), begin: vi.fn(), finish: vi.fn(), decision: vi.fn(), wait: vi.fn(),
  jobs: vi.fn(), windows: vi.fn(), briefings: vi.fn(), renewal: vi.fn(), revalidation: vi.fn(), requeue: vi.fn(),
}));
vi.mock("node:timers/promises", async (loadOriginal) => {
  const { setTimeout } = await loadOriginal<typeof import("node:timers/promises")>();
  return { setTimeout: (...args: Parameters<typeof setTimeout>) =>
    mocks.wait.getMockImplementation() ? mocks.wait(...args) : setTimeout(...args) };
});
vi.mock("../src/core/db.ts", async (loadOriginal) => ({
  ...await loadOriginal<typeof import("../src/core/db.ts")>(),
  db: () => ({ from: () => ({ select: () => ({ order: () => ({ range: async () => ({ data: [{ id: "city-a" }, { id: "city-b" }], error: null }) }) }) }) }),
}));
vi.mock("../src/ai/incidentWorkflowStore.ts", () => ({
  reportedSnapshot: mocks.snapshot, enqueueReportedAdvice: mocks.enqueue, claimReportedAdvice: mocks.claim,
  dispatchReportedAdvice: mocks.begin, finishReportedAdvice: mocks.finish, reportedJobs: mocks.jobs,
  invalidateReportedEvidence: mocks.requeue, reportedBriefingMatches: () => true,
}));
vi.mock("../src/ai/pythonClient.ts", () => ({ requestDecision: mocks.decision, revalidateDecisionEvidence: mocks.revalidation }));
vi.mock("../src/ai/incidentAdviceJobs.ts", () => ({
  loadAdviceWindows: mocks.windows, loadLatestAdviceBriefings: mocks.briefings, renewAdviceBriefing: mocks.renewal,
}));

const date = new Date("2025-03-01T10:00:00.000Z");
const incident = {
  city_id: "city-b", id: "ebdc0246-3a8a-42fa-92fb-89ef0df52f98", status: "OPEN",
  title_he: "Test incident", domains: [], resolved_at: null, affected_service_keys: [], correlation_reasons: [],
} as Incident;
const evaluate = (item: Incident, token: string) => ({
  token, capturedAt: date.toISOString(),
  events: buildIncidentWorkflowAdvice({ token, incidents: [item], reports: [], contradictions: [],
    nodes: [], catalogueKeys: [], observations: [], tasks: [], resources: [] }, item.city_id, date),
});
const first = evaluate(incident, "first");
const event = first.events.get(incident.id)!;
const job = { city_id: incident.city_id, incident_id: incident.id, source_token: first.token, desired_fingerprint: event.fingerprint,
  completed_signal: null, lease_token: "test-lease" };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.snapshot.mockImplementation(async (city: string) => city === incident.city_id ? first : { events: new Map(), token: "empty" });
  mocks.jobs.mockResolvedValue([]);
  mocks.claim.mockResolvedValueOnce(job).mockResolvedValue(null);
});

it("scans ordinary incidents in every city and requires a dispatch lease before calling the provider", async () => {
  const stop = new AbortController();
  mocks.begin.mockResolvedValue(false);
  mocks.finish.mockImplementation(async () => { stop.abort(); return false; });
  await runIncidentWorkflowWorker(stop.signal);
  expect(mocks.snapshot).toHaveBeenCalledWith("city-a");
  expect(mocks.enqueue).toHaveBeenCalledWith(incident.city_id, incident.id, first.token, first.capturedAt, event);
  expect(mocks.claim).toHaveBeenCalledWith();
  expect(mocks.begin).toHaveBeenCalledWith(job);
  expect(mocks.decision).not.toHaveBeenCalled();
  expect(mocks.finish).toHaveBeenCalledWith(job, null, null);
});

it("sends the normal incident through the private contract and hands provider failures to the durable retry", async () => {
  const stop = new AbortController();
  mocks.begin.mockResolvedValue(true);
  mocks.decision.mockRejectedValue(new Error("private provider failure"));
  mocks.finish.mockImplementation(async () => { stop.abort(); return false; });
  await runIncidentWorkflowWorker(stop.signal);
  const input = mocks.decision.mock.calls[0]?.[0];
  expect(input.request.provenance).toBe("incident-workflow-v1");
  expect(JSON.stringify(input.request)).not.toContain(incident.id);
  expect(mocks.finish).toHaveBeenCalledWith(job, null, null, true);
});

it("publishes an updated result when a meaningful incident change becomes due", async () => {
  const stop = new AbortController();
  const updated = evaluate({ ...incident, status: "IN_TREATMENT" }, "updated");
  const newEvent = updated.events.get(incident.id)!;
  const nextJob = { ...job, source_token: updated.token, desired_fingerprint: newEvent.fingerprint,
    completed_signal: event.signal, lease_token: "second-lease" };
  let snapshot = first;
  mocks.snapshot.mockImplementation(async (city: string) => city === incident.city_id ? snapshot : { events: new Map(), token: "empty" });
  mocks.claim.mockReset().mockResolvedValueOnce(job).mockResolvedValueOnce(null).mockResolvedValueOnce(nextJob);
  mocks.begin.mockResolvedValue(true);
  mocks.decision.mockResolvedValue({ mode: "gemini", status: "insufficient_evidence", recommendations: [], missingInformation: [] });
  let markInitialSaved!: () => void;
  const initialSaved = new Promise<void>((resolve) => { markInitialSaved = resolve; });
  mocks.finish.mockImplementationOnce(async () => { markInitialSaved(); return true; })
    .mockImplementationOnce(async () => { stop.abort(); return true; });
  mocks.wait.mockImplementationOnce(async () => { await initialSaved; snapshot = updated; })
    .mockResolvedValueOnce(undefined).mockImplementation((_delay, _value, { signal }: { signal: AbortSignal }) =>
      new Promise<void>((resolve) => {
        if (signal.aborted) resolve();
        else signal.addEventListener("abort", () => resolve(), { once: true });
      }));
  await runIncidentWorkflowWorker(stop.signal);
  expect(mocks.decision).toHaveBeenCalledTimes(2);
  expect(mocks.finish).toHaveBeenNthCalledWith(2, nextJob, expect.objectContaining({
    eventId: incident.id, eventFingerprint: newEvent.fingerprint,
  }), newEvent.signal);
});

const expiredDetails = {
  generatedAt: "2025-01-01T00:00:00Z", expiresAt: "2025-01-01T00:15:00Z",
  inputFingerprint: event.decision().inputFingerprint, recommendations: [],
};
const previous = { id: "previous-briefing", city_id: incident.city_id, payload: { exerciseAi: expiredDetails } };
const settled = { ...job, latest_briefing_id: previous.id, lease_until: null, completed_fingerprint: event.fingerprint };

function checkOneFreshnessCycle(expiresAt = expiredDetails.expiresAt) {
  const stop = new AbortController();
  mocks.jobs.mockImplementation(async (city: string) => city === incident.city_id ? [settled] : []);
  mocks.windows.mockResolvedValue([{ id: previous.id, expires_at: expiresAt, recommendations: [] }]);
  mocks.briefings.mockResolvedValue([previous]);
  mocks.claim.mockReset().mockResolvedValue(null);
  mocks.wait.mockImplementationOnce(async () => { stop.abort(); });
  return runIncidentWorkflowWorker(stop.signal);
}

it("renews the same briefing after successful evidence revalidation without a provider call", async () => {
  mocks.revalidation.mockResolvedValue(true);
  await checkOneFreshnessCycle();
  expect(mocks.revalidation).toHaveBeenCalledWith(event.decision(), expiredDetails);
  expect(mocks.renewal).toHaveBeenCalledWith(previous, expiredDetails, expect.any(String), expect.any(String));
  expect(mocks.decision).not.toHaveBeenCalled();
  expect(mocks.requeue).not.toHaveBeenCalled();
});

it("requeues invalid evidence without making an expired briefing current", async () => {
  mocks.revalidation.mockResolvedValue(false);
  await checkOneFreshnessCycle();
  expect(mocks.requeue).toHaveBeenCalledWith(settled);
  expect(mocks.renewal).not.toHaveBeenCalled();
  expect(mocks.decision).not.toHaveBeenCalled();
});

it("preserves the expired state when the evidence verifier is unavailable", async () => {
  mocks.revalidation.mockRejectedValue(new Error("unavailable"));
  await checkOneFreshnessCycle();
  expect(mocks.requeue).not.toHaveBeenCalled();
  expect(mocks.renewal).not.toHaveBeenCalled();
});

it("does not renew a briefing if the incident changed during the evidence check", async () => {
  mocks.revalidation.mockImplementation(async () => {
    mocks.snapshot.mockResolvedValue(evaluate({ ...incident, status: "IN_TREATMENT" }, "changed"));
    return true;
  });
  await checkOneFreshnessCycle();
  expect(mocks.renewal).not.toHaveBeenCalled();
});

it("skips revalidation when the briefing is still current", async () => {
  await checkOneFreshnessCycle(new Date(Date.now() + 60_000).toISOString());
  expect(mocks.revalidation).not.toHaveBeenCalled();
  expect(mocks.renewal).not.toHaveBeenCalled();
});
