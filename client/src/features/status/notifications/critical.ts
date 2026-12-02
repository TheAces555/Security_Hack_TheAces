/**
 * Which incidents must stay on screen until someone acknowledges them (Team A).
 * Derived from the current data, not from live events, so an alert that arrived while nobody was
 * connected still appears at the next sign-in. Acknowledging marks the reports as seen for the city.
 */
import { riskLevel, type Incident, type Report } from "@ccc/shared";

export interface CriticalAlert {
  incident: Incident;
  /** The unseen external reports of this incident; acknowledging marks them seen. */
  reports: Report[];
  /** False when the city had already seen an earlier report of the same incident. */
  isNew: boolean;
}

export function criticalAlerts(incidents: Incident[], reports: Report[]): CriticalAlert[] {
  return incidents
    .filter((i) => i.status !== "RESOLVED" && riskLevel(i.risk_score) === "critical")
    .map((incident) => {
      const own = reports.filter((r) => r.incident_id === incident.id && !r.is_duplicate);
      const unseen = own.filter((r) => !r.seen_by_city && r.source_channel !== "MANUAL");
      return { incident, reports: unseen, isNew: own.every((r) => !r.seen_by_city) };
    })
    .filter((a) => a.reports.length > 0)
    .sort((a, b) => (b.incident.risk_score ?? -1) - (a.incident.risk_score ?? -1) || a.incident.created_at.localeCompare(b.incident.created_at));
}

/** "התקבל אירוע סייבר חדש" for cyber incidents, a general title for other domains. */
export const newIncidentHeading = (i: Pick<Incident, "domains">) => (i.domains.includes("CYBER") ? "התקבל אירוע סייבר חדש" : "התקבל אירוע חדש");
