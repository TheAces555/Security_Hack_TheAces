import type { Briefing, ExerciseBriefingData, ExerciseBriefingView } from "@ccc/shared";
import { db, must } from "../core/db.ts";
import { EXERCISE_ID } from "./exerciseScenario.ts";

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
  return row ? exerciseBriefingView(row, "") : null;
}
