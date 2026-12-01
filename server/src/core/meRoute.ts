import { Router } from "express";
import type { MeResponse } from "@ccc/shared";
import { db } from "./db.ts";
import { asyncRoute, forbidden, unauthorized } from "./errors.ts";
import { getClock } from "./clock.ts";
import { cityRateLimit } from "./rateLimit.ts";

/** GET /api/me: who am I, which city or agency, and the city clock. Works for every role. */
export const meRouter = Router();

meRouter.get(
  "/me",
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const h = req.header("authorization");
    const token = h?.startsWith("Bearer ") ? h.slice(7) : null;
    if (!token) throw unauthorized();
    const { data: auth, error } = await db().auth.getUser(token);
    if (error || !auth.user) throw unauthorized("Session expired or invalid, sign in again");

    const { data: profile } = await db()
      .from("profiles")
      .select("user_id, full_name, role, city_id, agency_id")
      .eq("user_id", auth.user.id)
      .maybeSingle<MeResponse["profile"]>();
    if (!profile) throw forbidden("No profile for this user");

    const city = profile.city_id ? (await db().from("cities").select("*").eq("id", profile.city_id).single()).data : null;
    const agency = profile.agency_id ? (await db().from("agencies").select("id, name_he, agency_code").eq("id", profile.agency_id).single()).data : null;

    const body: MeResponse = {
      profile,
      email: auth.user.email ?? null,
      city,
      agency,
      clock: profile.city_id ? getClock(profile.city_id) : null,
    };
    res.json(body);
  }),
);

/** GET /api/clock: the caller's city clock (polled by the shell). */
meRouter.get(
  "/clock",
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const h = req.header("authorization");
    const token = h?.startsWith("Bearer ") ? h.slice(7) : null;
    if (!token) throw unauthorized();
    const { data: auth } = await db().auth.getUser(token);
    if (!auth.user) throw unauthorized();
    const { data } = await db().from("profiles").select("city_id").eq("user_id", auth.user.id).maybeSingle<{ city_id: string | null }>();
    if (!data?.city_id) throw forbidden("This account is not linked to a city");
    res.json(getClock(data.city_id));
  }),
);
