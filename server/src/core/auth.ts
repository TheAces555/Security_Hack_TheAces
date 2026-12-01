import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { CITY_CODE_PATTERN, CITY_ROLES, type Role } from "@ccc/shared";
import { audit } from "./audit.ts";
import { db } from "./db.ts";
import { forbidden, unauthorized } from "./errors.ts";

export interface CityIdentity {
  userId: string;
  role: Role;
  cityId: string;
  /** 10-digit system code, e.g. "0000000001". */
  cityCode: string;
}

export interface AdminIdentity {
  userId: string;
}

export interface AgencyIdentity {
  agencyId: string;
  via: "user" | "key";
  userId?: string;
  keyId?: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      city?: CityIdentity;
      agency?: AgencyIdentity;
      admin?: AdminIdentity;
    }
  }
}

// ---------------------------------------------------------------------------
// API keys
// ---------------------------------------------------------------------------

const KEY_PREFIX = "ccc_";
const KEY_PATTERN = /^ccc_[A-Za-z0-9_-]{43}$/;

/** New agency API key: 32 random bytes. Show it once; store only hashApiKey(key). */
export function generateApiKey(): string {
  return KEY_PREFIX + randomBytes(32).toString("base64url");
}

/** SHA-256 is sufficient (no salt/stretching needed) because keys are 256-bit random values. */
export function hashApiKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

export function isWellFormedApiKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

/** Constant-time comparison of two hex digests. */
export function sameHash(a: string, b: string): boolean {
  const ba = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function bearerToken(req: Request): string | null {
  const h = req.header("authorization");
  if (!h?.startsWith("Bearer ")) return null;
  const token = h.slice(7).trim();
  return token.length > 0 && token.length < 4096 ? token : null;
}

/** Verifies a Supabase access token with the Auth server and returns the user id. */
async function verifyJwt(token: string): Promise<string | null> {
  const { data, error } = await db().auth.getUser(token);
  return error || !data.user ? null : data.user.id;
}

interface ProfileRow {
  user_id: string;
  role: Role;
  city_id: string | null;
  agency_id: string | null;
  cities: { city_code: string } | null;
}

async function loadProfile(userId: string): Promise<ProfileRow | null> {
  const { data, error } = await db()
    .from("profiles")
    .select("user_id, role, city_id, agency_id, cities(city_code)")
    .eq("user_id", userId)
    .maybeSingle<ProfileRow>();
  if (error) throw new Error(`loadProfile: ${error.message}`);
  return data;
}

const run =
  (fn: (req: Request) => Promise<void>): RequestHandler =>
  (req: Request, _res: Response, next: NextFunction) => {
    fn(req).then(() => next(), next);
  };

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

/**
 * Municipal user. Sets req.city from the verified JWT and the user's profile.
 * The city always comes from the profile, never from the request.
 */
export const requireCityUser: RequestHandler = run(async (req) => {
  const token = bearerToken(req);
  if (!token) throw unauthorized();
  const userId = await verifyJwt(token);
  if (!userId) throw unauthorized("Session expired or invalid, sign in again");
  const profile = await loadProfile(userId);
  if (!profile) throw forbidden("No profile for this user");
  const isCityRole = (CITY_ROLES as readonly Role[]).includes(profile.role) || profile.role === "admin";
  if (!isCityRole || !profile.city_id || !profile.cities) throw forbidden("This account is not linked to a city");
  req.city = { userId, role: profile.role, cityId: profile.city_id, cityCode: profile.cities.city_code };
});

/** System administrator (role "admin"). Sets req.admin. */
export const requireAdmin: RequestHandler = run(async (req) => {
  const token = bearerToken(req);
  if (!token) throw unauthorized();
  const userId = await verifyJwt(token);
  if (!userId) throw unauthorized("Session expired or invalid, sign in again");
  const profile = await loadProfile(userId);
  if (profile?.role !== "admin") {
    await audit({ actorType: "CITY_USER", actorId: userId, action: "admin.denied", ip: req.ip, success: false, details: { path: req.path } });
    throw forbidden("System administrators only");
  }
  req.admin = { userId };
});

/** Use after requireCityUser. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.city || !roles.includes(req.city.role)) {
      next(forbidden(`Requires role: ${roles.join(" or ")}`));
      return;
    }
    next();
  };
}

/**
 * External agency, authenticated by an agency user's JWT or by the X-Agency-Key header.
 * Failed attempts are written to the audit log.
 */
export const requireAgency: RequestHandler = run(async (req) => {
  const key = req.header("x-agency-key");
  if (key !== undefined) {
    const fail = async (reason: string) => {
      await audit({ actorType: "AGENCY_KEY", actorId: null, action: "agency.auth", ip: req.ip, success: false, details: { reason } });
      return unauthorized("Invalid agency key");
    };
    if (!isWellFormedApiKey(key)) throw await fail("malformed");
    const hash = hashApiKey(key);
    const { data, error } = await db()
      .from("agency_api_keys")
      .select("id, agency_id, key_hash, revoked")
      .eq("key_hash", hash)
      .maybeSingle<{ id: string; agency_id: string; key_hash: string; revoked: boolean }>();
    if (error) throw new Error(`requireAgency: ${error.message}`);
    if (!data || !sameHash(data.key_hash, hash)) throw await fail("unknown");
    if (data.revoked) throw await fail("revoked");
    if (!(await agencyIsActive(data.agency_id))) throw await fail("agency inactive");
    void db().from("agency_api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", data.id).then();
    req.agency = { agencyId: data.agency_id, via: "key", keyId: data.id };
    return;
  }

  const token = bearerToken(req);
  if (!token) throw unauthorized("Send an agency user token or an X-Agency-Key header");
  const userId = await verifyJwt(token);
  if (!userId) throw unauthorized("Session expired or invalid, sign in again");
  const profile = await loadProfile(userId);
  if (!profile || profile.role !== "agency_user" || !profile.agency_id) {
    await audit({ actorType: "AGENCY_USER", actorId: userId, action: "agency.auth", ip: req.ip, success: false, details: { reason: "not an agency user" } });
    throw forbidden("This account is not an agency account");
  }
  if (!(await agencyIsActive(profile.agency_id))) throw forbidden("This agency is disabled");
  req.agency = { agencyId: profile.agency_id, via: "user", userId };
});

async function agencyIsActive(agencyId: string): Promise<boolean> {
  const { data } = await db().from("agencies").select("active").eq("id", agencyId).maybeSingle<{ active: boolean }>();
  return Boolean(data?.active);
}

/**
 * Resolves a city code to a city the agency is authorised for.
 * Returns null both when the city does not exist and when access is missing,
 * so callers cannot probe which city codes exist.
 */
export async function agencyMayAccessCity(agencyId: string, cityCode: string): Promise<{ cityId: string } | null> {
  if (!CITY_CODE_PATTERN.test(cityCode)) return null;
  const { data: city, error } = await db().from("cities").select("id").eq("city_code", cityCode).maybeSingle<{ id: string }>();
  if (error) throw new Error(`agencyMayAccessCity: ${error.message}`);
  if (!city) return null;
  const { data: access, error: e2 } = await db()
    .from("agency_city_access")
    .select("id")
    .eq("agency_id", agencyId)
    .eq("city_id", city.id)
    .maybeSingle();
  if (e2) throw new Error(`agencyMayAccessCity: ${e2.message}`);
  return access ? { cityId: city.id } : null;
}
