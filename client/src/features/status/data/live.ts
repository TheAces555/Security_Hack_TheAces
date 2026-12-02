// Pure mappers from the shared city store (useCityStore, filled under RLS for the logged-in user's city)
// to this screen's view types. No I/O here.
import {
  reportCategory,
  riskLevel,
  type Briefing,
  type City,
  type Incident,
  type IncidentStatus,
  type Report,
  type Resource,
  type ServiceNode,
  type StructuredReportSubmission,
  type Task,
} from '@ccc/shared';
import type { CrisisEvent, EventStatus, NewEventInput, StatusOverview } from '../types';
import { parseLocalDateTime } from '../utils/validation';

export const STATUS_FROM_DB: Record<IncidentStatus, EventStatus> = {
  OPEN: 'received',
  IN_TREATMENT: 'in_progress',
  CONTAINED: 'in_progress', // no longer offered; shown as being handled
  RESOLVED: 'resolved',
};

export const STATUS_TO_DB: Record<EventStatus, IncidentStatus> = {
  received: 'OPEN',
  in_progress: 'IN_TREATMENT',
  resolved: 'RESOLVED',
};

/** The "add event" form → report payload. Used by the city screen and the agency portal. */
export function toReportPayload(v: Omit<NewEventInput, 'cityCode'>): StructuredReportSubmission {
  if (!v.eventType) throw new Error('יש לבחור סוג אירוע');
  const occurredAt = parseLocalDateTime(v.occurredAt);
  if (v.occurredAt && !occurredAt) throw new Error('מועד תחילת האירוע לא תקין');
  const observedAt = parseLocalDateTime(v.observedAt);
  if (v.observedAt && !observedAt) throw new Error('מועד התצפית לא תקין');
  return {
    eventType: v.eventType,
    externalReportId: v.externalReportId,
    attackType: v.eventType === 'CYBER' ? v.attackType.trim() || null : null,
    occurredAt: occurredAt?.toISOString() ?? null,
    observedAt: observedAt?.toISOString() ?? null,
    titleHe: v.title.trim(),
    descriptionHe: v.description?.trim() || undefined,
    areaName: v.location.trim() || undefined,
    // Exact point from the map picker, when one was set.
    lat: v.pin?.lat,
    lng: v.pin?.lng,
    affectedAssetKeys: v.affectedServices ?? [],
    reportedSeverity: v.severity,
    reportedStatus: v.reportedStatus || null,
    reportedSource: v.reportedSource || null,
    verificationLevel: v.verificationLevel || null,
    impact: { value: v.impactValue.trim() ? Number(v.impactValue) : null, unit: v.impactUnit || null, basis: v.impactBasis?.trim() || null },
  };
}

/** Short, human-readable reference for a uuid row (the full id stays in `id`). */
export const shortRef = (id: string) => id.replace(/-/g, '').slice(0, 6).toUpperCase();

export function toEvent(
  i: Incident,
  city: City,
  reportsByIncident: Map<string, Report[]>,
  nodeName: Map<string, string>,
  teamByIncident: Map<string, string>,
  contradictedIncidentIds: ReadonlySet<string>,
): CrisisEvent {
  const reports = reportsByIncident.get(i.id) ?? [];
  const first = reports[reports.length - 1]; // oldest report opened the incident
  return {
    id: i.id,
    ref: shortRef(i.id),
    cityCode: city.city_code,
    title: i.title_he,
    category: reportCategory(first, i.domains),
    severity: riskLevel(i.risk_score),
    emergencyLevel: i.risk_score !== null && i.risk_score >= 90 ? 4 : undefined,
    status: STATUS_FROM_DB[i.status],
    deptCode: null,
    teamName: teamByIncident.get(i.id),
    location: first?.area_name ?? '',
    affectedServices: i.affected_service_keys.map((k) => nodeName.get(k) ?? k),
    description: first?.description_he || undefined,
    createdAt: i.created_at,
    resolvedAt: i.resolved_at ?? null,
    updatedAt: i.updated_at,
    linkedReportIds: reports.map((r) => r.id),
    unseenReportIds: reports.filter((r) => !r.seen_by_city && !r.is_duplicate).map((r) => r.id),
    hasUnseen: reports.some((r) => !r.seen_by_city && !r.is_duplicate),
    hasOpenContradiction: contradictedIncidentIds.has(i.id),
  };
}

/** Incidents with at least one unresolved contradiction between two of their reports. */
export function incidentsWithOpenContradiction(contradictions: { incident_id: string; resolved: boolean }[]): Set<string> {
  return new Set(contradictions.filter((c) => !c.resolved).map((c) => c.incident_id));
}

/** Name of the resource assigned to the first open task of each incident. */
export function teamsByIncident(tasks: Task[], resources: Resource[]): Map<string, string> {
  const name = new Map(resources.map((r) => [r.id, r.name_he]));
  const out = new Map<string, string>();
  for (const t of tasks) {
    if (t.status === 'DONE' || !t.assigned_resource_id || out.has(t.incident_id)) continue;
    const n = name.get(t.assigned_resource_id);
    if (n) out.set(t.incident_id, n);
  }
  return out;
}

/**
 * How the damage of the open incidents splits across services. Every (incident, affected service) pair is one hit,
 * so an incident that hurts water and internet gives each 50%. Percentages use largest remainders so they sum to 100.
 */
export function damageShare(incidents: Incident[], nodes: ServiceNode[]): StatusOverview['sectorLoad'] {
  const nameOf = new Map(nodes.map((n) => [n.key, n.name_he]));
  const hits = new Map<string, number>();
  for (const i of incidents) {
    if (i.status === 'RESOLVED') continue;
    for (const key of new Set(i.affected_service_keys)) hits.set(key, (hits.get(key) ?? 0) + 1);
  }
  const total = [...hits.values()].reduce((a, b) => a + b, 0);
  if (total === 0) return [];

  const rows = [...hits].map(([key, count]) => {
    const exact = (count / total) * 100;
    return { id: key, label: nameOf.get(key) ?? key, count, percent: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let missing = 100 - rows.reduce((a, r) => a + r.percent, 0);
  for (const r of [...rows].sort((a, b) => b.rest - a.rest)) {
    if (missing-- <= 0) break;
    r.percent++;
  }
  return rows
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'he'))
    .map(({ id, label, count, percent }) => ({ id, label, count, percent }));
}

export function toOverview(
  city: City,
  incidents: Incident[],
  nodes: ServiceNode[],
  briefings: Briefing[],
  responseTime: StatusOverview['responseTime'],
): StatusOverview {
  const impacted = damageShare(incidents, nodes);

  const latest = briefings.filter((briefing) => !briefing.payload.exerciseAi).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  // "What happens next": the nearest prediction of the riskiest open incident (Team C fills these).
  const top = incidents.filter((i) => i.status !== 'RESOLVED').sort((a, b) => (b.risk_score ?? -1) - (a.risk_score ?? -1))[0];
  const prediction = [...(top?.predicted_impacts ?? [])].sort((a, b) => a.in_minutes - b.in_minutes)[0];

  return {
    cityCode: city.city_code,
    opsRoomActiveCount: incidents.filter((i) => i.status !== 'RESOLVED').length,
    systemUptimePercent: nodes.length ? Math.round((nodes.filter((n) => n.status === 'OK').length / nodes.length) * 100) : 100,
    responseTime,
    sectorLoad: impacted,
    aiInsights: latest
      ? {
          updatedAt: latest.created_at,
          riskAssessment: prediction
            ? {
                text: `בעוד ${prediction.in_minutes} דקות: ${prediction.text_he} (סבירות {percent})`,
                percent: Math.round(prediction.likelihood * 100),
              }
            : null,
          relatedEvents: latest.payload.facts?.[0]?.text_he ?? latest.payload.summary_he,
          recommendedPriority: latest.payload.options?.[0]?.title_he ?? null,
        }
      : null,
  };
}
