// Server calls for incident handling (Team B routes). The city always comes from the JWT on the
// server; results arrive back through Realtime into useCityStore, so nothing is updated locally.
import type { IncidentDetailsResponse, IncidentStatus, Priority, ResourceSuggestion, ResourceType, ServiceStatus, TaskStatus } from "@ccc/shared";
import { toast } from "../../app/toast.tsx";
import { api, ApiError } from "../../lib/api.ts";
import { expectOwnChange } from "../status/notifications/ownChanges.ts";

const id = (s: string) => encodeURIComponent(s);

/** Runs a mutation; shows a success toast or the server's message. Returns false on failure. */
export async function run(action: () => Promise<unknown>, success?: string): Promise<boolean> {
  try {
    await action();
    if (success) toast(success, { tone: "success" });
    return true;
  } catch (e) {
    toast(e instanceof ApiError ? e.message : "הפעולה נכשלה, נסו שוב", { tone: "error" });
    return false;
  }
}

export const handlingApi = {
  details: (incidentId: string) => api.get<IncidentDetailsResponse>(`/incidents/${id(incidentId)}/details`),
  setStatus: (incidentId: string, status: IncidentStatus, note?: string) => {
    expectOwnChange(incidentId);
    return api.post(`/incidents/${id(incidentId)}/status`, { status, note });
  },
  setOwner: (incidentId: string, userId: string | null) => api.post(`/incidents/${id(incidentId)}/owner`, { userId }),
  addNote: (incidentId: string, text: string) => api.post(`/incidents/${id(incidentId)}/note`, { text }),
  addTask: (input: { incidentId: string; titleHe: string; priority: Priority; assignedResourceId?: string; dueAt?: string; requiredResourceTypes?: ResourceType[] | null }) => api.post("/tasks", input),
  setTaskRequirements: (taskId: string, requiredResourceTypes: ResourceType[] | null) => api.post(`/tasks/${id(taskId)}/requirements`, { requiredResourceTypes }),
  assignTask: (taskId: string, resourceId: string | null, proposal?: boolean) => api.post(`/tasks/${id(taskId)}/assign`, { resourceId, proposal }),
  setTaskStatus: (taskId: string, status: TaskStatus) => api.post(`/tasks/${id(taskId)}/status`, { status }),
  suggest: (taskId: string) => api.get<ResourceSuggestion[]>(`/resources/suggest?taskId=${id(taskId)}`),
  recordResourceState: (resourceId: string, available: boolean | null, assignmentCapacity: number | null) =>
    api.post(`/resources/${id(resourceId)}/allocation-state`, { available, assignmentCapacity }),
  resolveContradiction: (contradictionId: string, note: string) => api.post(`/contradictions/${id(contradictionId)}/resolve`, { note }),
  setServiceStatus: (key: string, status: ServiceStatus, incidentId?: string) => api.post(`/services/${id(key)}/status`, { status, incidentId }),
};
