import { createHash } from "node:crypto";
import { REPORT_EVENT_TYPE_HE, SERVICE_STATUSES, type Contradiction, type Incident, type Report, type Resource, type Task } from "@ccc/shared";
import type { CascadeNode, VerifiedServiceObservation } from "../analysis/cascade.ts";
import { proposeResourceAllocation } from "../analysis/greedyAllocation.ts";
import { assessCityRisk } from "../analysis/mcdm.ts";
import { INCIDENT_WORKFLOW_PROVENANCE } from "./decisionAdapter.ts";
import { syntheticReport } from "./exerciseScenario.ts";
import { assembleIncidentAdvice } from "./incidentAdviceSnapshot.ts";

export type IncidentWorkflowSnapshot = {
  token: string; incidents: Incident[]; reports: Report[]; contradictions: Contradiction[];
  nodes: (CascadeNode & { name_he: string })[]; catalogueKeys: string[]; observations: VerifiedServiceObservation[]; tasks: Task[]; resources: Resource[];
};

const modelCity = "incident-workflow";
const alias = (kind: string, id: string) => `${kind}_${createHash("sha256").update(kind + ":" + id).digest("hex").slice(0, 24)}`;
const service = (key: string) => alias("service", key);
const statuses = new Set<string>(SERVICE_STATUSES);
const knownBasis = (basis: string | null) => !!basis?.trim() && !["לא ידוע", "לא ידועה", "unknown", "n/a"].includes(basis.trim().toLowerCase());
const fixedFusionReasons = new Set([
  "בדיקת שיוך: המזהים מפנים לאירועים שונים", "בדיקת שיוך: מזהי אירוע חיצוניים שונים מאותו מקור",
  "בדיקת שיוך: מזהה משותף ופרטי דיווח שאינם תואמים", "שיוך לפי מזהה אירוע באותה עיר",
  "לא נמצאה התאמה מספקת לדיווחים קודמים", "בדיקת שיוך: נמצאו כמה אירועים עם התאמה דומה",
  "מיקום תואם", "שירותים משותפים", "השוואת מועדי התחלה מדווחים", "חלון לפי זמני קליטה",
]);

function reportClaims(report: Report): Report["claims"] {
  const result: Report["claims"] = {};
  const total = report.claims["impact.basis_total"];
  if (typeof total === "number") result["impact.basis_total"] = total;
  for (const [key, value] of Object.entries(report.claims)) {
    const match = /^service\.([a-z0-9_]+)\.(status|affected)$/.exec(key.trim().toLowerCase());
    if (!match) continue;
    if (match[2] === "affected" && typeof value === "boolean") result[`service.${service(match[1]!)}.affected`] = value;
    if (match[2] === "status" && typeof value === "string" && statuses.has(value.trim().toUpperCase())) {
      result[`service.${service(match[1]!)}.status`] = value.trim().toUpperCase();
    }
  }
  return result;
}

/** Build the existing decision contract from engine results, with an explicit field allowlist. */
export function buildIncidentWorkflowAdvice(snapshot: IncidentWorkflowSnapshot, cityId: string, asOf: Date) {
  const localIncidents = snapshot.incidents.filter((item) => item.city_id === cityId);
  const ids = new Map(localIncidents.map((item) => [item.id, alias("event", item.id)]));
  const reports = snapshot.reports.flatMap((item) => {
    if (item.city_id !== cityId || item.is_duplicate) return [];
    const incidentId = ids.get(item.incident_id ?? "");
    if (!incidentId) return [];
    return [syntheticReport(alias("report", item.id), "דיווח", {
      city_id: modelCity, incident_id: incidentId, source_channel: item.source_channel, fusion_source: null,
      agency_id: item.agency_id ? alias("source", item.agency_id) : null,
      submitted_by: item.submitted_by ? "municipal-source" : null, domain: item.domain, event_type: item.event_type,
      occurred_at: item.occurred_at, observed_at: item.observed_at, created_at: item.created_at, reported_status: item.reported_status,
      reported_source: item.reported_source, verification_level: item.verification_level, reported_severity: item.reported_severity,
      impact_value: item.impact_value, impact_unit: item.impact_unit, impact_basis: knownBasis(item.impact_basis) ? "תחום השפעה מדווח" : null,
      area_name: null, description_he: "", external_report_id: null,
      affected_asset_keys: item.affected_asset_keys.map(service), claims: reportClaims(item), confidence: item.confidence,
    })];
  });
  const reportIds = new Set(reports.map((item) => item.id));
  const incidents = localIncidents.map((item) => {
    const id = ids.get(item.id)!;
    const type = reports.find((report) => report.incident_id === id && report.event_type)?.event_type;
    return { id, city_id: modelCity, title_he: type ? `אירוע · ${REPORT_EVENT_TYPE_HE[type]}` : "אירוע",
      domains: item.domains, status: item.status, resolved_at: item.resolved_at, affected_service_keys: item.affected_service_keys.map(service),
      correlation_reasons: item.correlation_reasons.filter((reason) => fixedFusionReasons.has(reason)
        || /^שיוך לפי ראיות: התאמה \d{1,3}\.\d%, כיסוי \d{1,3}\.\d%$/.test(reason)),
    };
  });
  const contradictions = snapshot.contradictions.flatMap((item) => {
    const id = ids.get(item.incident_id);
    const a = alias("report", item.report_a);
    const b = alias("report", item.report_b);
    if (item.city_id !== cityId || !id || !reportIds.has(a) || !reportIds.has(b)) return [];
    return [{ id: alias("conflict", item.id), city_id: modelCity, incident_id: id, report_a: a, report_b: b,
      claim_key: alias("claim", item.claim_key), description_he: "זוהתה סתירה בין דיווחים", verification_task_id: null,
      resolved: item.resolved, resolution_note: null, created_at: item.created_at }];
  });
  const cityNodes = snapshot.nodes.filter((item) => item.city_id === cityId);
  const nodes = cityNodes.map((item) => ({
    city_id: modelCity, key: service(item.key), depends_on: item.depends_on.map(service), criticality: item.criticality,
    backup_type: item.backup_type?.trim() ? "גיבוי מתועד" : null,
    backup_minutes_remaining: item.backup_minutes_remaining,
  }));
  /** The aliased key goes to the AI/engines; the real catalog name is for the human-facing recommendation panel only. */
  const serviceNames = new Map(cityNodes.map((item) => [service(item.key), item.name_he]));
  const cityResources = snapshot.resources.filter((item) => item.city_id === cityId);
  const resources = cityResources.map((item) => ({
    id: alias("resource", item.id), city_id: modelCity, name_he: `משאב ${alias("resource", item.id).slice(-5)}`,
    type: item.type, available: item.available, assignment_capacity: item.assignment_capacity,
    created_at: item.created_at, lat: null, lng: null,
  }));
  /** Real names for the human-facing panel only; the engines and the AI only ever see the aliased placeholder above. */
  const resourceNames = new Map(cityResources.map((item) => [alias("resource", item.id), item.name_he]));
  const cityTasks = snapshot.tasks.filter((item) => item.city_id === cityId && ids.has(item.incident_id));
  const taskNames = new Map(cityTasks.map((item) => [alias("task", item.id), item.title_he]));
  const tasks = cityTasks.map((item) => {
    const id = ids.get(item.incident_id)!;
    return { id: alias("task", item.id), city_id: modelCity, incident_id: id, title_he: `משימה ${alias("task", item.id).slice(-5)}`,
      priority: item.priority, assigned_resource_id: item.assigned_resource_id ? alias("resource", item.assigned_resource_id) : null,
      required_resource_types: item.required_resource_types, status: item.status, origin: item.origin, due_at: null,
      created_at: item.created_at, updated_at: item.updated_at };
  });
  const observations = snapshot.observations.flatMap((item) => {
    const id = ids.get(item.incident_id);
    if (item.city_id !== cityId || !id || Date.parse(item.ts) > asOf.getTime()) return [];
    return [{ id: alias("observation", item.id), city_id: modelCity, incident_id: id, service_key: service(item.service_key),
      observed_service_status: item.observed_service_status, ts: item.ts, created_at: item.created_at }];
  });
  const { incidentCriteria: criteria, ...risk } = assessCityRisk({
    cityId: modelCity, incidents, reports, nodes, catalogueKeys: snapshot.catalogueKeys.map(service), observations, asOf,
  });
  const allocation = proposeResourceAllocation({ cityId: modelCity, risk, incidents, tasks, resources });
  const matches = reports.map((item) => ({ reportId: item.id, incidentId: item.incident_id,
    reasons: incidents.find((incident) => incident.id === item.incident_id)?.correlation_reasons ?? [] }))
    .flatMap((item) => item.incidentId ? [{ ...item, incidentId: item.incidentId }] : []);
  const advice = assembleIncidentAdvice({
    scenarioId: "SYN-INCIDENT-WORKFLOW-V1", asOf: asOf.toISOString(), incidents, reports, matches, contradictions,
    risk, allocation, criteria, tasks, resources, nodes,
  }, Object.fromEntries(nodes.map((node) => [node.key, {
    nameHe: serviceNames.get(node.key) ?? node.key, criticality: node.criticality,
    backupType: node.backup_type, backupMinutes: node.backup_minutes_remaining,
  }])), INCIDENT_WORKFLOW_PROVENANCE, (id) => observations.filter((item) => item.incident_id === id).map((item) => item.id),
    { resource: resourceNames, task: taskNames });
  const events = new Map(advice.events.map((event) => [event.id, event]));
  return new Map([...ids].flatMap(([id, key]) => {
    const event = events.get(key);
    return event ? [[id, event] as const] : [];
  }));
}
