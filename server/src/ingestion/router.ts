/**
 * OWNER: Team A. Mounted at /api. Routes: /v1/reports, /v1/cities/:cityCode/verify,
 * /reports/manual, /reports/:id/seen, /services/options. (/sim/* not built yet.)
 * GET /v1/cities lists the cities an agency may report to (for the agency portal form).
 * Agency routes: requireAgency + agencyRateLimit, and audit every submission.
 */
import { Router } from "express";
import { z } from "zod";
import { AGENCY_BOARD_HOURS, type AgencyBoard, type AgencyCityOption } from "@ccc/shared";
import { agencyMayAccessCity, requireAgency, requireCityUser } from "../core/auth.ts";
import { db, must } from "../core/db.ts";
import { asyncRoute, notFound, validate } from "../core/errors.ts";
import { agencyRateLimit, cityRateLimit } from "../core/rateLimit.ts";
import { buildAgencyBoard, type AgencyBoardRow } from "./agencyBoard.ts";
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

/**
 * Cities this agency may report to, with what the report form needs: map centre and the city's
 * service nodes. Only authorised cities are returned.
 */
ingestionRouter.get(
  "/v1/cities",
  requireAgency,
  agencyRateLimit,
  asyncRoute(async (req, res) => {
    const access = must(await db().from("agency_city_access").select("city_id").eq("agency_id", req.agency!.agencyId), "agency cities") as { city_id: string }[];
    const ids = access.map((a) => a.city_id);
    if (ids.length === 0) {
      res.json([]);
      return;
    }
    const [cities, nodes] = await Promise.all([
      db().from("cities").select("id, city_code, name_he, center_lat, center_lng, default_zoom").in("id", ids).order("city_code"),
      db().from("service_nodes").select("city_id, key, name_he, type").in("city_id", ids).order("name_he"),
    ]);
    if (cities.error || nodes.error) throw new Error(cities.error?.message ?? nodes.error?.message);
    const body: AgencyCityOption[] = (cities.data ?? []).map((c) => ({
      cityCode: c.city_code,
      nameHe: c.name_he,
      center: { lat: c.center_lat, lng: c.center_lng, zoom: c.default_zoom },
      services: (nodes.data ?? []).filter((n) => n.city_id === c.id).map((n) => ({ key: n.key, nameHe: n.name_he, type: n.type })),
    }));
    res.json(body);
  }),
);

/** The agency's own reports: the last day, plus older ones that are still open. */
ingestionRouter.get(
  "/v1/agency/board",
  requireAgency,
  agencyRateLimit,
  asyncRoute(async (req, res) => {
    const now = new Date();
    const since = new Date(now.getTime() - AGENCY_BOARD_HOURS * 3_600_000).toISOString();
    const columns = "id, incident_id, title_he, reported_severity, created_at, seen_by_city, cities(city_code, name_he)";
    // Reports also reference a suggested incident. The board displays the incident linked by Fusion.
    const linkedIncident = "incidents!reports_city_id_incident_id_fkey";
    // The agency id comes from the identity, never from the request.
    const own = (relation: string) => db().from("reports").select(`${columns}, ${relation}(status, resolved_at)`).eq("agency_id", req.agency!.agencyId).order("created_at", { ascending: false }).limit(500);
    const [recent, older] = await Promise.all([
      own(linkedIncident).gte("created_at", since),
      own(`${linkedIncident}!inner`).lt("created_at", since).neq("incidents.status", "RESOLVED"),
    ]);
    const items = buildAgencyBoard(must(recent, "agency board") as unknown as AgencyBoardRow[]);
    const shown = new Set(items.map((i) => i.id));
    const body: AgencyBoard = {
      generated_at: now.toISOString(),
      items,
      // An incident the agency reported again today is already in the list above.
      olderOpen: buildAgencyBoard(must(older, "agency board: older") as unknown as AgencyBoardRow[]).filter((i) => !shown.has(i.id)),
    };
    res.json(body);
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
