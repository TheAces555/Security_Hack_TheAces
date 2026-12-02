import type { IncidentRiskResult } from "./assessment.ts";
import type { ResourceType } from "./types.ts";

export interface AllocationTaskRef {
  taskId: string;
  taskTitleHe: string;
}

export interface ResourceProposal extends AllocationTaskRef {
  resourceId: string;
  resourceNameHe: string;
  resourceType: ResourceType;
  remainingBefore: number;
  capacity: number;
  compatiblePendingTasks: number;
  reasonHe: string;
}

export interface ResourceShortage extends AllocationTaskRef {
  requiredTypes: ResourceType[];
  reason: "no_compatible_resource" | "unavailable_or_at_capacity" | "resource_data_missing";
}

export interface IncidentResourcePlan extends Pick<IncidentRiskResult, "incidentId" | "titleHe" | "rank" | "score" | "estimate" | "range" | "coveragePercent" | "assessment"> {
  activeTaskCount: number;
  confirmed: Array<AllocationTaskRef & { resourceId: string; resourceNameHe: string | null }>;
  proposals: ResourceProposal[];
  shortages: ResourceShortage[];
  unknownRequirements: AllocationTaskRef[];
  pendingKnown: number;
}

export interface CityResourceAllocation {
  asOf: string;
  ranked: IncidentResourcePlan[];
  unranked: IncidentResourcePlan[];
  resourcesWithMissingData: Array<{ resourceId: string; nameHe: string; availabilityUnknown: boolean; capacityUnknown: boolean }>;
  resourcesOverCapacity: Array<{ resourceId: string; nameHe: string; capacity: number; activeAssignments: number }>;
}
