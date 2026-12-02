/**
 * System administration (/api/admin/*). OWNER: foundation. Role "admin" only.
 * The admin creates cities and agencies (codes are allocated by the database), authorises
 * agencies per city, opens user accounts and issues agency API keys.
 * Every action is validated with zod and written to the audit log.
 */
import { randomBytes } from "node:crypto";
import { Router, type Request } from "express";
import { z } from "zod";
import {
  AGENCY_CATEGORIES,
  ROLES,
  SERVICE_NODE_TYPES,
  directRiskServiceKeys,
  type AdminAgency,
  type AdminApiKey,
  type AdminCity,
  type AdminCityContents,
  type AdminIncidentRow,
  type AdminServices,
  type CatalogService,
  type AdminOverview,
  type AdminUser,
  type CreatedUserResponse,
  type IssuedKeyResponse,
  type IncidentRiskResult,
} from "@ccc/shared";
import { audit } from "../core/audit.ts";
import { generateApiKey, hashApiKey, requireAdmin } from "../core/auth.ts";
import { now } from "../core/clock.ts";
import { db, must } from "../core/db.ts";
import { asyncRoute, HttpError, notFound, validate } from "../core/errors.ts";
import { cityRateLimit } from "../core/rateLimit.ts";
import { getCityRiskAssessment } from "../analysis/cityRiskStore.ts";
import { compareRisk } from "../analysis/mcdm.ts";
import { createsCycle } from "./serviceGraph.ts";
import { buildSituation, type SituationInput } from "./situation.ts";

export const adminRouter = Router();
adminRouter.use("/admin", requireAdmin, cityRateLimit);

const Uuid = z.uuid();
const IdParam = z.object({ id: Uuid });

const log = (req: Request, action: string, success: boolean, details: Record<string, unknown> = {}) =>
  audit({ actorType: "CITY_USER", actorId: req.admin!.userId, action, ip: req.ip, success, details });

/** 16 random characters plus a fixed suffix that satisfies letter+digit rules. */
const temporaryPassword = () => `${randomBytes(12).toString("base64url")}-9a`;

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

async function listAuthUsers() {
  const users: { id: string; email?: string; last_sign_in_at?: string; banned_until?: string }[] = [];
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db().auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    users.push(...(data.users as typeof users));
    if (data.users.length < 200) break;
  }
  return new Map(users.map((u) => [u.id, u]));
}

async function overview(): Promise<AdminOverview> {
  const client = db();
  const [cities, agencies, access, profiles, keys, authUsers] = await Promise.all([
    client.from("cities").select("*").order("city_code"),
    client.from("agencies").select("*").order("agency_code"),
    client.from("agency_city_access").select("agency_id, city_id"),
    client.from("profiles").select("*").order("created_at"),
    client.from("agency_api_keys").select("id, agency_id, label, revoked, last_used_at, created_at").order("created_at", { ascending: false }),
    listAuthUsers(),
  ]);
  for (const r of [cities, agencies, access, profiles, keys]) if (r.error) throw new Error(r.error.message);

  const accessRows = access.data as { agency_id: string; city_id: string }[];
  const profileRows = profiles.data as { user_id: string; full_name: string; role: AdminUser["role"]; city_id: string | null; agency_id: string | null; created_at: string }[];
  const keyRows = keys.data as AdminApiKey[];

  const users: AdminUser[] = profileRows.map((p) => {
    const u = authUsers.get(p.user_id);
    return {
      user_id: p.user_id,
      email: u?.email ?? null,
      full_name: p.full_name,
      role: p.role,
      city_id: p.city_id,
      agency_id: p.agency_id,
      created_at: p.created_at,
      last_sign_in_at: u?.last_sign_in_at ?? null,
      banned: Boolean(u?.banned_until && new Date(u.banned_until) > new Date()),
    };
  });

  return {
    cities: (cities.data as Omit<AdminCity, "user_count" | "agency_count">[]).map((c) => ({
      ...c,
      user_count: users.filter((u) => u.city_id === c.id).length,
      agency_count: accessRows.filter((a) => a.city_id === c.id).length,
    })),
    agencies: (agencies.data as Omit<AdminAgency, "city_ids" | "user_count" | "active_key_count">[]).map((a) => ({
      ...a,
      city_ids: accessRows.filter((r) => r.agency_id === a.id).map((r) => r.city_id),
      user_count: users.filter((u) => u.agency_id === a.id).length,
      active_key_count: keyRows.filter((k) => k.agency_id === a.id && !k.revoked).length,
    })),
    users,
    keys: keyRows,
  };
}

adminRouter.get(
  "/admin/overview",
  asyncRoute(async (_req, res) => {
    res.json(await overview());
  }),
);

// ---------------------------------------------------------------------------
// Cities
// ---------------------------------------------------------------------------

const cityFields = {
  name_he: z.string().trim().min(2).max(80),
  center_lat: z.number().min(29).max(33.5), // Israel
  center_lng: z.number().min(34).max(36),
};
const zoom = z.number().int().min(8).max(18);
const CityInput = z.object({ ...cityFields, default_zoom: zoom.default(13) });
/** No defaults here: in zod 4 a default survives .partial() and would reset the zoom on rename. */
const CityUpdate = z.object({ ...cityFields, default_zoom: zoom }).partial().strict();

adminRouter.post(
  "/admin/cities",
  asyncRoute(async (req, res) => {
    const input = validate(CityInput, req.body);
    const { data, error } = await db().rpc("create_city", {
      p_name_he: input.name_he,
      p_center_lat: input.center_lat,
      p_center_lng: input.center_lng,
      p_default_zoom: input.default_zoom,
    });
    if (error) {
      await log(req, "admin.city.create", false, { name_he: input.name_he, error: error.message });
      throw new HttpError(400, "CREATE_FAILED", "Creating the city failed");
    }
    const city = data as { id: string; city_code: string };
    await log(req, "admin.city.create", true, { city_id: city.id, city_code: city.city_code, name_he: input.name_he });
    res.status(201).json(city);
  }),
);

adminRouter.post(
  "/admin/cities/:id",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const input = validate(CityUpdate, req.body);
    const { data, error } = await db().from("cities").update(input).eq("id", id).select().maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw notFound("City not found");
    await log(req, "admin.city.update", true, { city_id: id, ...input });
    res.json(data);
  }),
);

// ---------------------------------------------------------------------------
// Agencies
// ---------------------------------------------------------------------------

const AgencyInput = z.object({
  name_he: z.string().trim().min(2).max(120),
  category: z.enum(AGENCY_CATEGORIES),
  default_confidence: z.number().min(0).max(1).default(0.7),
});

adminRouter.post(
  "/admin/agencies",
  asyncRoute(async (req, res) => {
    const input = validate(AgencyInput, req.body);
    const { data, error } = await db().rpc("create_agency", {
      p_name_he: input.name_he,
      p_category: input.category,
      p_default_confidence: input.default_confidence,
    });
    if (error) {
      await log(req, "admin.agency.create", false, { ...input, error: error.message });
      throw new HttpError(400, "CREATE_FAILED", "Creating the agency failed");
    }
    const agency = data as { id: string; agency_code: string };
    await log(req, "admin.agency.create", true, { agency_id: agency.id, agency_code: agency.agency_code, name_he: input.name_he });
    res.status(201).json(agency);
  }),
);

const AgencyUpdate = z.object({
  name_he: z.string().trim().min(2).max(120).optional(),
  default_confidence: z.number().min(0).max(1).optional(),
  active: z.boolean().optional(),
});

adminRouter.post(
  "/admin/agencies/:id",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const input = validate(AgencyUpdate, req.body);
    const { data, error } = await db().from("agencies").update(input).eq("id", id).select().maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw notFound("Agency not found");
    await log(req, "admin.agency.update", true, { agency_id: id, ...input });
    res.json(data);
  }),
);

/** Replaces the set of cities an agency may report to. */
adminRouter.post(
  "/admin/agencies/:id/access",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const { city_ids } = validate(z.object({ city_ids: z.array(Uuid).max(500) }), req.body);
    const client = db();
    must(await client.from("agency_city_access").delete().eq("agency_id", id), "clear access");
    if (city_ids.length) {
      must(await client.from("agency_city_access").insert(city_ids.map((city_id) => ({ agency_id: id, city_id }))), "grant access");
    }
    await log(req, "admin.agency.access", true, { agency_id: id, city_ids });
    res.json({ agency_id: id, city_ids });
  }),
);

adminRouter.post(
  "/admin/agencies/:id/keys",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const { label } = validate(z.object({ label: z.string().trim().min(1).max(60) }), req.body);
    const plaintext = generateApiKey();
    const key = must(
      await db().from("agency_api_keys").insert({ agency_id: id, key_hash: hashApiKey(plaintext), label }).select("id, agency_id, label, revoked, last_used_at, created_at").single(),
      "issue key",
    ) as AdminApiKey;
    await log(req, "admin.key.issue", true, { agency_id: id, key_id: key.id, label });
    const body: IssuedKeyResponse = { key, plaintext };
    res.status(201).json(body);
  }),
);

adminRouter.post(
  "/admin/keys/:id/revoke",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const { data } = await db().from("agency_api_keys").update({ revoked: true }).eq("id", id).select("id").maybeSingle();
    if (!data) throw notFound("Key not found");
    await log(req, "admin.key.revoke", true, { key_id: id });
    res.json({ id, revoked: true });
  }),
);

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

const userFields = z.object({
  email: z.email().transform((e) => e.trim().toLowerCase()),
  full_name: z.string().trim().min(2).max(80),
  role: z.enum(ROLES),
  city_id: Uuid.nullable().default(null),
  agency_id: Uuid.nullable().default(null),
});

/** Same role ↔ organisation rules for creating and editing a user. */
const UserInput = userFields
  .refine((u) => (u.role === "city_commander" || u.role === "city_operator" ? u.city_id && !u.agency_id : true), { message: "City users need a city and no agency" })
  .refine((u) => (u.role === "agency_user" ? u.agency_id && !u.city_id : true), { message: "Agency users need an agency and no city" })
  .refine((u) => (u.role === "admin" ? !u.agency_id && !u.city_id : true), { message: "Administrators are not linked to a city or agency" });

adminRouter.post(
  "/admin/users",
  asyncRoute(async (req, res) => {
    const input = validate(UserInput, req.body);
    const password = temporaryPassword();
    const client = db();
    const { data, error } = await client.auth.admin.createUser({ email: input.email, password, email_confirm: true });
    if (error) {
      await log(req, "admin.user.create", false, { email: input.email, error: error.message });
      throw new HttpError(400, "CREATE_FAILED", error.message.includes("already") ? "A user with this email already exists" : "Creating the user failed");
    }
    const { data: profile, error: pe } = await client
      .from("profiles")
      .insert({ user_id: data.user.id, full_name: input.full_name, role: input.role, city_id: input.city_id, agency_id: input.agency_id })
      .select()
      .single();
    if (pe) {
      await client.auth.admin.deleteUser(data.user.id); // keep auth and profiles consistent
      await log(req, "admin.user.create", false, { email: input.email, error: pe.message });
      throw new HttpError(400, "CREATE_FAILED", "Creating the user failed: check the city or agency");
    }
    await log(req, "admin.user.create", true, { user_id: data.user.id, role: input.role, city_id: input.city_id, agency_id: input.agency_id });
    const body: CreatedUserResponse = {
      user: { ...(profile as Omit<AdminUser, "email" | "last_sign_in_at" | "banned">), email: input.email, last_sign_in_at: null, banned: false },
      temporaryPassword: password,
    };
    res.status(201).json(body);
  }),
);

adminRouter.post(
  "/admin/users/:id/disable",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const { disabled } = validate(z.object({ disabled: z.boolean() }), req.body);
    if (id === req.admin!.userId) throw new HttpError(400, "SELF", "You cannot disable your own account");
    const { error } = await db().auth.admin.updateUserById(id, { ban_duration: disabled ? "876000h" : "none" });
    if (error) throw new HttpError(400, "UPDATE_FAILED", "Updating the user failed");
    await log(req, disabled ? "admin.user.disable" : "admin.user.enable", true, { user_id: id });
    res.json({ user_id: id, banned: disabled });
  }),
);

adminRouter.post(
  "/admin/users/:id/reset-password",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const password = temporaryPassword();
    const { error } = await db().auth.admin.updateUserById(id, { password });
    if (error) throw new HttpError(400, "UPDATE_FAILED", "Resetting the password failed");
    await log(req, "admin.user.reset_password", true, { user_id: id });
    res.json({ user_id: id, temporaryPassword: password });
  }),
);

// ---------------------------------------------------------------------------
// Edit and delete
// ---------------------------------------------------------------------------

async function countRows(table: "profiles" | "reports" | "incidents", column: "city_id" | "agency_id", id: string): Promise<number> {
  const { count, error } = await db().from(table).select("*", { count: "exact", head: true }).eq(column, id);
  if (error) throw new Error(`count ${table}: ${error.message}`);
  return count ?? 0;
}

/** Throws when removing this admin would leave the system without one. */
async function assertNotLastAdmin(userId: string): Promise<void> {
  const admins = must(await db().from("profiles").select("user_id").eq("role", "admin"), "admins") as { user_id: string }[];
  if (admins.some((a) => a.user_id === userId) && admins.length <= 1) {
    throw new HttpError(409, "LAST_ADMIN", "זהו מנהל המערכת האחרון. אי אפשר להסיר אותו");
  }
}

async function loadProfile(userId: string) {
  const { data, error } = await db().from("profiles").select("user_id, role").eq("user_id", userId).maybeSingle<{ user_id: string; role: string }>();
  if (error) throw new Error(`profile: ${error.message}`);
  if (!data) throw notFound("User not found");
  return data;
}

adminRouter.post(
  "/admin/users/:id",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const input = validate(UserInput, req.body);
    const current = await loadProfile(id);
    if (current.role !== input.role) {
      if (id === req.admin!.userId) throw new HttpError(400, "SELF", "אי אפשר לשנות את התפקיד של עצמך");
      if (current.role === "admin") await assertNotLastAdmin(id);
    }

    const client = db();
    const { data: before, error: readError } = await client.auth.admin.getUserById(id);
    if (readError || !before.user) throw notFound("User not found");
    const emailChanged = before.user.email !== input.email;
    if (emailChanged) {
      const { error } = await client.auth.admin.updateUserById(id, { email: input.email, email_confirm: true });
      if (error) throw new HttpError(400, "UPDATE_FAILED", error.message.includes("already") ? "כבר קיים משתמש עם האימייל הזה" : "עדכון האימייל נכשל");
    }
    const { error } = await client
      .from("profiles")
      .update({ full_name: input.full_name, role: input.role, city_id: input.city_id, agency_id: input.agency_id })
      .eq("user_id", id);
    if (error) {
      // Keep auth and profile consistent.
      if (emailChanged && before.user.email) await client.auth.admin.updateUserById(id, { email: before.user.email, email_confirm: true });
      await log(req, "admin.user.update", false, { user_id: id, error: error.message });
      throw new HttpError(400, "UPDATE_FAILED", "עדכון המשתמש נכשל: בדקו את העיר או הגוף");
    }
    await log(req, "admin.user.update", true, { user_id: id, role: input.role, city_id: input.city_id, agency_id: input.agency_id, email_changed: emailChanged });
    res.json({ user_id: id });
  }),
);

adminRouter.post(
  "/admin/users/:id/delete",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    if (id === req.admin!.userId) throw new HttpError(400, "SELF", "אי אפשר למחוק את המשתמש של עצמך");
    await loadProfile(id);
    await assertNotLastAdmin(id);
    // The profile cascades; reports, decisions and audit entries stay.
    const { error } = await db().auth.admin.deleteUser(id);
    if (error) throw new HttpError(400, "DELETE_FAILED", "מחיקת המשתמש נכשלה");
    await log(req, "admin.user.delete", true, { user_id: id });
    res.json({ user_id: id, deleted: true });
  }),
);

adminRouter.post(
  "/admin/agencies/:id/delete",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const [reports, users] = await Promise.all([countRows("reports", "agency_id", id), countRows("profiles", "agency_id", id)]);
    if (reports || users) {
      await log(req, "admin.agency.delete", false, { agency_id: id, reports, users });
      throw new HttpError(409, "NOT_EMPTY", `אי אפשר למחוק: לגוף יש ${reports} דיווחים ו-${users} משתמשים. אפשר להשבית אותו במקום`);
    }
    const { data, error } = await db().from("agencies").delete().eq("id", id).select("agency_code, name_he").maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw notFound("Agency not found");
    await log(req, "admin.agency.delete", true, { agency_id: id, ...data });
    res.json({ id, deleted: true });
  }),
);

adminRouter.post(
  "/admin/cities/:id/delete",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const [users, reports, incidents] = await Promise.all([
      countRows("profiles", "city_id", id),
      countRows("reports", "city_id", id),
      countRows("incidents", "city_id", id),
    ]);
    if (users || reports || incidents) {
      await log(req, "admin.city.delete", false, { city_id: id, users, reports, incidents });
      throw new HttpError(409, "NOT_EMPTY", `אי אפשר למחוק: בעיר יש ${users} משתמשים, ${reports} דיווחים ו-${incidents} אירועים`);
    }
    // Service nodes, resources and agency authorisations cascade.
    const { data, error } = await db().from("cities").delete().eq("id", id).select("city_code, name_he").maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw notFound("City not found");
    await log(req, "admin.city.delete", true, { city_id: id, ...data });
    res.json({ id, deleted: true });
  }),
);

// ---------------------------------------------------------------------------
// Full city deletion (city and everything in it)
// ---------------------------------------------------------------------------

async function cityContents(id: string): Promise<AdminCityContents & { userIds: string[] }> {
  const client = db();
  const { data: city, error } = await client.from("cities").select("city_code, name_he").eq("id", id).maybeSingle<{ city_code: string; name_he: string }>();
  if (error) throw new Error(error.message);
  if (!city) throw notFound("City not found");
  const count = async (table: string) => {
    const r = await client.from(table).select("*", { count: "exact", head: true }).eq("city_id", id);
    if (r.error) throw new Error(`count ${table}: ${r.error.message}`);
    return r.count ?? 0;
  };
  // Administrators are never deleted with a city, even if one was linked to it.
  const profiles = must(
    await client.from("profiles").select("user_id, full_name").eq("city_id", id).in("role", ["city_commander", "city_operator"]),
    "city users",
  ) as { user_id: string; full_name: string }[];
  const authUsers = await listAuthUsers();
  const [reports, incidents, tasks, services, resources] = await Promise.all(["reports", "incidents", "tasks", "service_nodes", "resources"].map(count)) as [number, number, number, number, number];
  return {
    ...city,
    userIds: profiles.map((p) => p.user_id),
    users: profiles.map((p) => ({ full_name: p.full_name, email: authUsers.get(p.user_id)?.email ?? null })),
    reports,
    incidents,
    tasks,
    services,
    resources,
  };
}

adminRouter.get(
  "/admin/cities/:id/contents",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const { userIds: _ids, ...body } = await cityContents(id);
    res.json(body satisfies AdminCityContents);
  }),
);

/**
 * Irreversible. The caller must repeat the city's code, so a wrong id cannot wipe a city.
 * Not a single transaction: users go first (the database refuses to delete a city that still has
 * them). If a step fails, running it again finishes the job.
 */
adminRouter.post(
  "/admin/cities/:id/purge",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const { confirm_code } = validate(z.object({ confirm_code: z.string() }).strict(), req.body);
    const contents = await cityContents(id);
    const { userIds, users, ...summary } = contents;
    const details = { city_id: id, ...summary, users: users.length };
    if (confirm_code !== contents.city_code) {
      await log(req, "admin.city.purge", false, { ...details, reason: "wrong confirmation code" });
      throw new HttpError(400, "CONFIRMATION_MISMATCH", "המזהה שהוקלד לא תואם למזהה העיר");
    }

    const client = db();
    // An admin linked to this city is only unlinked.
    must(await client.from("profiles").update({ city_id: null }).eq("city_id", id).eq("role", "admin"), "unlink admins");
    for (const userId of userIds) {
      const { error } = await client.auth.admin.deleteUser(userId);
      if (error) {
        await log(req, "admin.city.purge", false, { ...details, reason: `user delete failed: ${error.message}` });
        throw new HttpError(502, "PURGE_INCOMPLETE", "מחיקת אחד המשתמשים נכשלה. העיר לא נמחקה. נסו שוב");
      }
    }
    // Incidents, reports, tasks, timeline, services, resources and authorisations cascade.
    const { error } = await client.from("cities").delete().eq("id", id);
    if (error) {
      await log(req, "admin.city.purge", false, { ...details, reason: error.message });
      throw new HttpError(502, "PURGE_INCOMPLETE", "המשתמשים נמחקו אבל מחיקת העיר נכשלה. נסו שוב");
    }
    await log(req, "admin.city.purge", true, details);
    res.json({ id, deleted: true });
  }),
);

// ---------------------------------------------------------------------------
// System-wide situation (read only)
// ---------------------------------------------------------------------------

/** PostgREST returns at most 1000 rows per request, so read in pages. */
async function fetchAll<T>(table: string, columns: string, scope?: { column: "city_id" | "agency_id"; id: string }): Promise<T[]> {
  const size = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const query = db().from(table).select(columns).order("created_at").order("id").range(from, from + size - 1);
    const { data, error } = await (scope ? query.eq(scope.column, scope.id) : query);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data as T[]));
    if (data.length < size) return rows;
  }
}

async function adminIncidentRisk(cityIds: readonly string[]): Promise<Map<string, IncidentRiskResult>> {
  const cities = [...new Set(cityIds)];
  const risks = new Map<string, IncidentRiskResult>();
  const batchSize = 8;
  for (let index = 0; index < cities.length; index += batchSize) {
    const batch = await Promise.all(cities.slice(index, index + batchSize).map((cityId) => getCityRiskAssessment(cityId, now(cityId))));
    for (const city of batch) for (const incident of [...city.active, ...city.closed]) risks.set(incident.incidentId, incident);
  }
  return risks;
}

function adminRiskOrder(incidentId: string, risks: ReadonlyMap<string, IncidentRiskResult>) {
  const risk = risks.get(incidentId);
  return { incidentId, score: risk?.score ?? null, coveragePercent: risk?.coveragePercent ?? 0 };
}

adminRouter.get(
  "/admin/situation",
  asyncRoute(async (_req, res) => {
    const [cities, agencies, incidents, reports] = await Promise.all([
      fetchAll<SituationInput["cities"][number]>("cities", "id, city_code, name_he, center_lat, center_lng"),
      fetchAll<SituationInput["agencies"][number]>("agencies", "id, agency_code, name_he, category, active"),
      fetchAll<Omit<SituationInput["incidents"][number], "risk_band">>("incidents", "id, city_id, status, created_at, resolved_at"),
      fetchAll<SituationInput["reports"][number]>("reports", "agency_id, incident_id, created_at"),
    ]);
    const risks = await adminIncidentRisk(incidents.filter((incident) => incident.status !== "RESOLVED").map((incident) => incident.city_id));
    res.set("Cache-Control", "no-store");
    res.json(buildSituation({ cities, agencies, reports, incidents: incidents.map((incident) => ({
      ...incident, risk_band: risks.get(incident.id)?.band ?? null,
    })) }));
  }),
);

const IncidentQuery = z
  .object({ cityId: Uuid.optional(), agencyId: Uuid.optional() })
  .refine((q) => Boolean(q.cityId) !== Boolean(q.agencyId), { message: "Send exactly one of cityId or agencyId" });

/** Titles, scores and statuses only: report texts stay inside the city. */
adminRouter.get(
  "/admin/incidents",
  asyncRoute(async (req, res) => {
    const { cityId, agencyId } = validate(IncidentQuery, req.query);
    const columns = "id, city_id, title_he, status, created_at, cities(name_he)";
    type IncidentRow = Omit<AdminIncidentRow, "city_name_he" | "risk_score" | "risk_band"> & { cities: { name_he: string } | null };
    let rows: IncidentRow[];
    let risks: Map<string, IncidentRiskResult>;
    if (agencyId) {
      const reports = await fetchAll<{ incident_id: string | null; city_id: string }>("reports", "incident_id, city_id", { column: "agency_id", id: agencyId });
      const citiesByIncident = new Map(reports.flatMap((report) => report.incident_id ? [[report.incident_id, report.city_id] as const] : []));
      if (citiesByIncident.size === 0) {
        res.json([]);
        return;
      }
      risks = await adminIncidentRisk([...citiesByIncident.values()]);
      const ids = [...citiesByIncident.keys()].sort((a, b) => compareRisk(adminRiskOrder(a, risks), adminRiskOrder(b, risks))).slice(0, 200);
      rows = must(await db().from("incidents").select(columns).in("id", ids), "admin incidents") as unknown as IncidentRow[];
    } else {
      rows = await fetchAll<IncidentRow>("incidents", columns, { column: "city_id", id: cityId! });
      risks = await adminIncidentRisk(rows.map((row) => row.city_id));
    }
    rows.sort((a, b) => compareRisk(adminRiskOrder(a.id, risks), adminRiskOrder(b.id, risks)));
    const body: AdminIncidentRow[] = rows.slice(0, 200).map(({ cities, ...row }) => ({ ...row, city_name_he: cities?.name_he ?? "",
      risk_score: risks.get(row.id)?.score ?? null, risk_band: risks.get(row.id)?.band ?? null,
    }));
    res.set("Cache-Control", "no-store");
    res.json(body);
  }),
);

// ---------------------------------------------------------------------------
// Service catalogue: one list for the whole system (005). Database triggers copy it into
// every city's service_nodes and keep each city's own status.
// ---------------------------------------------------------------------------

const CATALOG_COLUMNS = "id, key, name_he, type, criticality, depends_on, backup_type, backup_minutes";

async function loadCatalog(): Promise<CatalogService[]> {
  const { data, error } = await db().from("service_catalog").select(CATALOG_COLUMNS).order("criticality", { ascending: false }).order("name_he");
  if (error) {
    if (/service_catalog/.test(error.message)) {
      throw new HttpError(409, "MIGRATION_REQUIRED", "צריך להריץ ב-Supabase את supabase/migrations/005_resolved_at_service_catalog.sql");
    }
    throw new Error(`service_catalog: ${error.message}`);
  }
  return data as CatalogService[];
}

async function openIncidentsUsing(key: string): Promise<number> {
  const { count, error } = await db().from("incidents").select("*", { count: "exact", head: true }).neq("status", "RESOLVED").contains("affected_service_keys", [key]);
  if (error) throw new Error(`open incidents: ${error.message}`);
  return count ?? 0;
}

const ServiceInput = z
  .object({
    name_he: z.string().trim().min(2).max(120),
    type: z.enum(SERVICE_NODE_TYPES),
    criticality: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    depends_on: z.array(z.string().regex(/^[a-z0-9_]+$/)).max(30),
    backup_type: z.string().trim().min(1).max(80).nullable(),
    backup_minutes: z.number().int().min(0).max(100_000).nullable(),
  })
  .strict();

function assertValidDependencies(catalog: CatalogService[], key: string, dependsOn: string[]): void {
  const keys = new Set(catalog.map((s) => s.key));
  if (dependsOn.some((d) => !keys.has(d))) throw new HttpError(400, "UNKNOWN_DEPENDENCY", "אחת התלויות לא קיימת ברשימת השירותים");
  if (createsCycle(catalog, key, dependsOn)) throw new HttpError(400, "DEPENDENCY_CYCLE", "נוצרת תלות מעגלית: שירות לא יכול להיות תלוי בעצמו, גם לא דרך שירות אחר");
}

adminRouter.get(
  "/admin/services",
  asyncRoute(async (_req, res) => {
    const catalog = await loadCatalog();
    const cities = await fetchAll<{ id: string }>("cities", "id");
    const risks = await adminIncidentRisk(cities.map((city) => city.id));
    const counts = new Map<string, number>();
    for (const risk of risks.values()) {
      if (risk.status === "RESOLVED") continue;
      for (const key of directRiskServiceKeys(risk)) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const body: AdminServices = {
      services: catalog.map((s) => ({ ...s, open_incidents: counts.get(s.key) ?? 0 })),
      city_count: cities.length,
    };
    res.json(body);
  }),
);

adminRouter.post(
  "/admin/services",
  asyncRoute(async (req, res) => {
    const input = validate(ServiceInput, req.body);
    const catalog = await loadCatalog();
    const key = `svc_${randomBytes(4).toString("hex")}`;
    assertValidDependencies(catalog, key, input.depends_on);
    // Marker position: spread new services on a ring around each city's centre.
    const angle = catalog.length * 2.4;
    const { data, error } = await db()
      .from("service_catalog")
      .insert({ ...input, key, d_lat: 0.016 * Math.sin(angle), d_lng: 0.019 * Math.cos(angle) })
      .select(CATALOG_COLUMNS)
      .single();
    if (error) throw new Error(`create service: ${error.message}`);
    await log(req, "admin.service.create", true, { key, name_he: input.name_he });
    res.status(201).json(data);
  }),
);

adminRouter.post(
  "/admin/services/:id",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const input = validate(ServiceInput, req.body);
    const catalog = await loadCatalog();
    const current = catalog.find((s) => s.id === id);
    if (!current) throw notFound("Service not found");
    assertValidDependencies(catalog, current.key, input.depends_on);
    const { data, error } = await db().from("service_catalog").update(input).eq("id", id).select(CATALOG_COLUMNS).single();
    if (error) throw new Error(`update service: ${error.message}`);
    await log(req, "admin.service.update", true, { key: current.key, name_he: input.name_he });
    res.json(data);
  }),
);

adminRouter.post(
  "/admin/services/:id/delete",
  asyncRoute(async (req, res) => {
    const { id } = validate(IdParam, req.params);
    const current = (await loadCatalog()).find((s) => s.id === id);
    if (!current) throw notFound("Service not found");
    const open = await openIncidentsUsing(current.key);
    if (open) {
      await log(req, "admin.service.delete", false, { key: current.key, open_incidents: open });
      throw new HttpError(409, "SERVICE_IN_USE", `אי אפשר למחוק: ${open} אירועים פתוחים משפיעים על השירות הזה`);
    }
    const { error } = await db().from("service_catalog").delete().eq("id", id);
    if (error) throw new Error(`delete service: ${error.message}`);
    await log(req, "admin.service.delete", true, { key: current.key, name_he: current.name_he });
    res.json({ id, deleted: true });
  }),
);
