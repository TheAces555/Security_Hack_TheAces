/** Report correlation with optimistic retries. All operational writes commit together. */
import type { ReportSeverity } from "@ccc/shared";
import { now } from "../core/clock.ts";
import { HttpError, notFound } from "../core/errors.ts";
import { onIncidentCreated, onIncidentDomainsChanged } from "../handling/hooks.ts";
import { detectConflicts } from "./conflicts.ts";
import { matchReport } from "./fusion.ts";
import { fusionPolicy } from "./fusionPolicy.ts";
import { fusionStore, type FusionStore } from "./fusionStore.ts";

/** Middle of each level's band (see riskLevel), so every choice is shown as the level that was chosen. */
const SEVERITY_SCORE: Record<ReportSeverity, number> = { 1: 10, 2: 30, 3: 50, 4: 70, 5: 90 };
export const scoreFromReportedSeverity = (severity: ReportSeverity | null): number | null => severity === null ? null : SEVERITY_SCORE[severity];

const MAX_ATTEMPTS = 16;

export async function runReportFusion(store: FusionStore, cityId: string, reportId: string, policy = fusionPolicy) {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { revision, report, incidents, peers } = await store.snapshot(cityId, reportId, policy);
    if (!report || report.city_id !== cityId) throw notFound("No such report in this city");
    if (report.incident_id || report.is_duplicate) return;

    const decision = matchReport(report, incidents, peers, policy);
    const conflicts = decision.incidentId ? detectConflicts(report, peers, decision.incidentId, policy) : [];
    const result = await store.commit({ cityId, reportId, revision, decision, conflicts,
      newRisk: scoreFromReportedSeverity(report.reported_severity), at: now(cityId) });
    if (result.outcome === "linked") return result;
    if (result.outcome === "already_linked") return;
    if (result.outcome === "missing") throw notFound("No such report in this city");
  }
  throw new HttpError(503, "REPORT_FUSION_BUSY", "Report saved. Retry processing with the same report identifier.");
}

export async function processReport(cityId: string, reportId: string): Promise<void> {
  const result = await runReportFusion(fusionStore, cityId, reportId);
  if (result?.created) await onIncidentCreated(cityId, result.incident);
  else if (result?.newDomains.length) await onIncidentDomainsChanged(cityId, result.incident, result.newDomains);
}
