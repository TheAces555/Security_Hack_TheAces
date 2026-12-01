/**
 * OWNER: Team C. Mounted at /api. Routes: POST /briefing, POST /decision.
 * The AI key lives in env() (server only; see gemini.ts). Report text is untrusted data.
 */
import { Router } from "express";
import { z } from "zod";
import type { Briefing, Contradiction, Decision, Incident } from "@ccc/shared";
import { requireCityUser, requireRole } from "../core/auth.ts";
import { db, must } from "../core/db.ts";
import { asyncRoute, HttpError, validate } from "../core/errors.ts";
import { addTimeline } from "../core/timeline.ts";
import { createTask } from "../handling/tasks.ts";
import { draftBriefing } from "./gemini.ts";

export const aiRouter = Router();

aiRouter.post(
  "/briefing",
  requireCityUser,
  asyncRoute(async (req, res) => {
    const cityId = req.city!.cityId;
    const incidents = must(
      await db().from("incidents").select("*").eq("city_id", cityId).neq("status", "RESOLVED"),
      "briefing: load incidents",
    ) as Incident[];
    const contradictions = must(
      await db().from("contradictions").select("*").eq("city_id", cityId).eq("resolved", false),
      "briefing: load contradictions",
    ) as Contradiction[];

    const { payload, generatedBy } = await draftBriefing({ incidents, contradictions });
    const briefing = must(
      await db().from("briefings").insert({ city_id: cityId, payload, generated_by: generatedBy }).select().single(),
      "briefing: insert",
    ) as Briefing;

    await addTimeline(cityId, { kind: "NOTE", textHe: "נוצר תדריך מצב חדש" });
    res.status(201).json(briefing);
  }),
);

const DecisionInput = z.object({
  briefingId: z.uuid(),
  optionId: z.string().min(1).max(100),
  note: z.string().trim().max(500).optional(),
});

aiRouter.post(
  "/decision",
  requireCityUser,
  requireRole("city_commander"),
  asyncRoute(async (req, res) => {
    const cityId = req.city!.cityId;
    const input = validate(DecisionInput, req.body);

    const briefing = must(
      await db().from("briefings").select("*").eq("city_id", cityId).eq("id", input.briefingId).maybeSingle(),
      "decision: load briefing",
    ) as Briefing | null;
    if (!briefing) throw new HttpError(404, "BRIEFING_NOT_FOUND", "Briefing not found in this city");

    const option = briefing.payload.options?.find((o) => o.id === input.optionId);
    if (!option) throw new HttpError(400, "OPTION_NOT_FOUND", "No such option on this briefing");

    const decision = must(
      await db()
        .from("decisions")
        .insert({ city_id: cityId, briefing_id: briefing.id, option_id: option.id, decided_by: req.city!.userId, note: input.note ?? null })
        .select()
        .single(),
      "decision: insert",
    ) as Decision;

    // See gemini.ts: deterministicBriefing() ids its options "opt-<incidentId>" so an approved
    // option can become a task on that incident. An AI-authored option without that prefix is
    // recorded as a decision only; it needs a human to turn it into a task.
    const incidentId = option.id.startsWith("opt-") ? option.id.slice(4) : null;
    if (incidentId) {
      await createTask(cityId, { incidentId, titleHe: option.title_he, priority: "HIGH", origin: "DECISION" }).catch(() => null);
    }
    await addTimeline(cityId, { kind: "DECISION", textHe: `החלטה אושרה: ${option.title_he}`, refId: decision.id });
    res.status(201).json(decision);
  }),
);
