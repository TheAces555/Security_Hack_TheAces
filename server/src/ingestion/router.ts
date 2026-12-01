/**
 * OWNER: Team A. Mounted at /api. Routes: /v1/reports, /v1/cities/:cityCode/verify,
 * /reports/manual, /reports/:id/seen, /services/options, /sim/*.
 * Agency routes: requireAgency + agencyRateLimit, and audit every submission.
 */
import { Router } from "express";

export const ingestionRouter = Router();
