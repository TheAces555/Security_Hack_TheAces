import { createHash } from "node:crypto";
import type { BriefingCandidateKind, Report, ReportedSource, ReportEventType } from "@ccc/shared";
import { calculateExercise, evaluateExercise, EXERCISE_PROVENANCE } from "./exerciseScenario.ts";

export const DYNAMIC_EXERCISE_PROVENANCE = "catalogued-synthetic-exercise-v1";
export const INCIDENT_WORKFLOW_PROVENANCE = "incident-workflow-v1";

const eventTypes = {
  CYBER: "cyber_incident", POWER: "power_outage", WATER: "water_failure", COMMUNICATIONS: "communication_failure",
  FIRE: "fire_incident", SECURITY: "security_incident",
} as const satisfies Partial<Record<ReportEventType, string>>;
const sources = {
  FIELD_TEAM: "field_team", MUNICIPAL_HOTLINE: "municipal_hotline", SOC: "soc", MONITORING_SYSTEM: "monitoring_system", RESIDENT: "citizen_report",
} as const satisfies Partial<Record<ReportedSource, string>>;
const statuses = { ACTIVE: "active", RESOLVED: "resolved", OPERATIONAL: "operational" } as const;

export interface DecisionCandidate {
  candidate_id: string;
  event_ids: string[];
  action: string;
  kind: BriefingCandidateKind;
  allocation_id: string | null;
  technical_action_key?: string;
}

function commonValue<K extends keyof Report>(reports: Report[], key: K) {
  const first = reports[0]?.[key];
  return first != null && reports.every((r) => r[key] === first) ? first : null;
}
function mapped<T extends object>(mapping: T, key: PropertyKey | null): T[keyof T] | undefined {
  return key !== null && Object.hasOwn(mapping, key) ? mapping[key as keyof T] : undefined;
}
const normalised = (score: number | null) => score === null ? null : score / 100;

export type PreparedDecisionContext = Omit<ReturnType<typeof evaluateExercise>, "matches"> & {
  matches: Array<{ reportId: string; incidentId: string; reasons: string[]; created?: boolean }>;
};

/** The core Python schema stays unchanged. Structured context travels in FusionFinding.summary. */
export function adaptExercise(exercise: PreparedDecisionContext,
  provenance: typeof EXERCISE_PROVENANCE | typeof DYNAMIC_EXERCISE_PROVENANCE | typeof INCIDENT_WORKFLOW_PROVENANCE = EXERCISE_PROVENANCE) {
  const { incidents, reports, matches, contradictions, risk, allocation, criteria, tasks, resources, nodes, scenarioId } = exercise;
  const eventIds = incidents.map((incident) => incident.id);
  const ranking = risk.active.flatMap((incident) => incident.rank === null || incident.score === null ? [] : [{
    event_id: incident.incidentId, rank: incident.rank, score: incident.score / 100,
  }]);
  const candidates: DecisionCandidate[] = [];
  const missing: string[] = [];
  const fusion: Array<{ finding_id: string; event_ids: string[]; summary: string; certainty: "reported" | "suspected" | "conflicting" }> = [];
  const dependencies: Array<{ dependency_id: string; from_event_id: string; affected_infrastructure: string; status: "possible" | "confirmed" }> = [];
  const allocations = allocation.ranked.flatMap((event) => event.proposals.map((proposal) => ({
    allocation_id: `A-${proposal.taskId}-${proposal.resourceId}`, event_id: event.incidentId, resource_id: proposal.resourceId, units: 1, status: "proposed" as const,
  })));
  const events = incidents.map((incident) => {
    const id = incident.id;
    const related = reports.filter((report) => report.incident_id === id && !report.is_duplicate);
    const checks = contradictions.filter((conflict) => conflict.incident_id === id);
    const evaluation = risk.active.find((event) => event.incidentId === id) ?? risk.closed.find((event) => event.incidentId === id)!;
    const { cascade, temporal } = criteria.find((item) => item.incidentId === id)!;
    const plan = [...allocation.ranked, ...allocation.unranked].find((item) => item.incidentId === id);
    const certainty = related.length && related.every((report) => report.verification_level === "SUSPECTED") ? "suspected" : "reported";
    const direct = [...cascade.reported, ...cascade.verified];

    fusion.push({ finding_id: `F-${id}`, event_ids: [id], certainty, summary: JSON.stringify({
      evidence_origin: "structured_synthetic_reports",
      event: { titleHe: incident.title_he, municipalStatus: incident.status, domains: incident.domains, correlationReasons: incident.correlation_reasons },
      reports: related,
      matches: matches.filter((match) => match.incidentId === id),
      contradictions: checks,
      risk: { ...evaluation, score: normalised(evaluation.score), estimate: normalised(evaluation.estimate),
        range: { min: evaluation.range.min / 100, max: evaluation.range.max / 100 }, criterionValueScale: "0–100" },
      temporal,
      cascade,
      resourcePlan: plan && { confirmed: plan.confirmed, proposals: plan.proposals, shortages: plan.shortages,
        unknownRequirements: plan.unknownRequirements, pendingKnown: plan.pendingKnown },
      tasks: tasks.filter((task) => task.incident_id === id),
    }) });
    for (const conflict of checks.filter((item) => !item.resolved)) {
      fusion.push({ finding_id: `F-${conflict.id}`, event_ids: [id], certainty: "conflicting", summary: conflict.description_he });
      missing.push(`${incident.title_he} · הסתירה בין ${conflict.report_a} ו־${conflict.report_b} טרם הוכרעה`);
    }
    for (const criterion of evaluation.criteria) if (criterion.value === null) missing.push(`${incident.title_he} · ${criterion.explanationHe}`);
    if (evaluation.rank === null && incident.status !== "RESOLVED") missing.push(`${incident.title_he} · אין דירוג מספק`);
    if (related.some((item) => item.verification_level === null)) missing.push(`${incident.title_he} · רמת אימות חסרה בדיווח`);
    for (const pending of plan?.unknownRequirements ?? []) missing.push(`${incident.title_he} · דרישת משאב חסרה למשימה ${pending.taskTitleHe}`);
    for (const pending of plan?.shortages ?? []) missing.push(`${incident.title_he} · ${pending.reason === "resource_data_missing" ? "חסרים נתוני משאב" : "אין מקום שיבוץ מתאים"} למשימה ${pending.taskTitleHe}`);
    if (incident.status !== "RESOLVED" && (checks.some((item) => !item.resolved) || evaluation.criteria.some((item) => item.value === null))) {
      candidates.push({ candidate_id: `verify-${id}`, event_ids: [id], kind: "verify", allocation_id: null,
        action: `לבחון ולאמת את הדיווחים והמידע החסר על ${incident.title_he}` });
    }
    for (const impact of cascade.verified) dependencies.push({ dependency_id: `D-${id}-verified-${impact.serviceKey}`, from_event_id: id,
      affected_infrastructure: impact.serviceKey, status: "confirmed" });
    for (const impact of cascade.possible) dependencies.push({ dependency_id: `D-${id}-possible-${impact.serviceKey}`, from_event_id: id,
      affected_infrastructure: impact.serviceKey, status: "possible" });

    return {
      type: mapped(eventTypes, commonValue(related, "event_type")) ?? "unknown_incident",
      source: mapped(sources, commonValue(related, "reported_source")) ?? "unknown_source",
      time: temporal.startedAt, location: commonValue(related, "area_name"), status: mapped(statuses, commonValue(related, "reported_status")) ?? "unknown",
      verification_status: certainty, affected_infrastructure: direct.length === 1 ? direct[0]!.serviceKey : null,
      affected_units: null, cause: null, description: incident.title_he,
      evidence: JSON.stringify({ origin: "structured_synthetic_reports", report_ids: related.map((item) => item.id) }),
    };
  });

  const open = incidents.filter((item) => item.status !== "RESOLVED");
  for (let i = 0; i < open.length; i++) for (const second of open.slice(i + 1)) {
    const first = open[i]!;
    if (first.affected_service_keys.some((key) => second.affected_service_keys.includes(key))) {
      candidates.push({ candidate_id: `coordinate-${first.id}-${second.id}`, event_ids: [first.id, second.id], kind: "coordinate",
        allocation_id: null, action: "לבחון תיאום מידע בין הגורמים המדווחים על השירות המשותף בתרגיל" });
    }
  }
  for (const proposed of allocations) candidates.push({ candidate_id: `review-${proposed.allocation_id}`, event_ids: [proposed.event_id],
    kind: "review_allocation", allocation_id: proposed.allocation_id, action: "לבחון את הצעת הקצאת המשאב בתרגיל ואת נתוני הזמינות שלה" });
  for (const resource of allocation.resourcesWithMissingData) missing.push(`נתוני זמינות או קיבולת חסרים למשאב ${resource.nameHe}`);
  if (eventIds.length) fusion.push({ finding_id: "F-exercise-context", event_ids: eventIds, certainty: "reported", summary: JSON.stringify({
    asOf: exercise.asOf, nodes, resources, resourcesWithMissingData: allocation.resourcesWithMissingData,
    resourcesOverCapacity: allocation.resourcesOverCapacity,
  }) });

  const request = { provenance, decision: { scenario_id: scenarioId, synthetic: true as const, extracted_report: { events },
    event_ids: eventIds, fusion, ranking, dependencies, allocations, candidates, missing_information: [...new Set(missing)] } };
  const engine = { risk, allocation, criteria };
  const inputFingerprint = createHash("sha256").update(JSON.stringify({ request, engine })).digest("hex");
  return { request, engine, inputFingerprint };
}

export function buildDecisionCase() {
  return adaptExercise(calculateExercise());
}

export type DecisionCase = ReturnType<typeof buildDecisionCase>;
