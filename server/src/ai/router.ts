/**
 * OWNER: Team C. Mounted at /api. Routes: POST /briefing, POST /decision.
 * The Anthropic key lives in env().ANTHROPIC_API_KEY (server only). Report text is untrusted data.
 */
import { Router } from "express";

export const aiRouter = Router();
