import type { Briefing, DynamicExerciseResponse, DynamicExerciseSummary, ExerciseBriefingData } from "@ccc/shared";
import type { CityIdentity } from "../core/auth.ts";
import { db, must } from "../core/db.ts";
import { forbidden, HttpError, notFound } from "../core/errors.ts";
import { exerciseBriefingView, FRESHNESS_MS } from "./briefingStore.ts";
import { adaptExercise, DYNAMIC_EXERCISE_PROVENANCE } from "./decisionAdapter.ts";
import {
  calculateDynamicExercise, EXERCISE_CATALOG_ID, exerciseOptions, exerciseRowSchema,
  MAX_EXERCISE_OPERATIONS, type DynamicExercise, type ExerciseOperation,
} from "./dynamicExercise.ts";
import { getPythonServiceSettings, requestDecision } from "./pythonClient.ts";

const selection = "id, catalog_id, revision, operations";

function exerciseError(error: { message: string } | null) {
  switch (error?.message) {
    case "EXERCISE_NOT_FOUND":
    case "EXERCISE_REVIEW_NOT_FOUND": throw notFound("Exercise or briefing not found");
    case "EXERCISE_FORBIDDEN":
    case "EXERCISE_REVIEW_FORBIDDEN": throw forbidden();
    case "EXERCISE_INVALID_OPERATION": throw new HttpError(400, "EXERCISE_INVALID_OPERATION", "Invalid exercise operation");
    case "EXERCISE_REVIEW_STALE": throw new HttpError(409, "AI_BRIEFING_STALE", "The exercise snapshot changed");
    case "EXERCISE_FULL": throw new HttpError(409, "EXERCISE_FULL", "The exercise operation limit was reached");
    case "EXERCISE_PREREQUISITE": throw new HttpError(409, "EXERCISE_PREREQUISITE", "Add the initial report first");
    case "EXERCISE_OPERATION_CONFLICT": throw new HttpError(409, "EXERCISE_OPERATION_CONFLICT", "Operation ID was used for a different action");
  }
}

function parseExercise(raw: unknown): DynamicExercise {
  const parsed = exerciseRowSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(409, "EXERCISE_PROVENANCE_INVALID", "Exercise state is outside the approved catalogue");
  return parsed.data;
}

export async function listDynamicExercises({ cityId }: CityIdentity): Promise<DynamicExerciseSummary[]> {
  const rows = must(await db().from("synthetic_exercises").select("id, revision, created_at")
    .eq("city_id", cityId).eq("catalog_id", EXERCISE_CATALOG_ID).order("created_at", { ascending: false }), "list city exercises") ?? [];
  return rows.map((row) => ({ id: row.id, revision: row.revision, createdAt: row.created_at }));
}

export async function createDynamicExercise({ cityId, userId }: CityIdentity): Promise<DynamicExerciseSummary> {
  const row = must(await db().from("synthetic_exercises").insert({ catalog_id: EXERCISE_CATALOG_ID, city_id: cityId, created_by: userId })
    .select("id, revision, created_at").single(), "create exercise");
  if (!row) throw new Error("Exercise was not created");
  return { id: row.id, revision: row.revision, createdAt: row.created_at };
}

async function loadDynamicExercise(cityId: string, exerciseId: string) {
  const raw = must(await db().from("synthetic_exercises").select(selection)
    .eq("city_id", cityId).eq("id", exerciseId).maybeSingle(), "read exercise snapshot");
  if (!raw) throw notFound("Exercise not found");
  return parseExercise(raw);
}

async function present(cityId: string, row: DynamicExercise): Promise<DynamicExerciseResponse> {
  const exercise = calculateDynamicExercise(row);
  const input = adaptExercise(exercise, DYNAMIC_EXERCISE_PROVENANCE);
  const latest = must(await db().from("briefings").select("*").eq("city_id", cityId)
    .contains("payload", { exerciseAi: { exerciseId: row.id, version: 1 } })
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle<Briefing>(), "load dynamic exercise briefing");
  const briefing = latest ? await exerciseBriefingView(latest, input.inputFingerprint) : null;
  return {
    exerciseId: row.id, revision: row.revision, enabled: getPythonServiceSettings() !== null, briefing,
    options: exerciseOptions(row), canAddOperations: row.revision < MAX_EXERCISE_OPERATIONS, engine: input.engine,
    reports: exercise.reports.map((report) => ({ id: report.id, incidentId: report.incident_id, titleHe: report.title_he })),
    contradictions: exercise.contradictions.map((item) => ({ id: item.id, incidentId: item.incident_id, descriptionHe: item.description_he })),
    candidates: input.request.decision.candidates.map((item) => ({ candidateId: item.candidate_id, actionHe: item.action })),
    missingInformation: input.request.decision.missing_information,
  };
}

export async function loadExerciseView({ cityId }: CityIdentity, exerciseId: string) {
  return present(cityId, await loadDynamicExercise(cityId, exerciseId));
}

export async function applyExerciseOperation({ cityId, userId }: CityIdentity, exerciseId: string, operation: ExerciseOperation) {
  const result = await db().rpc("append_synthetic_exercise_operation", {
    p_city: cityId, p_actor: userId, p_exercise: exerciseId, p_operation: operation.id, p_kind: operation.kind, p_key: operation.key,
  });
  exerciseError(result.error);
  return present(cityId, parseExercise(must(result, "append exercise operation")));
}

export async function generateDynamicBriefing({ cityId, userId }: CityIdentity, exerciseId: string) {
  const row = await loadDynamicExercise(cityId, exerciseId);
  const input = adaptExercise(calculateDynamicExercise(row), DYNAMIC_EXERCISE_PROVENANCE);
  const decision = await requestDecision(input);
  const now = Date.now();
  const exerciseAi: ExerciseBriefingData = {
    ...decision, version: 1, exerciseId: row.id, revision: row.revision, scenarioId: input.request.decision.scenario_id,
    inputFingerprint: input.inputFingerprint, generatedAt: new Date(now).toISOString(), expiresAt: new Date(now + FRESHNESS_MS).toISOString(),
    humanReviewRequired: true, executionAllowed: false, engine: input.engine,
  };
  const result = await db().rpc("save_dynamic_exercise_briefing", {
    p_city: cityId, p_actor: userId, p_exercise: row.id, p_revision: row.revision,
    p_payload: { summary_he: "תדריך תרגיל סינתטי", exerciseAi }, p_mode: decision.mode === "mock" ? "FALLBACK" : "AI",
  });
  exerciseError(result.error);
  must(result, "save dynamic exercise briefing");
  return present(cityId, await loadDynamicExercise(cityId, exerciseId));
}

export async function approveDynamicBriefing({ cityId, userId }: CityIdentity, exerciseId: string, briefingId: string, candidateId: string) {
  const row = await loadDynamicExercise(cityId, exerciseId);
  const input = adaptExercise(calculateDynamicExercise(row), DYNAMIC_EXERCISE_PROVENANCE);
  const result = await db().rpc("confirm_dynamic_exercise_recommendation", {
    p_city: cityId, p_actor: userId, p_exercise: row.id, p_revision: row.revision,
    p_briefing: briefingId, p_candidate: candidateId, p_fingerprint: input.inputFingerprint,
  });
  exerciseError(result.error);
  return { decisionId: must(result, "approve dynamic briefing"), candidateId, executionAllowed: false };
}
