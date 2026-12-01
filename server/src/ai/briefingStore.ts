import type { Briefing, ExerciseBriefingData, ExerciseBriefingView } from "@ccc/shared";
import { db, must } from "../core/db.ts";
import { HttpError, forbidden, notFound } from "../core/errors.ts";
import { buildDecisionCase } from "./decisionAdapter.ts";
import { EXERCISE_ID } from "./exerciseScenario.ts";
import { requestDecision } from "./pythonClient.ts";

export const FRESHNESS_MS = 15 * 60 * 1000;

export function isBriefingCurrent(briefing: ExerciseBriefingData, fingerprint: string, now = Date.now()): boolean {
  return briefing.inputFingerprint === fingerprint
    && Date.parse(briefing.generatedAt) <= now && now < Date.parse(briefing.expiresAt);
}

export async function exerciseBriefingView(row: Briefing, fingerprint: string): Promise<ExerciseBriefingView> {
  const details = row.payload.exerciseAi;
  if (!details) throw new Error("Missing exercise briefing data");
  const decisions = must(await db().from("decisions").select("option_id")
    .eq("city_id", row.city_id).eq("briefing_id", row.id), "load exercise reviews");
  if (!decisions) throw new Error("Missing exercise review results");
  const available = new Set(details.recommendations.map((entry) => entry.candidateId));
  return { ...details, id: row.id, current: isBriefingCurrent(details, fingerprint),
    approvedCandidateIds: [...new Set(decisions.map((entry) => entry.option_id).filter((id) => available.has(id)))].sort() };
}

export async function getLatestExerciseBriefing(cityId: string): Promise<ExerciseBriefingView | null> {
  const row = must(await db().from("briefings").select("*").eq("city_id", cityId)
    .contains("payload", { exerciseAi: { version: 1, scenarioId: EXERCISE_ID } }).order("created_at", { ascending: false }).order("id", { ascending: false })
    .limit(1).maybeSingle<Briefing>(), "load exercise briefing");
  return row ? exerciseBriefingView(row, buildDecisionCase().inputFingerprint) : null;
}

export async function generateExerciseBriefing(cityId: string): Promise<ExerciseBriefingView> {
  const input = buildDecisionCase();
  const validated = await requestDecision(input);
  const now = Date.now();
  const exerciseAi: ExerciseBriefingData = {
    ...validated, version: 1, scenarioId: input.request.decision.scenario_id, inputFingerprint: input.inputFingerprint,
    generatedAt: new Date(now).toISOString(), expiresAt: new Date(now + FRESHNESS_MS).toISOString(),
    humanReviewRequired: true, executionAllowed: false, engine: input.engine,
  };
  const row = must(await db().from("briefings").insert({
    city_id: cityId, payload: { summary_he: "תדריך תרגיל סינתטי", exerciseAi },
    generated_by: validated.mode === "mock" ? "FALLBACK" : "AI", created_at: exerciseAi.generatedAt,
  }).select("id").single<{ id: string }>(), "save exercise briefing");
  if (!row) throw new Error("Exercise briefing was not saved");
  return { ...exerciseAi, id: row.id, current: true, approvedCandidateIds: [] };
}

export async function approveExerciseRecommendation(cityId: string, actorId: string, briefingId: string, candidateId: string) {
  const result = await db().rpc("confirm_exercise_recommendation", {
    p_city: cityId, p_actor: actorId, p_briefing: briefingId, p_candidate: candidateId,
    p_fingerprint: buildDecisionCase().inputFingerprint,
  });
  if (result.error) {
    switch (result.error.message) {
      case "EXERCISE_REVIEW_FORBIDDEN": throw forbidden();
      case "EXERCISE_REVIEW_NOT_FOUND": throw notFound("Exercise briefing or recommendation not found");
      case "EXERCISE_REVIEW_STALE": throw new HttpError(409, "AI_BRIEFING_STALE", "Generate an updated exercise briefing before review");
    }
  }
  const decisionId = must(result, "approve exercise recommendation");
  return { decisionId: decisionId as string, candidateId, executionAllowed: false as const };
}
