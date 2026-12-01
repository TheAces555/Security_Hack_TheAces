import type { TimelineEntry, TimelineKind } from "@ccc/shared";
import { now } from "./clock.ts";
import { db, must } from "./db.ts";

export interface TimelineInput {
  kind: TimelineKind;
  textHe: string;
  incidentId?: string | null;
  refId?: string | null;
  /** Defaults to the city's (possibly simulated) clock. */
  ts?: Date;
}

/** Appends an entry to the city's timeline. cityId must come from the authenticated identity. */
export async function addTimeline(cityId: string, entry: TimelineInput): Promise<TimelineEntry> {
  return must(
    await db()
      .from("timeline")
      .insert({
        city_id: cityId,
        kind: entry.kind,
        text_he: entry.textHe.slice(0, 1000),
        incident_id: entry.incidentId ?? null,
        ref_id: entry.refId ?? null,
        ts: (entry.ts ?? now(cityId)).toISOString(),
      })
      .select()
      .single(),
    "addTimeline",
  ) as TimelineEntry;
}
