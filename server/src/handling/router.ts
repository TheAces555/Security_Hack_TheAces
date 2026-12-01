/**
 * OWNER: Team B. Mounted at /api. Routes listed in shared/contracts.md, e.g.:
 *   router.post("/tasks", requireCityUser, cityRateLimit, asyncRoute(async (req, res) => { ... }))
 * Always use req.city!.cityId; never read a city id from the body.
 */
import { Router } from "express";

export const handlingRouter = Router();
