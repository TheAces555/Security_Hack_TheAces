import type { AssessmentRecommendationsResponse, Briefing, DynamicExerciseResponse, DynamicExerciseSummary } from "@ccc/shared";
import type { CityIdentity } from "../core/auth.ts";
import { db, must } from "../core/db.ts";
import { HttpError, notFound } from "../core/errors.ts";
import { assessmentDemoId, demoServiceDetails, ASSESSMENT_DEMO_MODEL_ID, ASSESSMENT_DEMO_SERVICE_NAMES } from "./assessmentDemo.ts";
import { exerciseBriefingView } from "./briefingStore.ts";
import { adaptExercise, DYNAMIC_EXERCISE_PROVENANCE } from "./decisionAdapter.ts";
import {
  calculateDynamicExercise, EXERCISE_CATALOG_ID, exerciseOptions, exerciseRowSchema,
  type DynamicExercise,
} from "./dynamicExercise.ts";
import { buildIncidentAdviceSnapshot, demoElapsedMs } from "./incidentAdviceSnapshot.ts";

const selection = "id, catalog_id, revision, operations";

function parseExercise(raw: unknown): DynamicExercise {
  const parsed = exerciseRowSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(409, "EXERCISE_PROVENANCE_INVALID", "Exercise state is outside the approved catalogue");
  return parsed.data;
}

export async function listDynamicExercises({ cityId }: CityIdentity): Promise<DynamicExerciseSummary[]> {
  const rows = must(await db().from("synthetic_exercises").select("id, revision, created_at")
    .eq("city_id", cityId).eq("catalog_id", EXERCISE_CATALOG_ID).neq("id", assessmentDemoId(cityId))
    .order("created_at", { ascending: false }), "list city exercises") ?? [];
  return rows.map((row) => ({ id: row.id, revision: row.revision, createdAt: row.created_at }));
}

async function findDynamicExerciseRecord(cityId: string, exerciseId: string) {
  const record = must(await db().from("synthetic_exercises").select(`${selection}, created_at`)
    .eq("city_id", cityId).eq("id", exerciseId).maybeSingle(), "read exercise snapshot");
  if (!record) return null;
  const { created_at, ...raw } = record;
  return { row: parseExercise(raw), createdAt: typeof created_at === "string" ? created_at : null };
}

async function loadDynamicExercise(cityId: string, exerciseId: string) {
  const record = await findDynamicExerciseRecord(cityId, exerciseId);
  if (!record) throw notFound("Exercise not found");
  return record.row;
}

function buildSnapshot(cityId: string, row: DynamicExercise) {
  const model = row.id === assessmentDemoId(cityId) ? { ...row, id: ASSESSMENT_DEMO_MODEL_ID } : row;
  const exercise = calculateDynamicExercise(model);
  return { exercise, input: adaptExercise(exercise, DYNAMIC_EXERCISE_PROVENANCE) };
}

async function present(cityId: string, row: DynamicExercise): Promise<DynamicExerciseResponse> {
  const { exercise, input } = buildSnapshot(cityId, row);
  const latest = must(await db().from("briefings").select("*").eq("city_id", cityId)
    .contains("payload", { exerciseAi: { exerciseId: row.id, version: 1 } }).is("payload->exerciseAi->>eventId", null)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle<Briefing>(), "load dynamic exercise briefing");
  const briefing = latest ? await exerciseBriefingView(latest, "") : null;
  const matches = new Map(exercise.matches.map((match) => [match.reportId, match.reasons]));
  return {
    exerciseId: row.id, revision: row.revision, enabled: false, briefing,
    options: exerciseOptions(row), canAddOperations: false, engine: input.engine,
    reports: exercise.reports.map((report) => ({ id: report.id, incidentId: report.incident_id, titleHe: report.title_he,
      fusionReasons: matches.get(report.id) ?? [] })),
    contradictions: exercise.contradictions.map((item) => ({ id: item.id, incidentId: item.incident_id, descriptionHe: item.description_he })),
    candidates: input.request.decision.candidates.map((item) => ({ candidateId: item.candidate_id, actionHe: item.action })),
    missingInformation: input.request.decision.missing_information,
    serviceDetails: demoServiceDetails(exercise.nodes),
  };
}

export async function loadExerciseView({ cityId }: CityIdentity, exerciseId: string) {
  return present(cityId, await loadDynamicExercise(cityId, exerciseId));
}

function assessmentView(snapshot: DynamicExerciseResponse): AssessmentRecommendationsResponse {
  return { ...snapshot, scope: "synthetic_demo", serviceNames: ASSESSMENT_DEMO_SERVICE_NAMES };
}

export async function loadAssessmentRecommendations({ cityId }: CityIdentity) {
  const record = await readAssessmentDemo(cityId);
  if (!record) throw notFound("No archived assessment");
  const snapshot = await present(cityId, record.row);
  return assessmentView({ ...snapshot, engine: buildIncidentAdviceSnapshot(record.row, demoElapsedMs(record.createdAt)).engine });
}

export function readAssessmentDemo(cityId: string) {
  return findDynamicExerciseRecord(cityId, assessmentDemoId(cityId));
}
