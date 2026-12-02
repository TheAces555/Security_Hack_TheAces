import type { Incident, IncidentStatus, Report, TemporalCriterion, TemporalIssue, TemporalProfile } from "@ccc/shared";

export type TemporalIncident = Pick<Incident, "id" | "city_id" | "domains" | "status" | "resolved_at">;
export type TemporalReport = Pick<Report, "id" | "incident_id" | "city_id" | "event_type" | "domain" | "occurred_at" | "created_at" | "is_duplicate">;

export interface TemporalPolicy {
  horizonMinutes: Record<TemporalProfile, number>;
  statusMultiplier: Record<IncidentStatus, number>;
}

/** Exercise defaults. Horizons and multipliers describe time alone, independent of the reported severity. */
export const temporalPolicy: TemporalPolicy = {
  horizonMinutes: {
    POWER: 120, WATER: 180, TRANSPORT: 120, FIRE: 45, COMMUNICATIONS: 90, CYBER: 180,
    SECURITY: 60, INFRASTRUCTURE: 180, EMERGENCY: 90, OTHER: 240, DEFAULT: 240,
  },
  statusMultiplier: { OPEN: 1, IN_TREATMENT: .75, CONTAINED: .25, RESOLVED: 0 },
};

const MS_PER_MINUTE = 60_000;
const parse = (value: string | null) => value === null ? NaN : Date.parse(value);
const iso = (value: number | undefined) => value === undefined ? null : new Date(value).toISOString();
type DatedReport = { report: TemporalReport; time: number };

function earliest(previous: DatedReport | undefined, report: TemporalReport, time: number) {
  if (!Number.isFinite(time)) return previous;
  return !previous || time < previous.time || (time === previous.time && report.id < previous.report.id)
    ? { report, time } : previous;
}

export function assessTemporalRisk(incident: TemporalIncident, reports: readonly TemporalReport[], asOf: Date, policy = temporalPolicy): TemporalCriterion {
  const evaluatedAt = asOf.getTime();
  if (!Number.isFinite(evaluatedAt)) throw new RangeError("asOf must be a valid timestamp");

  let start: DatedReport | undefined;
  let received: DatedReport | undefined;
  let classified: DatedReport | undefined;
  let hasStartClaim = false;
  for (const report of reports) {
    if (report.city_id !== incident.city_id || report.incident_id !== incident.id || report.is_duplicate) continue;
    hasStartClaim ||= report.occurred_at != null;
    start = earliest(start, report, parse(report.occurred_at));
    received = earliest(received, report, parse(report.created_at));
    if (report.event_type && report.event_type !== "OTHER") classified = earliest(classified, report, parse(report.created_at));
  }

  const anchorType = start?.report.event_type;
  const profile = (anchorType !== "OTHER" ? anchorType : null) ?? classified?.report.event_type
    ?? start?.report.domain ?? received?.report.domain ?? (incident.domains.length === 1 ? incident.domains[0] : undefined)
    ?? anchorType ?? "DEFAULT";
  const horizonMinutes = policy.horizonMinutes[profile];
  const statusMultiplier = policy.statusMultiplier[incident.status];
  if (!Number.isFinite(horizonMinutes) || horizonMinutes <= 0 || !(statusMultiplier >= 0 && statusMultiplier <= 1)) {
    throw new RangeError("Invalid temporal policy horizon or multiplier");
  }

  const closed = incident.status === "RESOLVED";
  const resolvedAt = closed ? incident.resolved_at : null;
  const end = closed ? parse(resolvedAt) : evaluatedAt;
  let issue: TemporalIssue | null = null;
  if (!start) issue = hasStartClaim ? "invalid_start" : "missing_start";
  else if (start.time > evaluatedAt) issue = "future_start";
  else if (closed && resolvedAt === null) issue = "missing_resolution";
  else if (!Number.isFinite(end) || end < start.time) issue = "invalid_resolution";
  else if (end > evaluatedAt) issue = "future_resolution";

  const elapsedMinutes = issue === null && start ? (end - start.time) / MS_PER_MINUTE : null;
  return {
    status: incident.status, startedAt: iso(start?.time), startReportId: start?.report.id ?? null,
    firstReceivedAt: iso(received?.time), resolvedAt, elapsedMinutes, issue, profile, horizonMinutes, statusMultiplier,
    score: elapsedMinutes === null ? null : closed ? 0 : 100 * statusMultiplier * Math.min(1, elapsedMinutes / horizonMinutes),
  };
}
