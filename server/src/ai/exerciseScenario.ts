import type { Contradiction, IncidentStatus, Report, Resource, ServiceStatus, Task } from "@ccc/shared";
import type { CascadeNode, VerifiedServiceObservation } from "../analysis/cascade.ts";
import { detectConflicts } from "../analysis/conflicts.ts";
import { matchReport } from "../analysis/fusion.ts";
import { proposeResourceAllocation } from "../analysis/greedyAllocation.ts";
import { assessCityRisk, type RiskIncident } from "../analysis/mcdm.ts";

export const EXERCISE_ID = "SYN-CITY-UTILITIES-V1";
export const EXERCISE_PROVENANCE = "bundled-synthetic-fixture-v1";
const cityId = "synthetic-exercise-city";
const start = "2026-08-01T10:00:00.000Z";
const observation = "2026-08-01T10:05:00.000Z";
const asOf = "2026-08-01T11:00:00.000Z";

export function syntheticReport(id: string, title: string, fields: Partial<Report>): Report {
  return {
    id, title_he: title, city_id: cityId, agency_id: null, submitted_by: null, source_channel: "SIMULATOR",
    occurred_at: start, observed_at: observation, domain: "INFRASTRUCTURE", event_type: "POWER", attack_type: null,
    reported_status: "ACTIVE", reported_source: "FIELD_TEAM", verification_level: "REPORTED", impact_value: null, impact_unit: null,
    impact_basis: null, external_report_id: id, external_event_id: null, related_incident_id: null, fusion_source: null,
    description_he: "דיווח בתרחיש סינתטי קבוע", lat: null, lng: null, area_name: "מתחם תרגיל א׳", affected_asset_keys: [],
    reported_severity: 4, claims: {}, confidence: 0.7, incident_id: null, is_duplicate: false, seen_by_city: true, created_at: observation,
    ...fields,
  };
}

export function syntheticService(key: string, criticality: CascadeNode["criticality"], depends_on: string[] = []): CascadeNode {
  return { key, city_id: cityId, criticality, depends_on, backup_type: null, backup_minutes_remaining: null };
}

export function syntheticTask(id: string, incident_id: string, title_he: string, required_resource_types: Task["required_resource_types"]): Task {
  return { id, city_id: cityId, incident_id, title_he, required_resource_types, assigned_resource_id: null, priority: "HIGH",
    status: "OPEN", origin: "MANUAL", due_at: null, created_at: start, updated_at: start };
}

/** Fixed authored exercise inputs. No city request, repository database row or user text enters this builder. */
export function calculateExercise() {
  const incoming = [
    syntheticReport("R1", "הפסקת חשמל בתרגיל", { affected_asset_keys: ["exercise_power", "exercise_hub"], impact_value: 200,
      impact_unit: "HOUSEHOLDS", impact_basis: "מתחם תרגיל א׳", claims: { "impact.basis_total": 800, "service.exercise_power.status": "DOWN" } }),
    syntheticReport("R2", "דיווח נוסף על החשמל בתרגיל", { affected_asset_keys: ["exercise_power", "exercise_hub"], reported_source: "MUNICIPAL_HOTLINE",
      reported_status: "OPERATIONAL", claims: { "service.exercise_power.status": "OK" } }),
    syntheticReport("R3", "ירידת לחץ מים בתרגיל", { event_type: "WATER", affected_asset_keys: ["exercise_water", "exercise_hub"],
      impact_unit: "PERCENT", impact_value: 35, reported_severity: 3 }),
    syntheticReport("R4", "דיווח תחבורה ללא פירוט בתרגיל", { event_type: "TRANSPORT", occurred_at: null, observed_at: null, area_name: null,
      reported_status: null, reported_source: null, verification_level: null, reported_severity: null }),
  ];
  const nodes = [syntheticService("exercise_power", 5), syntheticService("exercise_hub", 3, ["exercise_power"]),
    syntheticService("exercise_water", 5), syntheticService("exercise_comms", 4, ["exercise_hub", "exercise_water"])];
  const tasks = [syntheticTask("T1", "E-R1", "בדיקת דיווח החשמל בתרגיל", ["FIELD_TEAM"]),
    syntheticTask("T2", "E-R1", "בדיקת מצב מתחם התרגיל", ["FIELD_TEAM"]), syntheticTask("T3", "E-R3", "בדיקת דיווח המים בתרגיל", ["TECHNICIAN"])];
  const resources: Resource[] = [
    { id: "F1", city_id: cityId, name_he: "צוות תרגיל א׳", type: "FIELD_TEAM", available: true, assignment_capacity: 1, created_at: start, lat: null, lng: null },
    { id: "F2", city_id: cityId, name_he: "טכנאי תרגיל ב׳", type: "TECHNICIAN", available: null, assignment_capacity: null, created_at: start, lat: null, lng: null },
  ];
  return evaluateExercise({ scenarioId: EXERCISE_ID, cityId, asOf, incoming, nodes, resources, buildTasks: () => tasks });
}

interface ExerciseInputs {
  scenarioId: string;
  cityId: string;
  asOf: string;
  incoming: Report[];
  nodes: CascadeNode[];
  resources: Resource[];
  buildTasks: (reports: readonly Report[]) => Task[];
  controls?: SyntheticExerciseControl[];
}

export type SyntheticExerciseControl = { eventId: string; beforeReport: number; at: string; id: string } & (
  { kind: "status"; status: IncidentStatus } |
  { kind: "verification"; serviceKey: string; status: Extract<ServiceStatus, "DOWN" | "DEGRADED" | "OK"> }
);

export function evaluateExercise({ scenarioId, cityId, asOf, incoming, nodes, resources, buildTasks, controls = [] }: ExerciseInputs) {
  const incidents: Array<RiskIncident & { correlation_reasons: string[] }> = [];
  const reports: Report[] = [];
  const contradictions: Contradiction[] = [];
  const matches = [];
  const observations: VerifiedServiceObservation[] = [];
  let nextControl = 0;
  const applyControls = () => {
    while (controls[nextControl]?.beforeReport === reports.length) {
      const control = controls[nextControl++]!;
      const incident = incidents.find((item) => item.id === control.eventId);
      if (!incident) throw new Error("Invalid synthetic incident control target");
      if (control.kind === "status") {
        incident.status = control.status;
        incident.resolved_at = control.status === "RESOLVED" ? control.at : null;
      } else {
        observations.push({ id: control.id, city_id: cityId, incident_id: incident.id, service_key: control.serviceKey,
          observed_service_status: control.status, ts: control.at, created_at: control.at });
      }
    }
  };
  for (const input of incoming) {
    applyControls();
    const decision = matchReport(input, incidents, reports);
    if (!decision.incidentId) incidents.push({ id: `E-${input.id}`, city_id: cityId, title_he: input.title_he,
      domains: input.domain ? [input.domain] : [], status: "OPEN", resolved_at: null, affected_service_keys: input.affected_asset_keys,
      correlation_reasons: decision.reasons });
    const incidentId = decision.incidentId ?? `E-${input.id}`;
    matches.push({ reportId: input.id, incidentId, created: decision.incidentId === null, reasons: decision.reasons });
    const target = incidents.find((incident) => incident.id === incidentId)!;
    target.affected_service_keys = [...new Set([...target.affected_service_keys, ...input.affected_asset_keys])].sort();
    target.correlation_reasons = [...new Set([...target.correlation_reasons, ...decision.reasons])];
    for (const conflict of detectConflicts(input, reports, incidentId)) {
      contradictions.push({ id: `C-${contradictions.length + 1}`, city_id: cityId, incident_id: incidentId, report_a: conflict.peerId,
        report_b: input.id, claim_key: conflict.claimKey, description_he: conflict.descriptionHe, verification_task_id: null,
        resolved: false, resolution_note: null, created_at: input.created_at });
    }
    reports.push({ ...input, incident_id: incidentId });
  }
  applyControls();
  const tasks = buildTasks(reports);
  const graph = { nodes, catalogueKeys: nodes.map(({ key }) => key), observations, asOf: new Date(asOf) };
  const { incidentCriteria: criteria, ...risk } = assessCityRisk({ ...graph, cityId, incidents, reports });
  const allocation = proposeResourceAllocation({ cityId, risk, incidents, tasks, resources });
  return { scenarioId, asOf, incidents, reports, matches, contradictions, risk, allocation, criteria, tasks, resources, nodes };
}
