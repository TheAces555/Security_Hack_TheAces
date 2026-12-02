import type { SyntheticIncidentAdvice, SyntheticIncidentAdviceSummary } from "@ccc/shared";
import type { CityIdentity } from "../core/auth.ts";
import { notFound } from "../core/errors.ts";
import { exerciseBriefingView } from "./briefingStore.ts";
import { readAssessmentDemo } from "./dynamicExerciseStore.ts";
import { buildIncidentAdviceSnapshot, demoElapsedMs } from "./incidentAdviceSnapshot.ts";
import { loadAdviceBriefings, loadAdviceJobs, loadLatestAdviceBriefings } from "./incidentAdviceJobs.ts";

async function assessmentSnapshot(cityId: string) {
  const record = await readAssessmentDemo(cityId);
  return record && { row: record.row, ...buildIncidentAdviceSnapshot(record.row, demoElapsedMs(record.createdAt)) };
}

export async function syntheticIncidentAdvice({ cityId }: CityIdentity, incidentId: string): Promise<SyntheticIncidentAdvice> {
  const archive = await assessmentSnapshot(cityId);
  const event = archive?.events.find((item) => item.id === incidentId);
  if (!archive || !event) throw notFound("Archived incident not found");
  const rows = await loadAdviceBriefings(cityId, archive.row.id, incidentId);
  const history = await Promise.all(rows.map((row) => exerciseBriefingView(row, "")));
  return { risk: event.risk, criteria: event.criteria, context: event.context, history, workerStatus: "archived",
    updateReasons: history[0]?.updateReasons ?? [], missingInformation: event.missingInformation,
    serviceDetails: archive.serviceDetails, canAddOperations: false };
}

export async function syntheticRecommendationsSummary({ cityId }: CityIdentity): Promise<SyntheticIncidentAdviceSummary[]> {
  const archive = await assessmentSnapshot(cityId);
  if (!archive) return [];
  const jobs = await loadAdviceJobs(cityId, archive.row.id);
  const byIncident = new Map(jobs?.map((job) => [job.event_id, job.latest_briefing_id]));
  const ids = [...new Set(jobs?.flatMap((job) => job.latest_briefing_id ?? []) ?? [])];
  const briefings = new Map((await loadLatestAdviceBriefings(cityId, ids)).map((row) => [row.id, row.payload.exerciseAi]));
  return archive.events.flatMap((event) => {
    const id = byIncident.get(event.id);
    const advice = id ? briefings.get(id) : undefined;
    return advice ? [{ incidentId: event.id, titleHe: event.risk.titleHe, rank: event.risk.rank, advisory: true,
      generatedAt: advice.generatedAt, current: false, count: advice.recommendations.length, pending: 0,
      firstAction: advice.recommendations[0]?.actionHe ?? null }] : [];
  });
}
