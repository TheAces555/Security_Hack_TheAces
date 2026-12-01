/**
 * Seam for the AI engine (Team C / the Colab notebook). `draftBriefing` is called by
 * POST /briefing. Today it always returns the deterministic fallback below, so the rest of
 * the app (routes, client, decisions) never depends on a live AI call. Once the Colab
 * notebook's logic (extract_report / retrieve_protocols / summarize_situation /
 * generate_recommendations / explain_decision) is ported here, call it when `aiConfigured()`
 * is true and keep the fallback for when it isn't.
 */
import type { BriefingPayload, Contradiction, Incident } from "@ccc/shared";
import { env } from "../core/env.ts";

export interface AssessmentContext {
  incidents: Incident[];
  contradictions: Contradiction[];
}

export function aiConfigured(): boolean {
  return env().GEMINI_API_KEY.length > 0;
}

export async function draftBriefing(ctx: AssessmentContext): Promise<{ payload: BriefingPayload; generatedBy: "AI" | "FALLBACK" }> {
  // TODO(AI team): once aiConfigured(), call Gemini here with ctx and return { payload, generatedBy: "AI" }.
  return { payload: deterministicBriefing(ctx), generatedBy: "FALLBACK" };
}

/**
 * Builds a briefing straight from the current incidents/contradictions, with the same shape
 * the real AI engine must produce. `options[].id` is `opt-<incidentId>` so POST /decision can
 * turn an approved option into a task on that incident without a extra field on the contract.
 */
export function deterministicBriefing({ incidents, contradictions }: AssessmentContext): BriefingPayload {
  const byRisk = [...incidents].sort((a, b) => b.risk_score - a.risk_score);
  const top = byRisk[0];

  const summary_he = top
    ? `${byRisk.length} אירועים פתוחים. האירוע המוביל: "${top.title_he}" (ציון סיכון ${top.risk_score}/100, מגמה: ${top.trend}).`
    : "אין כרגע אירועים פתוחים.";

  const facts = byRisk.slice(0, 3).map((i) => ({ text_he: `${i.title_he} — ציון סיכון ${i.risk_score}/100`, refs: [i.id] }));
  const assumptions = contradictions.slice(0, 3).map((c) => ({ text_he: c.description_he, refs: [c.id] }));
  const predictions = byRisk
    .flatMap((i) => i.predicted_impacts.map((p) => ({ text_he: p.text_he, in_minutes: p.in_minutes, refs: [i.id] })))
    .slice(0, 3);

  const options = byRisk.slice(0, 2).map((i) => ({
    id: `opt-${i.id}`,
    title_he: `טיפול ב: ${i.title_he}`,
    description_he: `להקצות משאבים לאירוע ברמת הסיכון הגבוהה (${i.risk_score}/100).`,
    pros_he: ["מפחית את ציון הסיכון הגבוה ביותר הפתוח כרגע"],
    cons_he: i.predicted_impacts.length ? ["יש מידע חסר שטרם אומת לגבי אירוע זה"] : undefined,
  }));

  return { summary_he, facts, assumptions, predictions, options };
}
