/**
 * OWNER: Team B. Mounted at /api. Routes listed in shared/contracts.md.
 * Every query is scoped by req.city!.cityId (from the JWT); ids in the URL/body are only looked up
 * inside that city, so another city's id answers 404, never its data.
 *
 * Permissions (decision support: the commander decides):
 *   city_commander (and admin): incident status, owner, closing, explicit incident service verification.
 *   any city user: notes, tasks, service status, contradictions.
 */
import { Router, type Request } from "express";
import { z } from "zod";
import {
  INCIDENT_STATUSES,
  INCIDENT_STATUS_HE,
  PRIORITIES,
  RESOURCE_TYPES,
  SERVICE_STATUSES,
  SERVICE_STATUS_HE,
  TASK_STATUSES,
  TASK_STATUS_HE,
  type Incident,
  type IncidentDetailsResponse,
  type ResourceSuggestion,
  type Task,
} from "@ccc/shared";
import { getCityResourceAllocation } from "../analysis/allocationStore.ts";
import { audit } from "../core/audit.ts";
import { requireCityUser } from "../core/auth.ts";
import { now } from "../core/clock.ts";
import { db, must } from "../core/db.ts";
import { asyncRoute, HttpError, notFound, validate } from "../core/errors.ts";
import { cityRateLimit } from "../core/rateLimit.ts";
import { addTimeline } from "../core/timeline.ts";
import { createTask } from "./tasks.ts";
import { acceptAllocationWrite, staleProposal } from "./allocationWrite.ts";

export const handlingRouter = Router();

const canCommand = (req: Request) => req.city?.role === "city_commander" || req.city?.role === "admin";

/** Commander-only actions. Hebrew message: the commander sees it in a toast. Denials are audited. */
const commander: import("express").RequestHandler = (req, _res, next) => {
  const role = req.city?.role;
  if (canCommand(req)) return next();
  void audit({ actorType: "CITY_USER", actorId: req.city?.userId ?? null, action: "incident.denied", cityId: req.city?.cityId ?? null, ip: req.ip, success: false, details: { path: req.path, role } });
  next(new HttpError(403, "COMMANDER_ONLY", "רק מפקד/ת האירוע רשאי/ת לבצע פעולה זו"));
};
const uuid = z.uuid();
const text = (max: number) => z.string().trim().min(1).max(max);

async function loadIncident(cityId: string, id: string): Promise<Incident> {
  const { data, error } = await db().from("incidents").select("*").eq("city_id", cityId).eq("id", id).maybeSingle<Incident>();
  if (error) throw new Error(`loadIncident: ${error.message}`);
  if (!data) throw notFound("האירוע לא נמצא בעיר הזו");
  return data;
}

async function loadTask(cityId: string, id: string): Promise<Task> {
  const { data, error } = await db().from("tasks").select("*").eq("city_id", cityId).eq("id", id).maybeSingle<Task>();
  if (error) throw new Error(`loadTask: ${error.message}`);
  if (!data) throw notFound("המשימה לא נמצאה בעיר הזו");
  return data;
}

function auditCity(req: Request, action: string, details: Record<string, unknown>) {
  return audit({ actorType: "CITY_USER", actorId: req.city!.userId, action, cityCode: req.city!.cityCode, cityId: req.city!.cityId, ip: req.ip, success: true, details });
}

// ---------------------------------------------------------------------------
// Incidents
// ---------------------------------------------------------------------------

/** What the browser cannot read under RLS: the owner's name and the city users who can own an incident. */
handlingRouter.get(
  "/incidents/:id/details",
  requireCityUser,
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const incident = await loadIncident(cityId, validate(uuid, req.params.id));
    const users = must(
      await db().from("profiles").select("user_id, full_name, role").eq("city_id", cityId).in("role", ["city_commander", "city_operator"]).order("full_name"),
      "details: users",
    ) as { user_id: string; full_name: string; role: "city_commander" | "city_operator" }[];
    const owner = users.find((u) => u.user_id === incident.owner_user_id) ?? null;
    const body: IncidentDetailsResponse = {
      owner: owner ? { userId: owner.user_id, fullName: owner.full_name } : null,
      cityUsers: users.map((u) => ({ userId: u.user_id, fullName: u.full_name, role: u.role })),
    };
    res.json(body);
  }),
);

const statusBody = z.object({ status: z.enum(INCIDENT_STATUSES), note: z.string().trim().max(1000).optional() }).strict();

handlingRouter.post(
  "/incidents/:id/status",
  requireCityUser,
  cityRateLimit,
  commander,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const id = validate(uuid, req.params.id);
    const body = validate(statusBody, req.body);
    const incident = await loadIncident(cityId, id);
    if (body.status === "RESOLVED" && !body.note) {
      throw new HttpError(400, "CLOSING_NOTE_REQUIRED", "לסגירת אירוע נדרשת הערת סיכום");
    }
    if (incident.status === body.status) {
      res.json(incident);
      return;
    }
    const updated = must(
      await db().from("incidents").update({ status: body.status }).eq("city_id", cityId).eq("id", id).select().single(),
      "incident status",
    ) as Incident;
    const line = `סטטוס האירוע שונה: ${INCIDENT_STATUS_HE[incident.status]} ← ${INCIDENT_STATUS_HE[body.status]}`;
    await addTimeline(cityId, {
      kind: body.status === "RESOLVED" ? "RECOVERY" : "INCIDENT",
      textHe: body.note ? `${line}. ${body.note}` : line,
      incidentId: id,
      refId: id,
    });
    await auditCity(req, "incident.status", { incidentId: id, from: incident.status, to: body.status });
    res.json(updated);
  }),
);

const ownerBody = z.object({ userId: uuid.nullable() }).strict();

handlingRouter.post(
  "/incidents/:id/owner",
  requireCityUser,
  cityRateLimit,
  commander,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const id = validate(uuid, req.params.id);
    const { userId } = validate(ownerBody, req.body);
    await loadIncident(cityId, id);
    let name = "ללא אחראי";
    if (userId) {
      // The owner must be a user of THIS city.
      const { data: user } = await db()
        .from("profiles")
        .select("full_name")
        .eq("user_id", userId)
        .eq("city_id", cityId)
        .in("role", ["city_commander", "city_operator"])
        .maybeSingle<{ full_name: string }>();
      if (!user) throw notFound("המשתמש לא נמצא בעיר הזו");
      name = user.full_name;
    }
    const updated = must(
      await db().from("incidents").update({ owner_user_id: userId }).eq("city_id", cityId).eq("id", id).select().single(),
      "incident owner",
    ) as Incident;
    await addTimeline(cityId, { kind: "INCIDENT", textHe: `אחראי על האירוע: ${name}`, incidentId: id, refId: id });
    await auditCity(req, "incident.owner", { incidentId: id, ownerUserId: userId });
    res.json(updated);
  }),
);

handlingRouter.post(
  "/incidents/:id/note",
  requireCityUser,
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const id = validate(uuid, req.params.id);
    const { text: note } = validate(z.object({ text: text(1000) }).strict(), req.body);
    await loadIncident(cityId, id);
    const entry = await addTimeline(cityId, { kind: "NOTE", textHe: note, incidentId: id });
    res.status(201).json(entry);
  }),
);

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

const requiredTypes = z.array(z.enum(RESOURCE_TYPES)).max(RESOURCE_TYPES.length).transform((types) => [...new Set(types)].sort()).nullable();
const newTask = z
  .object({
    incidentId: uuid,
    titleHe: text(200),
    priority: z.enum(PRIORITIES),
    assignedResourceId: uuid.optional(),
    requiredResourceTypes: requiredTypes.optional(),
    dueAt: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();

handlingRouter.post(
  "/tasks",
  requireCityUser,
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const body = validate(newTask, req.body);
    const task = await createTask(cityId, {
      incidentId: body.incidentId,
      titleHe: body.titleHe,
      priority: body.priority,
      origin: "MANUAL",
      assignedResourceId: body.assignedResourceId,
      requiredResourceTypes: body.requiredResourceTypes,
      dueAt: body.dueAt ? new Date(body.dueAt) : undefined,
    });
    res.status(201).json(task);
  }),
);

handlingRouter.post(
  "/tasks/:id/requirements",
  requireCityUser,
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const id = validate(uuid, req.params.id);
    const { requiredResourceTypes } = validate(z.strictObject({ requiredResourceTypes: requiredTypes }), req.body);
    const task = acceptAllocationWrite(await db().from("tasks").update({ required_resource_types: requiredResourceTypes })
      .eq("city_id", cityId).eq("id", id).select().maybeSingle<Task>(), "task requirements");
    if (!task) throw notFound("המשימה לא נמצאה בעיר הזו");
    await auditCity(req, "task.requirements", { taskId: id, requiredResourceTypes });
    res.json(task);
  }),
);

handlingRouter.post(
  "/tasks/:id/assign",
  requireCityUser,
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const id = validate(uuid, req.params.id);
    const { resourceId, proposal } = validate(z.strictObject({ resourceId: uuid.nullable(), proposal: z.boolean().optional() })
      .refine((body) => !body.proposal || body.resourceId !== null), req.body);
    const evaluatedAt = now(cityId);
    let reason: string | null = null;
    if (proposal) {
      const task = await loadTask(cityId, id);
      const plan = await getCityResourceAllocation(cityId, evaluatedAt);
      const match = plan.ranked.find((event) => event.incidentId === task.incident_id)?.proposals
        .find((item) => item.taskId === id && item.resourceId === resourceId);
      if (!match) throw staleProposal();
      reason = match.reasonHe;
    }
    const updated = acceptAllocationWrite(await db().rpc("confirm_task_resource", {
      p_city: cityId, p_task: id, p_resource: resourceId, p_actor: req.city!.userId, p_at: evaluatedAt.toISOString(), p_proposal_reason: reason,
    }), "task assign") as Task;
    await auditCity(req, "task.assign", { taskId: id, resourceId, fromProposal: proposal === true });
    res.json(updated);
  }),
);

handlingRouter.post(
  "/tasks/:id/status",
  requireCityUser,
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const id = validate(uuid, req.params.id);
    const { status } = validate(z.object({ status: z.enum(TASK_STATUSES) }).strict(), req.body);
    const task = await loadTask(cityId, id);
    if (task.status === status) {
      res.json(task);
      return;
    }
    const updated = acceptAllocationWrite(
      await db().from("tasks").update({ status }).eq("city_id", cityId).eq("id", id).select().single(),
      "task status",
    ) as Task;
    await addTimeline(cityId, { kind: "TASK", textHe: `משימה "${task.title_he}": ${TASK_STATUS_HE[status]}`, incidentId: task.incident_id, refId: id });
    res.json(updated);
  }),
);

// ---------------------------------------------------------------------------
// Contradictions, services, resources
// ---------------------------------------------------------------------------

handlingRouter.post(
  "/contradictions/:id/resolve",
  requireCityUser,
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const id = validate(uuid, req.params.id);
    const { note } = validate(z.object({ note: text(1000) }).strict(), req.body);
    const rows = must(
      await db().from("contradictions").update({ resolved: true, resolution_note: note }).eq("city_id", cityId).eq("id", id).select(),
      "contradiction resolve",
    ) as { id: string; incident_id: string; description_he: string }[];
    const row = rows[0];
    if (!row) throw notFound("הסתירה לא נמצאה בעיר הזו");
    await addTimeline(cityId, { kind: "NOTE", textHe: `סתירה הוכרעה: ${row.description_he}. ${note}`, incidentId: row.incident_id, refId: id });
    res.json(row);
  }),
);

handlingRouter.post(
  "/services/:key/status",
  requireCityUser,
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const key = validate(z.string().min(1).max(100), req.params.key);
    const { status, incidentId, verifyImpact } = validate(z.strictObject({
      status: z.enum(SERVICE_STATUSES), incidentId: uuid.optional(), verifyImpact: z.boolean().optional(),
    }).refine((body) => !body.verifyImpact || body.incidentId !== undefined, { path: ["incidentId"], message: "Verification requires an incident" }), req.body);
    if (verifyImpact && incidentId) {
      if (!canCommand(req)) {
        await audit({ actorType: "CITY_USER", actorId: req.city!.userId, action: "service.verify", cityId, success: false });
        throw new HttpError(403, "COMMANDER_ONLY", "רק מפקד/ת האירוע רשאי/ת לתעד אימות פגיעה");
      }
      const result = await db().rpc("record_verified_service_observation", {
        p_city: cityId, p_incident: incidentId, p_service: key, p_status: status, p_actor: req.city!.userId, p_at: now(cityId).toISOString(),
      });
      if (result.error?.code === "42501") throw new HttpError(403, "COMMANDER_ONLY", "רק מפקד/ת האירוע רשאי/ת לתעד אימות פגיעה");
      const node = must(result, "verify incident service status");
      if (!node) throw notFound("השירות או האירוע לא נמצאו בעיר הזו");
      await auditCity(req, "service.verify", { incidentId, serviceKey: key, status });
      res.json(node);
      return;
    }
    if (incidentId) await loadIncident(cityId, incidentId);
    const rows = must(
      await db().from("service_nodes").update({ status }).eq("city_id", cityId).eq("key", key).select(),
      "service status",
    ) as { name_he: string }[];
    const node = rows[0];
    if (!node) throw notFound("השירות לא נמצא בעיר הזו");
    await addTimeline(cityId, {
      kind: status === "OK" || status === "RECOVERING" ? "RECOVERY" : "ALERT",
      textHe: `${node.name_he}: ${SERVICE_STATUS_HE[status]}`,
      incidentId: incidentId ?? null,
    });
    res.json(node);
  }),
);

handlingRouter.post(
  "/resources/:id/allocation-state",
  requireCityUser,
  cityRateLimit,
  commander,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const id = validate(uuid, req.params.id);
    const { available, assignmentCapacity } = validate(z.strictObject({
      available: z.boolean().nullable(), assignmentCapacity: z.number().int().min(0).max(2147483647).nullable(),
    }), req.body);
    const resource = acceptAllocationWrite(await db().from("resources").update({ available, assignment_capacity: assignmentCapacity })
      .eq("city_id", cityId).eq("id", id).select().maybeSingle(), "resource allocation state");
    if (!resource) throw notFound("המשאב לא נמצא בעיר הזו");
    await auditCity(req, "resource.allocation-state", { resourceId: id, available, assignmentCapacity });
    res.json(resource);
  }),
);

handlingRouter.get(
  "/resources/suggest",
  requireCityUser,
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const task = await loadTask(cityId, validate(uuid, req.query.taskId));
    const plan = await getCityResourceAllocation(cityId, now(cityId));
    const proposed = plan.ranked.find((event) => event.incidentId === task.incident_id)?.proposals.find((item) => item.taskId === task.id);
    const suggestions: ResourceSuggestion[] = proposed ? [{ resourceId: proposed.resourceId, nameHe: proposed.resourceNameHe,
      type: proposed.resourceType, score: 1, reasonHe: proposed.reasonHe }] : [];
    res.json(suggestions);
  }),
);
