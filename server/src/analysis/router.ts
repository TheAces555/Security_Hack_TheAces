/**
 * OWNER: Team C. Mounted at /api. Routes: /assessment/summary, /assessment/analytics.
 * Use requireCityUser; POST /decision additionally requireRole("city_commander").
 */
import { Router } from "express";

export const analysisRouter = Router();
