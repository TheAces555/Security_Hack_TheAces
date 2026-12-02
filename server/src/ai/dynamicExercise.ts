import { z } from "zod";
import type { Report, Resource, Task } from "@ccc/shared";
import { adaptExercise, DYNAMIC_EXERCISE_PROVENANCE } from "./decisionAdapter.ts";
import { evaluateExercise, syntheticReport, syntheticService, syntheticTask, type SyntheticExerciseControl } from "./exerciseScenario.ts";

export const EXERCISE_CATALOG_ID = "utilities-v1";
export const MAX_EXERCISE_OPERATIONS = 16;
const epoch = Date.parse("2026-08-01T10:00:00Z");
const at = (minutes: number) => new Date(epoch + minutes * 60_000).toISOString();

const reportTemplates = {
  "power-down": {
    label: "הפסקת חשמל בתרגיל", group: "power", requires: null, tasks: ["FIELD_TEAM"] as Task["required_resource_types"],
    fields: { affected_asset_keys: ["exercise_power"], impact_value: 200, impact_unit: "HOUSEHOLDS",
      impact_basis: "מתחם תרגיל א׳", claims: { "impact.basis_total": 800, "service.exercise_power.status": "DOWN" } },
  },
  "power-followup": {
    label: "דיווח סותר על חזרת החשמל", group: "power", requires: "power-down" as const, tasks: [] as Task["required_resource_types"],
    fields: { affected_asset_keys: ["exercise_power"], reported_status: "OPERATIONAL", reported_source: "MUNICIPAL_HOTLINE",
      claims: { "service.exercise_power.status": "OK" } },
  },
  "water-pressure": {
    label: "ירידת לחץ מים בתרגיל", group: "water", requires: null, tasks: ["TECHNICIAN"] as Task["required_resource_types"],
    fields: { event_type: "WATER", affected_asset_keys: ["exercise_water"], impact_unit: "PERCENT",
      impact_value: 85, reported_severity: 5 },
  },
  "transport-unknown": {
    label: "דיווח תחבורה חסר פרטים", group: "transport", requires: null, tasks: [] as Task["required_resource_types"],
    fields: { event_type: "TRANSPORT", occurred_at: null, observed_at: null, area_name: null, reported_status: null,
      reported_source: null, verification_level: null, reported_severity: null },
  },
} satisfies Record<string, { label: string; group: string; requires: string | null; tasks: Task["required_resource_types"]; fields: Partial<Report> }>;

const updates = {
  "field-busy": { label: "צוות השטח אינו זמין", resourceId: "field", available: false, capacity: 1 },
  "field-free": { label: "צוות השטח זמין", resourceId: "field", available: true, capacity: 1 },
  "technician-free": { label: "זמינות הטכנאי ידועה", resourceId: "technician", available: true, capacity: 1 },
  "technician-unknown": { label: "זמינות הטכנאי אינה ידועה", resourceId: "technician", available: null, capacity: null },
} as const;

const reportKeys = z.enum(Object.keys(reportTemplates) as Array<keyof typeof reportTemplates>);
const resourceKeys = z.enum(Object.keys(updates) as Array<keyof typeof updates>);
export const exerciseOperationSchema = z.discriminatedUnion("kind", [
  z.strictObject({ id: z.uuid(), kind: z.literal("report"), key: reportKeys }),
  z.strictObject({ id: z.uuid(), kind: z.literal("resource"), key: resourceKeys }),
  z.strictObject({ id: z.uuid(), kind: z.literal("status"), key: z.string().regex(/^E-R(?:[1-9]|1[0-6]):(?:OPEN|IN_TREATMENT|CONTAINED|RESOLVED)$/) }),
  z.strictObject({ id: z.uuid(), kind: z.literal("verification"), key: z.string().regex(/^E-R(?:[1-9]|1[0-6]):exercise_(?:power|water|hub|comms):(?:DOWN|DEGRADED|OK)$/) }),
]);
export type ExerciseOperation = z.infer<typeof exerciseOperationSchema>;
export const exerciseRowSchema = z.strictObject({
  id: z.uuid(), catalog_id: z.literal(EXERCISE_CATALOG_ID), revision: z.int().min(0).max(MAX_EXERCISE_OPERATIONS),
  operations: z.array(exerciseOperationSchema).max(MAX_EXERCISE_OPERATIONS),
}).refine((row) => row.revision === row.operations.length && new Set(row.operations.map((item) => item.id)).size === row.revision);
export type DynamicExercise = z.infer<typeof exerciseRowSchema>;

export function exerciseOptions(row: DynamicExercise) {
  const occurred = new Set(row.operations.filter((item) => item.kind === "report").map((item) => item.key));
  return {
    reports: reportKeys.options.filter((key) => {
      const required = reportTemplates[key].requires;
      return required === null || occurred.has(required);
    }).map((key) => ({ key, label: reportTemplates[key].label })),
    resources: resourceKeys.options.map((key) => ({ key, label: updates[key].label })),
  };
}

/** The input to the engines is reconstructed from reviewed templates. Database and browser
 * values can select a template, but never supply its text, claims, service graph or measurements. */
export function calculateDynamicExercise(row: DynamicExercise, elapsedMs = 0) {
  const cityId = `synthetic-${row.id}`;
  const scenarioId = `SYN-EXERCISE-${row.id}`;
  const asOf = at(60 + row.revision * 5 + elapsedMs / 60_000);
  const incoming: Report[] = [];
  const controls: SyntheticExerciseControl[] = [];
  const taskTypes = new Map<string, NonNullable<Task["required_resource_types"]>>();
  const resources: Resource[] = [
    { id: "field", city_id: cityId, name_he: "צוות שטח בתרגיל", type: "FIELD_TEAM", available: true,
      assignment_capacity: 1, created_at: at(0), lat: null, lng: null },
    { id: "technician", city_id: cityId, name_he: "טכנאי בתרגיל", type: "TECHNICIAN", available: null,
      assignment_capacity: null, created_at: at(0), lat: null, lng: null },
  ];
  const seen = new Set<keyof typeof reportTemplates>();
  row.operations.forEach((operation, index) => {
    if (operation.kind === "resource") {
      const { resourceId, available, capacity } = updates[operation.key];
      const resource = resources.find((item) => item.id === resourceId)!;
      Object.assign(resource, { available, assignment_capacity: capacity });
      return;
    }
    if (operation.kind === "status" || operation.kind === "verification") {
      const [eventId, value, verificationStatus] = operation.key.split(":") as [string, string, string?];
      const timing = { eventId, id: operation.id, at: at(60 + (index + 1) * 5), beforeReport: incoming.length };
      if (operation.kind === "status") controls.push({ ...timing, kind: "status", status: value as Extract<SyntheticExerciseControl, { kind: "status" }>["status"] });
      else controls.push({ ...timing, kind: "verification", serviceKey: value,
        status: verificationStatus as Extract<SyntheticExerciseControl, { kind: "verification" }>["status"] });
      return;
    }
    const template = reportTemplates[operation.key];
    if (template.requires && !seen.has(template.requires)) throw new Error("Invalid catalogued report sequence");
    seen.add(operation.key);
    const reportId = `R${index + 1}`;
    incoming.push(syntheticReport(reportId, template.label, {
      city_id: cityId, occurred_at: at(0), observed_at: at(5), created_at: at(60 + (index + 1) * 5),
      description_he: "דיווח מקטלוג התרגיל", external_event_id: template.group, fusion_source: "exercise/catalog",
      ...structuredClone(template.fields),
    }));
    if (template.tasks) taskTypes.set(reportId, template.tasks);
  });

  const nodes = [syntheticService("exercise_power", 5), syntheticService("exercise_hub", 3, ["exercise_power"]),
    syntheticService("exercise_water", 5), syntheticService("exercise_comms", 4, ["exercise_hub", "exercise_water"])]
    .map((node) => ({ ...node, city_id: cityId }));
  return evaluateExercise({ scenarioId, cityId, asOf, incoming, nodes, resources, controls, buildTasks: (reports) =>
    reports.filter((report) => report.incident_id === `E-${report.id}`).flatMap((report) =>
      (taskTypes.get(report.id) ?? []).map((type, index) => ({
        ...syntheticTask(`T-${report.id}-${index + 1}`, report.incident_id!, `בדיקת דיווח · ${report.title_he}`, [type]),
        city_id: cityId, created_at: report.created_at, updated_at: report.created_at,
      }))) });
}

export function dynamicDecisionCase(row: DynamicExercise) {
  return adaptExercise(calculateDynamicExercise(row), DYNAMIC_EXERCISE_PROVENANCE);
}
