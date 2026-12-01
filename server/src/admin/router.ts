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
  type AdminAgency,
  type AdminApiKey,
  type AdminCity,
  type AdminOverview,
  type AdminUser,
  type CreatedUserResponse,
  type IssuedKeyResponse,
} from "@ccc/shared";
import { audit } from "../core/audit.ts";
import { generateApiKey, hashApiKey, requireAdmin } from "../core/auth.ts";
import { db, must } from "../core/db.ts";
import { asyncRoute, HttpError, notFound, validate } from "../core/errors.ts";
import { cityRateLimit } from "../core/rateLimit.ts";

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

const CityInput = z.object({
  name_he: z.string().trim().min(2).max(80),
  center_lat: z.number().min(29).max(33.5), // Israel
  center_lng: z.number().min(34).max(36),
  default_zoom: z.number().int().min(8).max(18).default(13),
});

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
    const input = validate(CityInput.partial(), req.body);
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

const UserInput = z
  .object({
    email: z.email().transform((e) => e.trim().toLowerCase()),
    full_name: z.string().trim().min(2).max(80),
    role: z.enum(ROLES),
    city_id: Uuid.nullable().default(null),
    agency_id: Uuid.nullable().default(null),
  })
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
