import { setTimeout as wait } from "node:timers/promises";
import type { ExerciseBriefingData } from "@ccc/shared";
import { db, must } from "../core/db.ts";
import { FRESHNESS_MS, isBriefingCurrent } from "./briefingStore.ts";
import { storedCitationsAreApproved } from "./decisionResponse.ts";
import { loadAdviceWindows, loadLatestAdviceBriefings, renewAdviceBriefing } from "./incidentAdviceJobs.ts";
import { adviceUpdateReasons } from "./incidentAdviceSnapshot.ts";
import { requestDecision, revalidateDecisionEvidence } from "./pythonClient.ts";
import { claimReportedAdvice, dispatchReportedAdvice, enqueueReportedAdvice, finishReportedAdvice, invalidateReportedEvidence,
  reportedBriefingMatches, reportedJobs, reportedSnapshot, type ReportedJob } from "./incidentWorkflowStore.ts";

async function generate(job: ReportedJob) {
  try {
    const snapshot = await reportedSnapshot(job.city_id);
    const event = snapshot.events.get(job.incident_id);
    if (!event || event.risk.status === "RESOLVED" || event.fingerprint !== job.desired_fingerprint || snapshot.token !== job.source_token
        || !await dispatchReportedAdvice(job)) {
      await finishReportedAdvice(job, null, null);
      return;
    }
    const input = event.decision();
    const hasCandidates = input.request.decision.candidates.length > 0;
    const validated = hasCandidates ? await requestDecision(input) : {
      mode: "mock" as const, status: "insufficient_evidence" as const, recommendations: [], missingInformation: event.missingInformation,
    };
    const generatedAt = Date.now();
    const updateReasons = adviceUpdateReasons(event.signal, job.completed_signal);
    if (!updateReasons.length) updateReasons.push("הראיות הקודמות לא עברו בדיקה חוזרת");
    const result: ExerciseBriefingData = {
      ...validated, version: 1, scenarioId: input.request.decision.scenario_id, inputFingerprint: input.inputFingerprint,
      eventId: job.incident_id, modelEventId: event.id, eventFingerprint: event.fingerprint, updateReasons, eventAdvice: event.context,
      ...(hasCandidates ? {} : { providerSkipped: true as const }),
      generatedAt: new Date(generatedAt).toISOString(), expiresAt: new Date(generatedAt + FRESHNESS_MS).toISOString(),
      humanReviewRequired: true, executionAllowed: false, engine: input.engine,
    };
    await finishReportedAdvice(job, result, event.signal);
  } catch {
    console.warn("[incident-ai-worker] report-based generation failed");
    await finishReportedAdvice(job, null, null, true).catch(() => console.warn("[incident-ai-worker] report-based lease will expire"));
  }
}

async function scheduleCity(cityId: string, stop: AbortSignal) {
  const snapshot = await reportedSnapshot(cityId);
  for (const [id, event] of snapshot.events) {
    if (stop.aborted) return;
    if (event.risk.status !== "RESOLVED") await enqueueReportedAdvice(cityId, id, snapshot.token, snapshot.capturedAt, event);
  }
  const settled = (await reportedJobs(cityId)).flatMap((job) => {
    const event = snapshot.events.get(job.incident_id);
    const id = job.latest_briefing_id;
    return id && !job.lease_until && event && event.risk.status !== "RESOLVED"
      && job.completed_fingerprint === event.fingerprint && job.desired_fingerprint === event.fingerprint ? [{ job, event, id }] : [];
  });
  if (!settled.length || stop.aborted) return;
  const windows = new Map((await loadAdviceWindows(cityId, settled.map(({ id }) => id))).map((item) => [item.id, item]));
  const due = settled.filter(({ id }) => {
    const window = windows.get(id);
    return !window?.recommendations || !(Date.parse(window.expires_at ?? "") > Date.now()) || !storedCitationsAreApproved(window.recommendations);
  });
  const previous = new Map((await loadLatestAdviceBriefings(cityId, due.map(({ id }) => id))).map((row) => [row.id, row]));
  for (const { job, event, id } of due) {
    if (stop.aborted) return;
    try {
      const briefing = previous.get(id);
      const details = briefing?.payload.exerciseAi;
      if (!briefing || !details || !reportedBriefingMatches(briefing, job, event) || !(Date.parse(details.generatedAt) <= Date.now())) {
        await invalidateReportedEvidence(job);
        continue;
      }
      if (isBriefingCurrent(details, details.inputFingerprint)) continue;
      if (!details.providerSkipped && !await revalidateDecisionEvidence(event.decision(), details)) {
        await invalidateReportedEvidence(job);
        continue;
      }
      const latest = await reportedSnapshot(cityId);
      if (stop.aborted || latest.token !== snapshot.token || latest.events.get(job.incident_id)?.fingerprint !== event.fingerprint) continue;
      const checkedAt = Date.now();
      await renewAdviceBriefing(briefing, details, new Date(checkedAt).toISOString(), new Date(checkedAt + FRESHNESS_MS).toISOString());
    } catch {
      console.warn("[incident-ai-worker] report-based evidence check failed; existing expiry was kept");
    }
  }
}

async function* citiesWithIncidents() {
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const cities = must(await db().from("cities").select("id").order("id").range(offset, offset + pageSize - 1),
      "load cities for incident AI") as { id: string }[];
    yield* cities;
    if (cities.length < pageSize) return;
  }
}

export async function runIncidentWorkflowWorker(stop: AbortSignal) {
  let active: Promise<void> | undefined;
  while (!stop.aborted) {
    const next = Date.now() + 30_000;
    try {
      for await (const { id } of citiesWithIncidents()) {
        if (stop.aborted) break;
        await scheduleCity(id, stop).catch(() => console.warn("[incident-ai-worker] report-based snapshot could not be scheduled"));
      }
      if (!active && !stop.aborted) {
        const job = await claimReportedAdvice();
        if (job) active = generate(job).finally(() => { active = undefined; });
      }
    } catch {
      console.warn("[incident-ai-worker] report-based queue check failed");
    }
    await wait(Math.max(0, next - Date.now()), undefined, { signal: stop }).catch((error) => {
      if (!stop.aborted) throw error;
    });
  }
  await active;
}
