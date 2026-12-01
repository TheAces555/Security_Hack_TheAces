// Pure mappers from the shared city store (useCityStore, filled under RLS for the logged-in user's city)
// to this screen's view types. No I/O here.
import {
  DOMAIN_HE,
  RESOURCE_TYPE_HE,
  riskLevel,
  type Briefing,
  type City,
  type Incident,
  type IncidentStatus,
  type Report,
  type Resource,
  type ServiceNode,
  type ServiceStatus,
  type SourceChannel,
  type Task,
} from '@ccc/shared';
import type { CrisisEvent, EventStatus, IncomingReport, Severity, StatusOverview } from '../types';

export const STATUS_FROM_DB: Record<IncidentStatus, EventStatus> = {
  OPEN: 'received',
  IN_TREATMENT: 'in_progress',
  CONTAINED: 'monitoring',
  RESOLVED: 'resolved',
};

export const STATUS_TO_DB: Record<EventStatus, IncidentStatus> = {
  received: 'OPEN',
  in_progress: 'IN_TREATMENT',
  monitoring: 'CONTAINED',
  resolved: 'RESOLVED',
};

export const REPORTED_SEVERITY: Record<Severity, 1 | 2 | 3 | 4 | 5> = { critical: 5, high: 4, medium: 3, low: 2 };

function severityFromReported(n: number): Severity {
  if (n >= 5) return 'critical';
  if (n === 4) return 'high';
  if (n === 3) return 'medium';
  return 'low';
}

const SOURCE_LABEL: Record<SourceChannel, string> = {
  PORTAL: 'פורטל גופים חיצוניים',
  API: 'ממשק גוף חיצוני',
  SIMULATOR: 'סימולטור תרחיש',
  MANUAL: 'הזנה ידנית בעירייה',
};

/** Short, human-readable reference for a uuid row (the full id stays in `id`). */
export const shortRef = (id: string) => id.replace(/-/g, '').slice(0, 6).toUpperCase();

/** Attack type stored by the manual form in report.claims.attack_type. */
function attackType(r: Report | undefined): string | undefined {
  const v = r?.claims?.attack_type;
  return typeof v === 'string' && v.trim() ? v : undefined;
}

export function toEvent(
  i: Incident,
  city: City,
  reportsByIncident: Map<string, Report[]>,
  nodeName: Map<string, string>,
  teamByIncident: Map<string, string>,
): CrisisEvent {
  const reports = reportsByIncident.get(i.id) ?? [];
  const first = reports[reports.length - 1]; // oldest report opened the incident
  return {
    id: i.id,
    ref: shortRef(i.id),
    cityCode: city.city_code,
    title: i.title_he,
    category: attackType(first) ?? i.domains.map((d) => DOMAIN_HE[d]).join(', '),
    severity: riskLevel(i.risk_score),
    emergencyLevel: i.risk_score >= 90 ? 4 : undefined,
    status: STATUS_FROM_DB[i.status],
    deptCode: null,
    teamName: teamByIncident.get(i.id),
    location: first?.area_name ?? '',
    affectedServices: i.affected_service_keys.map((k) => nodeName.get(k) ?? k),
    description: first?.description_he || undefined,
    updatedAt: i.updated_at,
    linkedReportIds: reports.map((r) => r.id),
  };
}

export function toReport(r: Report, city: City): IncomingReport {
  return {
    id: r.id,
    ref: shortRef(r.id),
    cityCode: city.city_code,
    sourceDeptCode: '',
    sourceLabel: SOURCE_LABEL[r.source_channel],
    // Untrusted external text: rendered as plain text only.
    text: r.description_he ? `${r.title_he}. ${r.description_he}` : r.title_he,
    severity: severityFromReported(r.reported_severity),
    receivedAt: r.created_at,
    linkedEventId: r.incident_id ?? undefined,
    seen: r.seen_by_city,
  };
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

/** How hard a service is hit, as a share for the impact bars. */
const IMPACT: Record<ServiceStatus, number> = { DOWN: 100, DEGRADED: 60, AT_RISK: 40, RECOVERING: 25, OK: 0 };

const TONES = ['sage', 'sky', 'brown'] as const;

export function toOverview(
  city: City,
  incidents: Incident[],
  nodes: ServiceNode[],
  resources: Resource[],
  briefings: Briefing[],
): StatusOverview {
  const impacted = nodes
    .filter((n) => n.status !== 'OK')
    .sort((a, b) => IMPACT[b.status] - IMPACT[a.status] || b.criticality - a.criticality)
    .slice(0, 5)
    .map((n) => ({ id: n.key, label: n.name_he, percent: IMPACT[n.status] }));

  const byType = new Map<string, { total: number; available: number }>();
  for (const r of resources) {
    const row = byType.get(r.type) ?? { total: 0, available: 0 };
    row.total++;
    if (r.available) row.available++;
    byType.set(r.type, row);
  }
  const available = resources.filter((r) => r.available).length;

  const latest = [...briefings].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  // "What happens next": the nearest prediction of the riskiest open incident (Team C fills these).
  const top = incidents.filter((i) => i.status !== 'RESOLVED').sort((a, b) => b.risk_score - a.risk_score)[0];
  const prediction = [...(top?.predicted_impacts ?? [])].sort((a, b) => a.in_minutes - b.in_minutes)[0];

  return {
    cityCode: city.city_code,
    historicalTotal: 0,
    historicalCounts: { critical: 0, inProgress: 0, received: 0, resolved: 0 },
    opsRoomActiveCount: incidents.filter((i) => i.status !== 'RESOLVED').length,
    systemUptimePercent: nodes.length ? Math.round((nodes.filter((n) => n.status === 'OK').length / nodes.length) * 100) : 100,
    // No response-time measurements in the data model yet.
    responseTimes: [],
    sectorLoad: impacted,
    teamReadiness: {
      readinessPercent: resources.length ? Math.round((available / resources.length) * 100) : 0,
      rows: [...byType].map(([type, v], i) => ({
        id: type,
        label: RESOURCE_TYPE_HE[type as Resource['type']] ?? type,
        count: v.available,
        tone: TONES[i % TONES.length]!,
      })),
    },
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
