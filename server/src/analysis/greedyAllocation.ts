import type {
  AllocationTaskRef, CityResourceAllocation, CityRiskAssessment, Incident, IncidentResourcePlan, Resource,
  ResourceType, Task,
} from "@ccc/shared";

const priority = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 } as const;
const compareId = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const taskRef = (task: Task): AllocationTaskRef => ({ taskId: task.id, taskTitleHe: task.title_he });

export interface GreedyInput {
  cityId: string;
  risk: CityRiskAssessment;
  incidents: readonly Pick<Incident, "id" | "city_id" | "status">[];
  tasks: readonly Task[];
  resources: readonly Resource[];
}

/** Read-only proposal. Confirmed tasks consume slots first, including unfinished work on closed incidents. */
export function proposeResourceAllocation({ cityId, risk, incidents, tasks, resources }: GreedyInput): CityResourceAllocation {
  const activeIds = new Set(incidents.filter((incident) => incident.city_id === cityId && incident.status !== "RESOLVED").map((incident) => incident.id));
  const localResources = resources.filter((resource) => resource.city_id === cityId).sort((a, b) => compareId(a.id, b.id));
  const resourceById = new Map(localResources.map((resource) => [resource.id, resource]));
  const occupied = new Map<string, number>();
  const byIncident = new Map<string, Task[]>();
  for (const task of tasks) {
    if (task.city_id !== cityId || task.status === "DONE") continue;
    if (task.assigned_resource_id) occupied.set(task.assigned_resource_id, (occupied.get(task.assigned_resource_id) ?? 0) + 1);
    if (!activeIds.has(task.incident_id)) continue;
    if (!byIncident.has(task.incident_id)) byIncident.set(task.incident_id, []);
    byIncident.get(task.incident_id)!.push(task);
  }

  const active = risk.active.filter((incident) => incident.status !== "RESOLVED" && activeIds.has(incident.incidentId));
  const ranked = active.filter((incident) => incident.rank !== null && incident.score !== null)
    .sort((a, b) => a.rank! - b.rank! || compareId(a.incidentId, b.incidentId));
  const unranked = active.filter((incident) => incident.rank === null || incident.score === null)
    .sort((a, b) => compareId(a.incidentId, b.incidentId));

  const flexibility = new Map<ResourceType, number>();
  for (const incident of ranked) {
    for (const task of byIncident.get(incident.incidentId) ?? []) {
      if (task.assigned_resource_id) continue;
      for (const type of new Set(task.required_resource_types ?? [])) flexibility.set(type, (flexibility.get(type) ?? 0) + 1);
    }
  }
  const remaining = new Map<string, number>();
  for (const resource of localResources) {
    if (resource.available === true && resource.assignment_capacity !== null) {
      remaining.set(resource.id, Math.max(0, resource.assignment_capacity - (occupied.get(resource.id) ?? 0)));
    }
  }

  const plan = (incident: CityRiskAssessment["active"][number], consider: boolean): IncidentResourcePlan => {
    const { incidentId, titleHe, score, estimate, range, coveragePercent, assessment } = incident;
    const incidentTasks = byIncident.get(incidentId) ?? [];
    incidentTasks.sort((a, b) => priority[a.priority] - priority[b.priority] || compareId(a.id, b.id));
    const result: IncidentResourcePlan = { incidentId, titleHe, rank: consider ? incident.rank : null, score, estimate,
      range, coveragePercent, assessment, activeTaskCount: incidentTasks.length, confirmed: [], proposals: [], shortages: [], unknownRequirements: [], pendingKnown: 0 };

    for (const task of incidentTasks) {
      const types = task.required_resource_types;
      if (types == null) result.unknownRequirements.push(taskRef(task));
      if (task.assigned_resource_id) {
        result.confirmed.push({ ...taskRef(task), resourceId: task.assigned_resource_id,
          resourceNameHe: resourceById.get(task.assigned_resource_id)?.name_he ?? null });
        continue;
      }
      if (!types?.length) continue;
      result.pendingKnown++;
      if (!consider) continue;

      const matching = localResources.filter((resource) => types.includes(resource.type));
      let selected: Resource | undefined;
      for (const resource of matching) {
        if ((remaining.get(resource.id) ?? 0) < 1) continue;
        // The existing catalogue gives each resource one type. A type can serve many documented tasks.
        if (!selected || (flexibility.get(resource.type) ?? 0) < (flexibility.get(selected.type) ?? 0)) selected = resource;
      }
      if (!selected) {
        const unknown = matching.some((resource) => resource.available === null || (resource.available === true && resource.assignment_capacity === null));
        result.shortages.push({ ...taskRef(task), requiredTypes: types,
          reason: !matching.length ? "no_compatible_resource" : unknown ? "resource_data_missing" : "unavailable_or_at_capacity" });
        continue;
      }
      const free = remaining.get(selected.id)!;
      const matches = flexibility.get(selected.type)!;
      remaining.set(selected.id, free - 1);
      result.proposals.push({ ...taskRef(task), resourceId: selected.id, resourceNameHe: selected.name_he,
        resourceType: selected.type, remainingBefore: free, capacity: selected.assignment_capacity!, compatiblePendingTasks: matches,
        reasonHe: `הסוג מתאים לדרישה המתועדת והמשאב זמין. נותרו ${free} מתוך ${selected.assignment_capacity} מקומות. נבחר לפי מיעוט משימות מתאימות (${matches}) ואז לפי מזהה משאב.` });
    }
    return result;
  };

  return {
    asOf: risk.asOf, ranked: ranked.map((incident) => plan(incident, true)), unranked: unranked.map((incident) => plan(incident, false)),
    resourcesWithMissingData: localResources.filter((resource) => resource.available === null || resource.assignment_capacity === null)
      .map((resource) => ({ resourceId: resource.id, nameHe: resource.name_he,
        availabilityUnknown: resource.available === null, capacityUnknown: resource.assignment_capacity === null })),
    resourcesOverCapacity: localResources.flatMap((resource) => {
      const activeAssignments = occupied.get(resource.id) ?? 0;
      return resource.assignment_capacity !== null && activeAssignments > resource.assignment_capacity
        ? [{ resourceId: resource.id, nameHe: resource.name_he, capacity: resource.assignment_capacity, activeAssignments }]
        : [];
    }),
  };
}
