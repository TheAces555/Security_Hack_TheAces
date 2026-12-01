/**
 * Seam for the AI engine. `draftBriefing` is called by POST /briefing. When GEMINI_API_KEY is
 * set, it shells out to the Python package under ./python (server/src/ai/python/crisismind_ai,
 * from the team's Colab work) for a real decision-support call; on any failure, or when no key
 * is set, it falls back to the deterministic briefing below, so the rest of the app (routes,
 * client, decisions) never depends on a live AI call succeeding.
 *
 * The mapping from our Incident/Contradiction rows to the Python package's DecisionInput
 * (fusion/ranking/dependencies/candidates) is a best-effort adapter: this project doesn't yet
 * have real correlation, dependency-graph or resource-allocation engines, so those fields are
 * derived directly from risk_score, trend and predicted_impacts rather than from dedicated
 * engines. Replace this mapping once those engines exist.
 */
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { BriefingPayload, Contradiction, Domain, Incident } from "@ccc/shared";
import { env } from "../core/env.ts";

export interface AssessmentContext {
  incidents: Incident[];
  contradictions: Contradiction[];
}

export function aiConfigured(): boolean {
  return env().GEMINI_API_KEY.length > 0;
}

export async function draftBriefing(ctx: AssessmentContext): Promise<{ payload: BriefingPayload; generatedBy: "AI" | "FALLBACK" }> {
  if (aiConfigured()) {
    try {
      return { payload: await aiBriefing(ctx), generatedBy: "AI" };
    } catch (e) {
      console.error("[ai] CrisisMind decision call failed, using the deterministic fallback:", e instanceof Error ? e.message : e);
    }
  }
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

// ---------------------------------------------------------------------------
// Live AI path: adapt our data to the Python package's DecisionInput contract,
// run it, and adapt the result back into a BriefingPayload.
// ---------------------------------------------------------------------------

const DOMAIN_TO_EVENT_TYPE: Record<Domain, string> = {
  CYBER: "cyber_incident",
  INFRASTRUCTURE: "power_outage",
  SECURITY: "security_incident",
  EMERGENCY: "unknown_incident",
  COMMUNICATIONS: "communication_failure",
};

const STATUS_TO_EVENT_STATUS: Record<Incident["status"], string> = {
  OPEN: "active",
  IN_TREATMENT: "active",
  CONTAINED: "operational",
  RESOLVED: "resolved",
};

async function aiBriefing(ctx: AssessmentContext): Promise<BriefingPayload> {
  const top = [...ctx.incidents].sort((a, b) => b.risk_score - a.risk_score).slice(0, 5);
  if (!top.length) return deterministicBriefing(ctx);

  const eventIds = top.map((_, idx) => `E${idx + 1}`);
  const maxRisk = Math.max(...top.map((i) => i.risk_score), 1);

  const events = top.map((i) => ({
    type: DOMAIN_TO_EVENT_TYPE[i.domains[0] ?? "EMERGENCY"] ?? "unknown_incident",
    source: "monitoring_system",
    status: STATUS_TO_EVENT_STATUS[i.status],
    verification_status: i.trend === "ESCALATING" ? "suspected" : "reported",
    affected_infrastructure: i.affected_service_keys[0] ?? null,
    description: i.title_he,
    evidence: i.title_he,
  }));

  const ranking = top.map((i, idx) => ({ event_id: eventIds[idx], rank: idx + 1, score: Math.round((i.risk_score / maxRisk) * 100) / 100 }));

  const fusion = top.map((i, idx) => ({
    finding_id: `F${idx + 1}`,
    event_ids: [eventIds[idx]],
    summary: i.title_he,
    certainty: ctx.contradictions.some((c) => c.incident_id === i.id) ? "conflicting" : i.trend === "ESCALATING" ? "suspected" : "verified",
  }));

  const dependencies = top
    .flatMap((i, idx) =>
      i.predicted_impacts
        .filter((p): p is typeof p & { service_key: string } => p.service_key !== null)
        .map((p, dIdx) => ({
          dependency_id: `D${idx + 1}-${dIdx + 1}`,
          from_event_id: eventIds[idx],
          affected_infrastructure: p.service_key,
          status: "possible" as const,
        })),
    )
    .slice(0, 10);

  const candidates = top.map((i, idx) => ({
    candidate_id: `P${idx + 1}`,
    event_ids: [eventIds[idx]],
    kind: "coordinate" as const,
    action: `להקצות משאבים לאירוע: ${i.title_he}`,
  }));

  const input = {
    scenario_id: `live-${Date.now()}`,
    synthetic: true,
    extracted_report: { events },
    event_ids: eventIds,
    fusion,
    ranking,
    dependencies,
    allocations: [],
    candidates,
    missing_information: ctx.contradictions.map((c) => c.description_he),
  };

  const result = await runPython(input);
  return mapDecisionToBriefing(result, top);
}

interface PythonRecommendation {
  candidate_id: string;
  rationale: string;
  evidence?: { chunk_id: string; quote: string }[];
}
interface PythonDecisionResult {
  status: "supported" | "partial" | "insufficient_evidence" | "error";
  recommendations?: PythonRecommendation[];
  missing_information?: string[];
}

const STATUS_SUMMARY_HE: Record<PythonDecisionResult["status"], string> = {
  supported: "ה-AI מצא תמיכה מלאה בנהלים הרלוונטיים להמלצות הבאות.",
  partial: "ה-AI מצא תמיכה חלקית בלבד בנהלים — חסר מידע מאומת.",
  insufficient_evidence: "אין מספיק ראיות בנהלים לתמוך בהמלצה חד משמעית כרגע.",
  error: "קריאת ה-AI נכשלה; מוצגת הערכה מינימלית בלבד.",
};

function mapDecisionToBriefing(result: PythonDecisionResult, top: Incident[]): BriefingPayload {
  const options = (result.recommendations ?? []).map((r) => {
    const idx = Number(r.candidate_id.replace(/[^0-9]/g, "")) - 1;
    const incident = top[idx];
    return {
      id: incident ? `opt-${incident.id}` : `opt-${r.candidate_id}`,
      title_he: incident ? `טיפול ב: ${incident.title_he}` : r.candidate_id,
      description_he: r.rationale,
      pros_he: (r.evidence ?? []).map((e) => e.quote),
    };
  });

  return {
    summary_he: STATUS_SUMMARY_HE[result.status],
    facts: top.slice(0, 3).map((i) => ({ text_he: `${i.title_he} — ציון סיכון ${i.risk_score}/100`, refs: [i.id] })),
    assumptions: (result.missing_information ?? []).map((m) => ({ text_he: m, refs: [] })),
    options,
  };
}

const PYTHON_DIR = join(dirname(fileURLToPath(import.meta.url)), "python");

function runPython(input: unknown): Promise<PythonDecisionResult> {
  return new Promise((resolve, reject) => {
    const venvPython = join(PYTHON_DIR, ".venv", "bin", "python3");
    const bin = existsSync(venvPython) ? venvPython : "python3";
    const child = spawn(bin, ["run_decide.py"], {
      cwd: PYTHON_DIR,
      env: { ...process.env, GEMINI_API_KEY: env().GEMINI_API_KEY },
    });

    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => child.kill("SIGKILL"), 30_000);

    child.stdout.on("data", (d: Buffer) => (stdout += d));
    child.stderr.on("data", (d: Buffer) => (stderr += d));
    child.on("error", (e) => {
      clearTimeout(timeout);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timeout);
      if (code !== 0) {
        reject(new Error(stderr.trim() || `python exited with code ${code}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout) as PythonDecisionResult);
      } catch {
        reject(new Error("python returned invalid JSON"));
      }
    });

    child.stdin.write(JSON.stringify(input));
    child.stdin.end();
  });
}
