/**
 * OWNER: Team C. Mounted at /api. Routes: /assessment/summary, /assessment/analytics.
 * Both require a signed-in city user. The client's realtime store already carries incidents
 * and contradictions; these routes exist for a one-shot computed view (e.g. a refresh action
 * or a non-browser caller such as the AI engine) rather than being the client's main source.
 */
import { Router } from "express";
import type { Contradiction, Incident } from "@ccc/shared";
import { requireCityUser } from "../core/auth.ts";
import { db, must } from "../core/db.ts";
import { asyncRoute } from "../core/errors.ts";

export const analysisRouter = Router();

analysisRouter.get(
  "/assessment/summary",
  requireCityUser,
  asyncRoute(async (req, res) => {
    const cityId = req.city!.cityId;
    const incidents = must(
      await db().from("incidents").select("*").eq("city_id", cityId).neq("status", "RESOLVED").order("risk_score", { ascending: false }),
      "assessment.summary: incidents",
    ) as Incident[];
    const contradictions = must(
      await db().from("contradictions").select("*").eq("city_id", cityId).eq("resolved", false).order("created_at", { ascending: false }),
      "assessment.summary: contradictions",
    ) as Contradiction[];

    res.json({
      topIncidents: incidents.slice(0, 10),
      openContradictions: contradictions,
      counts: {
        activeIncidents: incidents.length,
        criticalIncidents: incidents.filter((i) => i.risk_score >= 80).length,
        openContradictions: contradictions.length,
      },
    });
  }),
);

analysisRouter.get(
  "/assessment/analytics",
  requireCityUser,
  asyncRoute(async (req, res) => {
    const cityId = req.city!.cityId;
    const incidents = must(
      await db().from("incidents").select("domains, risk_score, trend").eq("city_id", cityId),
      "assessment.analytics: incidents",
    ) as Pick<Incident, "domains" | "risk_score" | "trend">[];

    const byDomain: Record<string, number> = {};
    for (const incident of incidents) for (const domain of incident.domains) byDomain[domain] = (byDomain[domain] ?? 0) + 1;

    res.json({
      byDomain,
      avgRiskScore: incidents.length ? Math.round(incidents.reduce((sum, i) => sum + i.risk_score, 0) / incidents.length) : 0,
      escalating: incidents.filter((i) => i.trend === "ESCALATING").length,
    });
  }),
);
