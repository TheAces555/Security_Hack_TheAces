import { Router } from "express";
import { z } from "zod";
import { requireCityUser } from "../core/auth.ts";
import { now } from "../core/clock.ts";
import { asyncRoute, validate } from "../core/errors.ts";
import { cityRateLimit } from "../core/rateLimit.ts";
import { getIncidentCriteria } from "./incidentCriteria.ts";
import { getCityRiskAssessment } from "./cityRiskStore.ts";
import { getCityResourceAllocation } from "./allocationStore.ts";

export const analysisRouter = Router();

const query = z.strictObject({
  asOf: z.iso.datetime({ offset: true }).refine((value) => !value.startsWith("0000-") && Number.isFinite(Date.parse(value))).optional(),
});

analysisRouter.get("/assessment/summary", requireCityUser, cityRateLimit,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const { asOf } = validate(query, req.query);
    const evaluationTime = asOf === undefined ? now(cityId) : new Date(asOf);
    res.set("Cache-Control", "no-store");
    res.json(await getCityRiskAssessment(cityId, evaluationTime));
  }),
);

analysisRouter.get("/assessment/resource-allocation", requireCityUser, cityRateLimit,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const { asOf } = validate(query, req.query);
    res.set("Cache-Control", "no-store");
    res.json(await getCityResourceAllocation(cityId, asOf === undefined ? now(cityId) : new Date(asOf)));
  }),
);

analysisRouter.get("/assessment/incidents/:id/criteria", requireCityUser, cityRateLimit,
  asyncRoute(async (req, res) => {
    const { cityId } = req.city!;
    const incidentId = validate(z.uuid(), req.params.id);
    const { asOf } = validate(query, req.query);
    res.set("Cache-Control", "no-store");
    res.json(await getIncidentCriteria(cityId, incidentId, asOf === undefined ? now(cityId) : new Date(asOf)));
  }),
);
