/**
 * System-wide situation for the admin. Pure: takes plain rows and returns the summary.
 */
import {
  AGENCY_WINDOW_MINUTES,
  CITY_RANKING_SIZE,
  RECENT_WINDOW_HOURS,
  type AdminSituation,
  type Agency,
  type City,
  type HandlingCounts,
  type HandlingState,
  type Incident,
  type RiskLevel,
  type SituationAgency,
  type SituationCity,
} from "@ccc/shared";

export type SituationIncident = Pick<Incident, "id" | "city_id" | "status" | "created_at" | "resolved_at"> & { risk_band: RiskLevel | null };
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
}

export function handlingState(status: Incident["status"]): HandlingState {
  if (status === "OPEN") return "untreated";
  return status === "RESOLVED" ? "handled" : "in_progress";
}

const noHandling = (): HandlingCounts => ({ untreated: 0, in_progress: 0, handled: 0 });

/** Mean time from creation to resolution over the resolved incidents given; others are ignored. */
export function handlingTime(incidents: SituationIncident[]): { count: number; averageMs: number | null } {
  const durations = incidents
    .filter((i) => i.status === "RESOLVED" && i.resolved_at)
    .map((i) => Math.max(0, Date.parse(i.resolved_at!) - Date.parse(i.created_at)));
  return { count: durations.length, averageMs: durations.length ? durations.reduce((s, d) => s + d, 0) / durations.length : null };
}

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
    const own = input.incidents.filter((i) => i.city_id === c.id);
    const handling = noHandling();
    for (const i of own) handling[handlingState(i.status)]++;
    const time = handlingTime(own);
    const recent = recentByCity.get(c.id) ?? 0;
    return { ...c, incident_count: own.length, handling, handled_count: time.count, avg_handling_ms: time.averageMs, recent_count: recent, hotspot: isHotspot(recent, recentCounts) };
  });

  // Ties are broken by city code, so the order stays stable between refreshes.
  const byCode = (a: SituationCity, b: SituationCity) => a.city_code.localeCompare(b.city_code);
  cities.sort((a, b) => b.incident_count - a.incident_count || byCode(a, b));
  const fewest = [...cities].sort((a, b) => a.incident_count - b.incident_count || byCode(a, b));
  const topIds = (list: SituationCity[]) => list.slice(0, CITY_RANKING_SIZE).map((c) => c.id);

  const windowStart = now.getTime() - AGENCY_WINDOW_MINUTES * 60_000;
  const inWindow = (at: string | null) => at !== null && Date.parse(at) >= windowStart;
  const incidentById = new Map(input.incidents.map((i) => [i.id, i]));
  const agencies: SituationAgency[] = input.agencies.map((a) => {
    const reports = input.reports.filter((r) => r.agency_id === a.id);
    // Several reports on one incident count once; a report not yet linked to an incident counts by itself.
    const recentReports = reports.filter((r) => inWindow(r.created_at));
    const reported = new Set(recentReports.flatMap((r) => (r.incident_id ? [r.incident_id] : []))).size + recentReports.filter((r) => !r.incident_id).length;
    const handled = [...new Set(reports.map((r) => r.incident_id))].flatMap((id) => {
      const incident = id ? incidentById.get(id) : undefined;
      return incident && incident.status === "RESOLVED" && inWindow(incident.resolved_at) ? [incident] : [];
    });
    return { ...a, reported_count: reported, handled_count: handled.length, avg_handling_ms: handlingTime(handled).averageMs };
  });
  agencies.sort((a, b) => b.reported_count - a.reported_count || b.handled_count - a.handled_count || a.agency_code.localeCompare(b.agency_code));

  const openIncidents = input.incidents.filter((i) => i.status !== "RESOLVED");
  return {
    generated_at: now.toISOString(),
    totals: {
      cities: cities.length,
      active_agencies: agencies.filter((a) => a.active).length,
      open_incidents: openIncidents.length,
      critical_open: openIncidents.filter((i) => i.risk_band === "critical").length,
      untreated: openIncidents.filter((i) => i.status === "OPEN").length,
    },
    cities,
    most_incidents: topIds(cities),
    fewest_incidents: topIds(fewest),
    agencies,
  };
}
