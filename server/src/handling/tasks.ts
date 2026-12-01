/**
 * Task creation. OWNER: Team B. Used by Team C (decisions) and Team B (playbooks, verification).
 * Foundation version: validated insert + timeline entry. Team B may extend, keeping the signature.
 */
import type { Priority, Task, TaskOrigin } from "@ccc/shared";
import { db, must } from "../core/db.ts";
import { HttpError } from "../core/errors.ts";
import { addTimeline } from "../core/timeline.ts";

export interface CreateTaskInput {
  incidentId: string;
  titleHe: string;
  priority: Priority;
  origin: TaskOrigin;
  assignedResourceId?: string;
  dueAt?: Date;
}

export async function createTask(cityId: string, input: CreateTaskInput): Promise<Task> {
  // The composite FK (city_id, incident_id) also enforces this; checking first gives a clear 404.
  const { data: incident } = await db().from("incidents").select("id").eq("city_id", cityId).eq("id", input.incidentId).maybeSingle();
  if (!incident) throw new HttpError(404, "INCIDENT_NOT_FOUND", "Incident not found in this city");

  const task = must(
    await db()
      .from("tasks")
      .insert({
        city_id: cityId,
        incident_id: input.incidentId,
        title_he: input.titleHe,
        priority: input.priority,
        origin: input.origin,
        assigned_resource_id: input.assignedResourceId ?? null,
        due_at: input.dueAt?.toISOString() ?? null,
      })
      .select()
      .single(),
    "createTask",
  ) as Task;

  await addTimeline(cityId, { kind: "TASK", textHe: `נפתחה משימה: ${task.title_he}`, incidentId: task.incident_id, refId: task.id });
  return task;
}
