/**
 * Which incidents must stay on screen until someone acknowledges them (Team A).
 * Derived from the current data, not from live events, so an alert that arrived while nobody was
 * connected still appears at the next sign-in. Acknowledging marks the reports as seen for the city.
 */
import type { Incident, IncidentRiskResult, Report } from "@ccc/shared";

export interface CriticalAlert {
  incident: Incident;
  risk: IncidentRiskResult;
  /** The unseen external reports of this incident; acknowledging marks them seen. */
  reports: Report[];
  /** False when the city had already seen an earlier report of the same incident. */
  isNew: boolean;
}

export function criticalAlerts(incidents: Incident[], reports: Report[], risks: ReadonlyMap<string, IncidentRiskResult>): CriticalAlert[] {
  return incidents
    .flatMap((incident) => {
      const risk = risks.get(incident.id);
      if (incident.status === "RESOLVED" || risk?.band !== "critical" || risk.rank === null) return [];
      const own = reports.filter((r) => r.incident_id === incident.id && !r.is_duplicate);
      const unseen = own.filter((r) => !r.seen_by_city && r.source_channel !== "MANUAL");
      return unseen.length ? [{ incident, risk, reports: unseen, isNew: own.every((r) => !r.seen_by_city) }] : [];
    })
    .sort((a, b) => (a.risk.rank ?? Infinity) - (b.risk.rank ?? Infinity));
}

/** "התקבל אירוע סייבר חדש" for cyber incidents, a general title for other domains. */
export const newIncidentHeading = (i: Pick<Incident, "domains">) => (i.domains.includes("CYBER") ? "התקבל אירוע סייבר חדש" : "התקבל אירוע חדש");
