/**
 * The agency's board. OWNER: Team A. Pure: takes the agency's own report rows.
 * An agency may learn only the handling state of what it reported, so nothing else
 * from the incident (title, score, services) is accepted here.
 */
import type { AgencyBoardItem, Incident, Report } from "@ccc/shared";
import { handlingState } from "../admin/situation.ts";

export type AgencyBoardRow = Pick<Report, "id" | "incident_id" | "title_he" | "reported_severity" | "created_at" | "seen_by_city"> & {
  cities: { city_code: string; name_he: string } | null;
  incidents: Pick<Incident, "status" | "resolved_at"> | null;
};

/** One item per incident (the agency's latest report on it), newest first. */
export function buildAgencyBoard(rows: AgencyBoardRow[]): AgencyBoardItem[] {
  const items = new Map<string, AgencyBoardItem>();
  for (const r of [...rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))) {
    const id = r.incident_id ?? r.id;
    if (items.has(id)) continue;
    const state = r.incidents ? handlingState(r.incidents.status) : "untreated";
    items.set(id, {
      id,
      titleHe: r.title_he,
      cityCode: r.cities?.city_code ?? "",
      cityNameHe: r.cities?.name_he ?? "",
      reportedSeverity: r.reported_severity,
      reportedAt: r.created_at,
      state,
      resolvedAt: state === "handled" ? (r.incidents?.resolved_at ?? null) : null,
      // A status can be changed from the city's table without opening the report.
      seenByCity: r.seen_by_city || state !== "untreated",
    });
  }
  return [...items.values()];
}
