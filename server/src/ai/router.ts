import { Router } from "express";
import { z } from "zod";
import type { ExerciseBriefingResponse } from "@ccc/shared";
import { requireCityUser, requireRole } from "../core/auth.ts";
import { asyncRoute, HttpError, validate } from "../core/errors.ts";
import { cityRateLimit } from "../core/rateLimit.ts";
import { getLatestExerciseBriefing } from "./briefingStore.ts";
import { listDynamicExercises, loadAssessmentRecommendations, loadExerciseView } from "./dynamicExerciseStore.ts";
import { syntheticIncidentAdvice, syntheticRecommendationsSummary } from "./incidentAdviceStore.ts";
import { approveReportedAdvice, readReportedAdvice } from "./incidentWorkflowStore.ts";

export const aiRouter = Router();

const incidentId = z.object({ id: z.uuid() });
const review = z.strictObject({ briefingId: z.uuid(), candidateId: z.string().min(1).max(240) });
const incidentAdvice = "/incidents/:id/ai-recommendations";

aiRouter.get(incidentAdvice, requireCityUser, cityRateLimit, asyncRoute(async (req, res) => {
  const { id } = validate(incidentId, req.params);
  res.set("Cache-Control", "private, no-store").json(await readReportedAdvice(req.city!, id));
}));
aiRouter.post(`${incidentAdvice}/decision`, requireCityUser, requireRole("city_commander", "admin"), cityRateLimit, asyncRoute(async (req, res) => {
  const { id } = validate(incidentId, req.params);
  const { briefingId, candidateId } = validate(review, req.body);
  res.json(await approveReportedAdvice(req.city!, id, briefingId, candidateId));
}));

// Compatibility for saved recommendations and decisions. All legacy paths are read-only.
aiRouter.get("/briefing", requireCityUser, cityRateLimit, asyncRoute(async (req, res) => {
  res.set("Cache-Control", "private, no-store").json({
    enabled: false, briefing: await getLatestExerciseBriefing(req.city!.cityId),
  } satisfies ExerciseBriefingResponse);
}));
aiRouter.get("/assessment/ai-recommendations", requireCityUser, cityRateLimit, asyncRoute(async (req, res) => {
  res.set("Cache-Control", "private, no-store").json(await loadAssessmentRecommendations(req.city!));
}));
aiRouter.get("/assessment/incident-ai", requireCityUser, cityRateLimit, asyncRoute(async (req, res) => {
  res.set("Cache-Control", "private, no-store").json(await syntheticRecommendationsSummary(req.city!));
}));
const historicalIncidentId = z.object({ id: z.string().regex(/^E-R(?:[1-9]|1[0-6])$/) });
aiRouter.get("/assessment/incident-ai/:id", requireCityUser, cityRateLimit, asyncRoute(async (req, res) => {
  const { id } = validate(historicalIncidentId, req.params);
  res.set("Cache-Control", "private, no-store").json(await syntheticIncidentAdvice(req.city!, id));
}));
aiRouter.get("/exercises", requireCityUser, cityRateLimit, asyncRoute(async (req, res) => {
  res.set("Cache-Control", "private, no-store").json(await listDynamicExercises(req.city!));
}));
aiRouter.get("/exercises/:id", requireCityUser, cityRateLimit, asyncRoute(async (req, res) => {
  const { id } = validate(incidentId, req.params);
  res.set("Cache-Control", "private, no-store").json(await loadExerciseView(req.city!, id));
}));
aiRouter.post(["/briefing", "/decision", "/assessment/ai-recommendations", "/assessment/ai-recommendations/operations",
  "/assessment/ai-recommendations/decision", "/assessment/incident-ai/:id/decision", "/exercises", "/exercises/:id/operations",
  "/exercises/:id/briefing", "/exercises/:id/decision"], requireCityUser, cityRateLimit, (_req, _res, next) => {
  next(new HttpError(410, "AI_WORKFLOW_RETIRED", "Historical recommendations are read-only"));
});
