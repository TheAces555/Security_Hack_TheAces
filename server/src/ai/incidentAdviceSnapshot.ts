import { createHash } from "node:crypto";
import { cascadeReviewPriority, groupPossibleImpacts, inspectReportEvidence, reportSourceIdentity,
  type IncidentAdviceContext, type Report } from "@ccc/shared";
import { ASSESSMENT_DEMO_MODEL_ID, demoServiceDetails } from "./assessmentDemo.ts";
import { adaptExercise, DYNAMIC_EXERCISE_PROVENANCE, INCIDENT_WORKFLOW_PROVENANCE, type DecisionCase, type PreparedDecisionContext } from "./decisionAdapter.ts";
import { calculateDynamicExercise, type DynamicExercise } from "./dynamicExercise.ts";

const signalLabels = {
  reports: "התקבל דיווח עם מידע חדש", conflicts: "השתנה המידע על סתירות בין דיווחים", risk: "רמת הסיכון השתנתה",
  status: "סטטוס הטיפול השתנה", cascade: "השפעות השרשרת או היקף הפגיעה הישירה השתנו",
  resources: "זמינות המשאבים או הצעת ההקצאה השתנתה", verification: "נוסף או השתנה אימות של מידע",
  actions: "השתנו הפעולות הכשירות לבדיקה",
} as const;

export type AdviceSignal = Record<Exclude<keyof typeof signalLabels, "actions">, unknown> & { actions?: unknown };

const canonicalJson = (value: unknown) => JSON.stringify(value, (_key, entry) => entry && typeof entry === "object" && !Array.isArray(entry)
  ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b))) : entry);
const digest = (value: unknown) => createHash("sha256").update(canonicalJson(value) ?? "null").digest("hex");
const canonicalSet = (values: unknown[]) => [...new Set(values.map((value) => JSON.stringify(value)))].sort();

function reportFacts(report: Report) {
  return [reportSourceIdentity(report, true), report.event_type, report.occurred_at, report.reported_status,
    report.reported_severity, report.impact_value, report.impact_unit, report.impact_basis, report.area_name,
    [...new Set(report.affected_asset_keys)].sort(),
    Object.entries(report.claims).map(([key, value]) => [key.trim().toLowerCase(), typeof value === "string" ? value.trim().toLowerCase() : value])
      .sort(([a], [b]) => String(a).localeCompare(String(b)))];
}

export function adviceUpdateReasons(current: AdviceSignal, previous: AdviceSignal | null): string[] {
  if (!previous) return ["הפקה ראשונה לאירוע הסינתטי"];
  return (Object.keys(signalLabels) as (keyof AdviceSignal)[]).filter((key) => digest(current[key]) !== digest(previous[key]))
    .map((key) => signalLabels[key]);
}

export function demoElapsedMs(createdAt: string | null, now = Date.now()) {
  const anchor = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(anchor) ? Math.floor(Math.max(0, now - anchor) / 30_000) * 30_000 : 0;
}

/** The caller can provide only a validated catalogue operation log. Actual incident rows never enter this adapter. */
export function buildIncidentAdviceSnapshot(row: DynamicExercise, elapsedMs = 0) {
  const exercise = calculateDynamicExercise({ ...row, id: ASSESSMENT_DEMO_MODEL_ID }, elapsedMs);
  return assembleIncidentAdvice(exercise, demoServiceDetails(exercise.nodes), DYNAMIC_EXERCISE_PROVENANCE,
    (id) => row.operations.filter((operation) => operation.kind === "verification" && operation.key.startsWith(`${id}:`)).map((operation) => operation.id));
}

export function assembleIncidentAdvice(exercise: PreparedDecisionContext, serviceDetails: ReturnType<typeof demoServiceDetails>,
  provenance: Parameters<typeof adaptExercise>[1], verification: (id: string) => unknown[],
  /** Real catalog names for the human-facing panel only, keyed by the aliased id; the engines and the AI only ever see the aliased placeholder. */
  displayNames?: { resource: Map<string, string>; task: Map<string, string> }) {
  const full = adaptExercise(exercise, provenance);
  const ordered = [...exercise.risk.active, ...exercise.risk.closed];
  const events = ordered.map((risk) => {
    const id = risk.incidentId;
    const criteria = exercise.criteria.find((item) => item.incidentId === id)!;
    const related = exercise.reports.filter((report) => report.incident_id === id && !report.is_duplicate);
    const contradictions = exercise.contradictions.filter((item) => item.incident_id === id && !item.resolved);
    const relevantTypes = new Set(exercise.tasks.filter((item) => item.incident_id === id).flatMap((item) => item.required_resource_types ?? []));
    const resources = exercise.resources.filter((item) => relevantTypes.has(item.type));
    const plan = [...exercise.allocation.ranked, ...exercise.allocation.unranked].find((item) => item.incidentId === id);
    const cascade = criteria.cascade;
    const possible = groupPossibleImpacts(cascade.possible).flatMap((group) => group.items);
    const sourceReview = inspectReportEvidence(related, true);
    const signal: AdviceSignal = {
      reports: canonicalSet(related.map(reportFacts)),
      conflicts: canonicalSet(contradictions.map((item) => [item.claim_key, item.description_he])),
      risk: risk.band,
      status: risk.status,
      cascade: [cascade.coverage, risk.impacts, possible.map(({ serviceKey, distance, path, criticality, backupsOnPath }) =>
        [serviceKey, distance, path, criticality, backupsOnPath])],
      resources: [resources.map((item) => [item.id, item.available, item.assignment_capacity]), plan?.proposals, plan?.shortages],
      verification: [canonicalSet(related.map((report) => [reportSourceIdentity(report, true), report.verification_level])), verification(id)],
      ...(provenance === INCIDENT_WORKFLOW_PROVENANCE ? {
        actions: full.request.decision.candidates.filter((candidate) => candidate.event_ids.includes(id)),
      } : {}),
    };
    const nameOf = (key: string) => serviceDetails[key]?.nameHe ?? key;
    const context: IncidentAdviceContext = {
      urgency: risk.band, coveragePercent: risk.coveragePercent, sources: sourceReview, openConflicts: contradictions.length,
      services: [...new Set([...risk.impacts.verified, ...risk.impacts.reported, ...possible.map((item) => item.serviceKey)])].map(nameOf),
      resources: resources.map((item) => displayNames?.resource.get(item.id) ?? item.name_he),
      proposals: plan?.proposals.map((item) => ({
        candidateId: `review-A-${item.taskId}-${item.resourceId}`,
        task: displayNames?.task.get(item.taskId) ?? item.taskTitleHe,
        resource: displayNames?.resource.get(item.resourceId) ?? item.resourceNameHe,
      })),
    };
    const missingInformation = full.request.decision.missing_information.filter((item) =>
      item.startsWith(`${risk.titleHe} · `) || resources.some((resource) => item.endsWith(resource.name_he)));
    function decision(): DecisionCase {
      const source = full.request.decision;
      const request = {
        ...full.request,
        decision: {
          ...source,
          candidates: source.candidates.filter((candidate) => candidate.event_ids.includes(id)),
          fusion: source.fusion.filter((finding) => finding.event_ids.includes(id)).map((finding) => finding.finding_id === `F-${id}` ? {
            ...finding, summary: JSON.stringify({ ...JSON.parse(finding.summary), sourceReview, reviewPriority: possible.map((item) => ({
              ...item, nameHe: nameOf(item.serviceKey), kind: "possible", reviewPriority: cascadeReviewPriority(item.criticality, item.distance),
            })) }),
          } : finding),
          missing_information: missingInformation,
        },
      };
      return { request, engine: full.engine, inputFingerprint: digest({ request, engine: full.engine }) };
    }
    return { id, risk, criteria, context, fingerprint: digest(signal), signal, missingInformation, decision };
  });
  return { events, serviceDetails, engine: full.engine };
}

export type AdviceEvent = ReturnType<typeof assembleIncidentAdvice>["events"][number];
