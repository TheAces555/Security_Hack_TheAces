import { Router } from "express";
import { z } from "zod";
import type { ExerciseBriefingResponse } from "@ccc/shared";
import { requireCityUser, requireRole } from "../core/auth.ts";
import { asyncRoute, forbidden, validate } from "../core/errors.ts";
import { cityRateLimit } from "../core/rateLimit.ts";
import { approveExerciseRecommendation, generateExerciseBriefing, getLatestExerciseBriefing } from "./briefingStore.ts";
import { getPythonServiceSettings } from "./pythonClient.ts";
import { AiResponseValidationError } from "./responseErrors.ts";
import { exerciseOperationSchema } from "./dynamicExercise.ts";
import { applyExerciseOperation, approveDynamicBriefing, createDynamicExercise, generateDynamicBriefing,
  listDynamicExercises, loadExerciseView } from "./dynamicExerciseStore.ts";

export const aiRouter = Router();

aiRouter.get("/briefing", requireCityUser, cityRateLimit, asyncRoute(async (req, res) => {
  res.set("Cache-Control", "private, no-store").json({
    enabled: getPythonServiceSettings() !== null, briefing: await getLatestExerciseBriefing(req.city!.cityId),
  } satisfies ExerciseBriefingResponse);
}));

aiRouter.post("/briefing", requireCityUser, cityRateLimit, asyncRoute(async (req, res) => {
  validate(z.strictObject({}), req.body ?? {});
  try {
    const briefing = await generateExerciseBriefing(req.city!.cityId);
    res.status(201).json({ enabled: true, briefing } satisfies ExerciseBriefingResponse);
  } catch (error) {
    if (error instanceof AiResponseValidationError) {
      console.warn("[ai] response_rejected", { stage: error.stage, rule: error.rule });
    }
    throw error;
  }
}));

const review = z.strictObject({ briefingId: z.uuid(), candidateId: z.string().min(1).max(240) });
aiRouter.post("/decision", requireCityUser, requireRole("city_commander", "admin"), cityRateLimit, asyncRoute(async (req, res) => {
  const { briefingId, candidateId } = validate(review, req.body);
  res.json(await approveExerciseRecommendation(req.city!.cityId, req.city!.userId, briefingId, candidateId));
}));

const exercisePath = z.object({ id: z.uuid() });
const noExerciseInput = z.strictObject({});

aiRouter.get("/exercises", requireCityUser, cityRateLimit, asyncRoute(async (req, res) => {
  res.set("Cache-Control", "private, no-store").json(await listDynamicExercises(req.city!));
}));

aiRouter.post("/exercises", requireCityUser, requireRole("city_commander", "admin"), cityRateLimit, asyncRoute(async (req, res) => {
  validate(noExerciseInput, req.body);
  res.status(201).json(await createDynamicExercise(req.city!));
}));

aiRouter.get("/exercises/:id", requireCityUser, cityRateLimit, asyncRoute(async (req, res) => {
  const { id } = validate(exercisePath, req.params);
  res.set("Cache-Control", "private, no-store").json(await loadExerciseView(req.city!, id));
}));

aiRouter.post("/exercises/:id/operations", requireCityUser, cityRateLimit, asyncRoute(async (req, res) => {
  const { id } = validate(exercisePath, req.params);
  const operation = validate(exerciseOperationSchema, req.body);
  const identity = req.city!;
  if (operation.kind === "resource" && identity.role !== "city_commander" && identity.role !== "admin") throw forbidden();
  res.json(await applyExerciseOperation(identity, id, operation));
}));

aiRouter.post("/exercises/:id/briefing", requireCityUser, cityRateLimit, asyncRoute(async (req, res) => {
  const { id } = validate(exercisePath, req.params);
  validate(noExerciseInput, req.body);
  try {
    res.status(201).json(await generateDynamicBriefing(req.city!, id));
  } catch (error) {
    if (error instanceof AiResponseValidationError) console.warn("[ai] response_rejected", { stage: error.stage, rule: error.rule });
    throw error;
  }
}));

aiRouter.post("/exercises/:id/decision", requireCityUser, requireRole("city_commander", "admin"), cityRateLimit, asyncRoute(async (req, res) => {
  const { id } = validate(exercisePath, req.params);
  const { briefingId, candidateId } = validate(review, req.body);
  res.json(await approveDynamicBriefing(req.city!, id, briefingId, candidateId));
}));
