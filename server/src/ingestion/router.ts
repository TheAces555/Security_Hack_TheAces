/**
 * OWNER: Team A. Mounted at /api. Routes: /v1/reports, /v1/cities/:cityCode/verify,
 * /reports/manual, /reports/:id/seen, /services/options. (/sim/* not built yet.)
 * Agency routes: requireAgency + agencyRateLimit, and audit every submission.
 */
import { Router } from "express";
import { z } from "zod";
import { agencyMayAccessCity, requireAgency, requireCityUser } from "../core/auth.ts";
import { db, must } from "../core/db.ts";
import { asyncRoute, notFound, validate } from "../core/errors.ts";
import { agencyRateLimit, cityRateLimit } from "../core/rateLimit.ts";
import { ingestReport } from "./ingest.ts";

export const ingestionRouter = Router();

const agencySubmission = z.object({ cityCode: z.string(), report: z.unknown() }).strict();
const uuid = z.uuid();

/** External agency submits a report to a city that authorised it. */
ingestionRouter.post(
  "/v1/reports",
  requireAgency,
  agencyRateLimit,
  asyncRoute(async (req, res) => {
    const body = validate(agencySubmission, req.body);
    const result = await ingestReport({ kind: "agency", agency: req.agency! }, body.cityCode, body.report);
    res.status(201).json(result);
  }),
);

/** Lets an agency check a code before submitting. Same answer for unknown and unauthorised cities. */
ingestionRouter.get(
  "/v1/cities/:cityCode/verify",
  requireAgency,
  agencyRateLimit,
  asyncRoute(async (req, res) => {
    const access = await agencyMayAccessCity(req.agency!.agencyId, String(req.params.cityCode));
    if (!access) {
      res.json({ authorized: false });
      return;
    }
    const { data } = await db().from("cities").select("name_he").eq("id", access.cityId).single<{ name_he: string }>();
    res.json({ authorized: true, nameHe: data?.name_he ?? null });
  }),
);

/** City user enters a report by hand ("הוספת אירוע"). The city comes from the JWT, never the body. */
ingestionRouter.post(
  "/reports/manual",
  requireCityUser,
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const result = await ingestReport({ kind: "city", city: req.city! }, req.city!.cityCode, req.body);
    res.status(201).json(result);
  }),
);

ingestionRouter.post(
  "/reports/:id/seen",
  requireCityUser,
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const id = validate(uuid, req.params.id);
    const rows = must(
      await db().from("reports").update({ seen_by_city: true }).eq("city_id", req.city!.cityId).eq("id", id).select("id"),
      "reports.seen",
    ) as { id: string }[];
    if (rows.length === 0) throw notFound("No such report");
    res.json({ ok: true });
  }),
);

/** Service nodes of the caller's city, for dropdowns. */
ingestionRouter.get(
  "/services/options",
  requireCityUser,
  cityRateLimit,
  asyncRoute(async (req, res) => {
    const rows = must(
      await db().from("service_nodes").select("key, name_he, type").eq("city_id", req.city!.cityId).order("name_he"),
      "services.options",
    );
    res.json(rows);
  }),
);
