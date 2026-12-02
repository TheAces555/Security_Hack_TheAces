import type { Briefing, ExerciseBriefingData } from "@ccc/shared";
import { db, must } from "../core/db.ts";
type ArchivedJob = { event_id: string; latest_briefing_id: string | null };
type AdviceWindow = { id: string; expires_at: string | null; recommendations: ExerciseBriefingData["recommendations"] | null };

export async function loadAdviceJobs(cityId: string, exerciseId: string): Promise<ArchivedJob[] | null> {
  const result = await db().from("synthetic_incident_ai_jobs")
    .select("event_id, latest_briefing_id")
    .eq("city_id", cityId).eq("exercise_id", exerciseId);
  if (result.error?.code === "PGRST205" || result.error?.code === "42P01") return null;
  return must(result, "read synthetic AI job status") ?? [];
}

export async function loadAdviceBriefings(cityId: string, exerciseId: string | undefined, eventId: string): Promise<Briefing[]> {
  return must(await db().from("briefings").select("*").eq("city_id", cityId)
    .contains("payload", { exerciseAi: { version: 1, ...(exerciseId ? { exerciseId } : {}), eventId } })
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(50), "read incident AI history") as Briefing[] ?? [];
}

export async function loadLatestAdviceBriefings(cityId: string, ids: string[]): Promise<Briefing[]> {
  if (!ids.length) return [];
  return must(await db().from("briefings").select("*").eq("city_id", cityId).in("id", ids), "read latest incident advice") as Briefing[] ?? [];
}

export async function loadAdviceWindows(cityId: string, ids: string[]): Promise<AdviceWindow[]> {
  if (!ids.length) return [];
  return must(await db().from("briefings").select("id, expires_at:payload->exerciseAi->>expiresAt, recommendations:payload->exerciseAi->recommendations")
    .eq("city_id", cityId).in("id", ids), "read incident advice expiry") as AdviceWindow[] ?? [];
}

/** Renew the same briefing after validation so the original generation time and review records retain their meaning. */
export async function renewAdviceBriefing(briefing: Briefing, details: ExerciseBriefingData, revalidatedAt: string, expiresAt: string) {
  must(await db().from("briefings").update({ payload: { ...briefing.payload, exerciseAi: { ...details, revalidatedAt, expiresAt } } })
    .eq("city_id", briefing.city_id).eq("id", briefing.id).contains("payload", { exerciseAi: {
      exerciseId: details.exerciseId, eventId: details.eventId, eventFingerprint: details.eventFingerprint,
      inputFingerprint: details.inputFingerprint, expiresAt: details.expiresAt,
    } }), "renew verified synthetic advice");
}
