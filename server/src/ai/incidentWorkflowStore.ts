import type { Briefing, ExerciseBriefingData, SyntheticIncidentAdvice } from "@ccc/shared";
import type { CityIdentity } from "../core/auth.ts";
import { now } from "../core/clock.ts";
import { db, must } from "../core/db.ts";
import { forbidden, HttpError, notFound } from "../core/errors.ts";
import { exerciseBriefingView, isBriefingCurrent } from "./briefingStore.ts";
import { coversCurrentCase, storedCitationsAreApproved } from "./decisionResponse.ts";
import { loadAdviceBriefings, loadLatestAdviceBriefings } from "./incidentAdviceJobs.ts";
import { adviceUpdateReasons, type AdviceEvent, type AdviceSignal } from "./incidentAdviceSnapshot.ts";
import { buildIncidentWorkflowAdvice, type IncidentWorkflowSnapshot } from "./incidentWorkflowSnapshot.ts";

export type ReportedJob = {
  city_id: string; incident_id: string; desired_fingerprint: string; source_token: string;
  completed_fingerprint: string | null; completed_signal: AdviceSignal | null; latest_briefing_id: string | null;
  lease_token: string | null; lease_until: string | null; failures: number;
};

export async function reportedSnapshot(cityId: string) {
  const capturedAt = new Date().toISOString();
  const result = await db().rpc("get_incident_ai_snapshot", { p_city: cityId });
  if (result.error?.code === "PGRST202" || result.error?.code === "42883") {
    throw new HttpError(503, "AI_QUEUE_NOT_INSTALLED", "Incident AI requires migration 015");
  }
  const snapshot = must(result, "load incident AI snapshot") as IncidentWorkflowSnapshot;
  return { token: snapshot.token, capturedAt, events: buildIncidentWorkflowAdvice(snapshot, cityId, now(cityId)) };
}

export async function reportedJobs(cityId: string, incidentId?: string): Promise<ReportedJob[]> {
  const query = db().from("incident_ai_jobs").select("*").eq("city_id", cityId);
  return must(await (incidentId ? query.eq("incident_id", incidentId) : query), "read incident AI jobs") as ReportedJob[] ?? [];
}

export async function enqueueReportedAdvice(cityId: string, incidentId: string, token: string, capturedAt: string, event: AdviceEvent) {
  must(await db().rpc("sync_incident_ai_job", {
    p_city: cityId, p_incident: incidentId, p_token: token, p_fingerprint: event.fingerprint, p_as_of: capturedAt,
  }), "schedule incident AI");
}

export async function claimReportedAdvice(): Promise<ReportedJob | null> {
  return must(await db().rpc("claim_incident_ai_job"), "claim incident AI job") as ReportedJob | null;
}

function leaseArgs(job: ReportedJob) {
  return { p_city: job.city_id, p_incident: job.incident_id, p_lease: job.lease_token, p_token: job.source_token, p_fingerprint: job.desired_fingerprint };
}

export async function dispatchReportedAdvice(job: ReportedJob): Promise<boolean> {
  return must(await db().rpc("begin_incident_ai_dispatch", leaseArgs(job)), "verify report-based dispatch lease") === true;
}

export async function finishReportedAdvice(job: ReportedJob, result: ExerciseBriefingData | null, signal: AdviceSignal | null, failed = false) {
  return must(await db().rpc("finish_incident_ai_job", {
    ...leaseArgs(job), p_signal: signal, p_payload: result ? { summary_he: "המלצות לאירוע", exerciseAi: result } : null,
    p_mode: result?.mode === "gemini" ? "AI" : "FALLBACK", p_failed: failed,
  }), "finish report-based demo job");
}

export async function invalidateReportedEvidence(job: ReportedJob) {
  if (!job.latest_briefing_id) return;
  must(await db().from("incident_ai_jobs").update({ completed_fingerprint: null })
    .eq("city_id", job.city_id).eq("incident_id", job.incident_id).eq("source_token", job.source_token)
    .eq("desired_fingerprint", job.desired_fingerprint).eq("completed_fingerprint", job.desired_fingerprint)
    .eq("latest_briefing_id", job.latest_briefing_id).is("lease_token", null), "requeue report-based advice");
}

function matchesCurrentAdvice(details: ExerciseBriefingData | undefined, event: AdviceEvent, incidentId: string): details is ExerciseBriefingData {
  return !!details && details.eventId === incidentId && details.eventFingerprint === event.fingerprint
    && details.modelEventId === event.id && storedCitationsAreApproved(details.recommendations) && coversCurrentCase(details, event.decision());
}

export async function readReportedAdvice(identity: CityIdentity, id: string): Promise<SyntheticIncidentAdvice> {
  const snapshot = await reportedSnapshot(identity.cityId);
  const event = snapshot.events.get(id);
  if (!event) throw notFound("No such incident in this city");
  const [[job], rows] = await Promise.all([reportedJobs(identity.cityId, id), loadAdviceBriefings(identity.cityId, undefined, id)]);
  const closed = event.risk.status === "RESOLVED";
  const history = await Promise.all(rows.map((row) => {
    const details = row.payload.exerciseAi;
    const matches = !closed && job?.latest_briefing_id === row.id && job.completed_fingerprint === event.fingerprint
      && job.desired_fingerprint === event.fingerprint && matchesCurrentAdvice(details, event, id);
    return exerciseBriefingView(row, matches ? details.inputFingerprint : "");
  }));
  const current = history.find((item) => item.current);
  const stored = history.find((item) => item.id === job?.latest_briefing_id);
  const workerStatus = closed ? "closed" : job?.lease_until && Date.parse(job.lease_until) > Date.now() ? "working"
    : current ? "ready" : job?.failures ? "failed" : stored?.eventFingerprint === event.fingerprint && job?.completed_fingerprint === event.fingerprint
      ? "expired" : "waiting";
  return { risk: event.risk, criteria: event.criteria, context: event.context, history, workerStatus,
    updateReasons: current?.updateReasons ?? adviceUpdateReasons(event.signal, job?.completed_signal ?? null),
    missingInformation: event.missingInformation, serviceDetails: {}, canAddOperations: false };
}

export async function approveReportedAdvice({ cityId, userId }: CityIdentity, id: string, briefingId: string, candidateId: string) {
  const snapshot = await reportedSnapshot(cityId);
  const event = snapshot.events.get(id);
  if (!event) throw notFound("No such incident in this city");
  const [briefing] = await loadLatestAdviceBriefings(cityId, [briefingId]);
  const details = briefing?.payload.exerciseAi;
  if (!matchesCurrentAdvice(details, event, id) || event.risk.status === "RESOLVED" || !isBriefingCurrent(details, details.inputFingerprint)) {
    throw new HttpError(409, "AI_BRIEFING_STALE", "The recommendation is no longer current");
  }
  const result = await db().rpc("confirm_incident_ai_recommendation", {
    p_city: cityId, p_actor: userId, p_incident: id, p_briefing: briefingId, p_candidate: candidateId,
    p_token: snapshot.token, p_fingerprint: event.fingerprint,
  });
  if (result.error?.message === "EXERCISE_REVIEW_STALE") throw new HttpError(409, "AI_BRIEFING_STALE", "The recommendation is no longer current");
  if (result.error?.message === "EXERCISE_REVIEW_NOT_FOUND") throw notFound("Recommendation not found");
  if (result.error?.message === "EXERCISE_REVIEW_FORBIDDEN") throw forbidden();
  return { decisionId: must(result, "confirm report-based AI review"), candidateId, executionAllowed: false as const };
}

export function reportedBriefingMatches(briefing: Briefing, job: ReportedJob, event: AdviceEvent) {
  return matchesCurrentAdvice(briefing.payload.exerciseAi, event, job.incident_id);
}
