/**
 * System-wide situation for the admin. Pure: takes plain rows and returns the summary.
 */
import {
  RECENT_WINDOW_HOURS,
  riskLevel,
  type AdminSituation,
  type Agency,
  type City,
  type HandlingCounts,
  type HandlingState,
  type Incident,
  type RiskCounts,
  type SituationAgency,
  type SituationCity,
} from "@ccc/shared";

export type SituationIncident = Pick<Incident, "id" | "city_id" | "risk_score" | "status" | "created_at">;
export interface SituationReport {
  agency_id: string | null;
  incident_id: string | null;
  created_at: string;
}

export interface SituationInput {
  cities: Pick<City, "id" | "city_code" | "name_he" | "center_lat" | "center_lng">[];
  agencies: Pick<Agency, "id" | "agency_code" | "name_he" | "category" | "active">[];
  incidents: SituationIncident[];
  reports: SituationReport[];
  access: { agency_id: string; city_id: string }[];
  profiles: { agency_id: string | null }[];
}

export function handlingState(status: Incident["status"]): HandlingState {
  if (status === "OPEN") return "untreated";
  return status === "RESOLVED" ? "handled" : "in_progress";
}

const noRisk = (): RiskCounts => ({ critical: 0, high: 0, medium: 0, low: 0 });
const noHandling = (): HandlingCounts => ({ untreated: 0, in_progress: 0, handled: 0 });

/**
 * A city is a hotspot when it opened incidents recently and either has the most of any city,
 * or more than the average over all cities.
 */
export function isHotspot(count: number, allCounts: number[]): boolean {
  if (count === 0) return false;
  const average = allCounts.reduce((s, n) => s + n, 0) / allCounts.length;
  return count === Math.max(...allCounts) || count > average;
}

export function buildSituation(input: SituationInput, now: Date = new Date()): AdminSituation {
  const since = now.getTime() - RECENT_WINDOW_HOURS * 3_600_000;
  const recentByCity = new Map(
    input.cities.map((c) => [c.id, input.incidents.filter((i) => i.city_id === c.id && Date.parse(i.created_at) >= since).length]),
  );
  const recentCounts = [...recentByCity.values()];

  const cities: SituationCity[] = input.cities.map((c) => {
    const openByLevel = noRisk();
    const handling = noHandling();
    let worst: number | null = null;
    for (const i of input.incidents) {
      if (i.city_id !== c.id) continue;
      handling[handlingState(i.status)]++;
      if (i.status === "RESOLVED") continue;
      openByLevel[riskLevel(i.risk_score)]++;
      worst = Math.max(worst ?? 0, i.risk_score);
    }
    const recent = recentByCity.get(c.id) ?? 0;
    return { ...c, open_by_level: openByLevel, handling, worst_open_score: worst, recent_count: recent, hotspot: isHotspot(recent, recentCounts) };
  });

  // Most severe first: worst open score, then number of critical, then number of open incidents.
  const openCount = (c: SituationCity) => c.handling.untreated + c.handling.in_progress;
  cities.sort(
    (a, b) =>
      (b.worst_open_score ?? -1) - (a.worst_open_score ?? -1) ||
      b.open_by_level.critical - a.open_by_level.critical ||
      openCount(b) - openCount(a) ||
      a.city_code.localeCompare(b.city_code),
  );

  const incidentById = new Map(input.incidents.map((i) => [i.id, i]));
  const agencies: SituationAgency[] = input.agencies.map((a) => {
    const reports = input.reports.filter((r) => r.agency_id === a.id);
    const handling = noHandling();
    // An incident with several reports from the same agency counts once for that agency.
    for (const id of new Set(reports.map((r) => r.incident_id))) {
      const incident = id ? incidentById.get(id) : undefined;
      if (incident) handling[handlingState(incident.status)]++;
    }
    return {
      ...a,
      city_count: input.access.filter((x) => x.agency_id === a.id).length,
      user_count: input.profiles.filter((p) => p.agency_id === a.id).length,
      report_count: reports.length,
      last_report_at: reports.reduce<string | null>((latest, r) => (latest === null || r.created_at > latest ? r.created_at : latest), null),
      handling,
    };
  });
  agencies.sort((a, b) => b.handling.untreated - a.handling.untreated || a.agency_code.localeCompare(b.agency_code));

  const sum = (f: (c: SituationCity) => number) => cities.reduce((s, c) => s + f(c), 0);
  return {
    generated_at: now.toISOString(),
    totals: {
      cities: cities.length,
      active_agencies: agencies.filter((a) => a.active).length,
      open_incidents: sum(openCount),
      critical_open: sum((c) => c.open_by_level.critical),
      untreated: sum((c) => c.handling.untreated),
    },
    cities,
    agencies,
  };
}
