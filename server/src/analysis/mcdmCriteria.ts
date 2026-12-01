import {
  REPORT_IMPACT_UNIT_HE, isValidImpactValue, type CascadeCriterion, type Report, type ReportSeverity,
  type RiskCriterion, type TemporalCriterion,
} from "@ccc/shared";
import type { CascadeNode, CascadeReport } from "./cascade.ts";
import type { TemporalReport } from "./temporalRisk.ts";
import type { RiskPolicy } from "./riskPolicy.ts";

export type RiskReport = TemporalReport & CascadeReport & Pick<Report, "reported_severity" | "impact_value" | "impact_unit" | "impact_basis">;
export type CriterionInput = { value: number | null; explanationHe: string };
export type RiskCriterionInputs = Record<RiskCriterion, CriterionInput>;

function observedScope(basis: string | null) {
  const scope = basis?.trim().toLowerCase();
  return !!scope && !["לא ידוע", "לא ידועה", "unknown", "n/a"].includes(scope);
}

function extentFromReport(report: RiskReport, policy: RiskPolicy["normalisation"]): CriterionInput | null {
  const { impact_value: affected, impact_unit: unit } = report;
  if (affected == null || unit == null || !isValidImpactValue(affected, unit)) return null;
  if (unit === "PERCENT") return {
    value: Math.min(100, 100 * affected / policy.percentMaximum), explanationHe: `ההיקף היחסי הגבוה ביותר בדיווחים הוא ${affected}%`,
  };
  const total = report.claims[policy.impactBasisTotalClaim];
  if (!observedScope(report.impact_basis) || typeof total !== "number" || total <= 0 || affected > total || !isValidImpactValue(total, unit)) return null;
  return { value: 100 * affected / total, explanationHe: `ההיקף היחסי הגבוה ביותר בדיווחים הוא ${affected} מתוך ${total} ${REPORT_IMPACT_UNIT_HE[unit]}` };
}

export function buildRiskCriteria(
  reports: readonly RiskReport[], catalogue: ReadonlyMap<string, CascadeNode>, temporal: TemporalCriterion,
  cascade: CascadeCriterion, policy: RiskPolicy["normalisation"],
) {
  let reportedSeverity: ReportSeverity | null = null;
  let extent: CriterionInput = { value: null, explanationHe: "חסר אחוז מדווח או מכנה מתועד באותה יחידה" };
  for (const report of reports) {
    if (report.reported_severity != null && (reportedSeverity === null || report.reported_severity > reportedSeverity)) {
      reportedSeverity = report.reported_severity;
    }
    const candidate = extentFromReport(report, policy);
    if (candidate?.value != null && (extent.value === null || candidate.value > extent.value ||
      (candidate.value === extent.value && candidate.explanationHe < extent.explanationHe))) extent = candidate;
  }

  const verified = new Set(cascade.verified.map((service) => service.serviceKey));
  const recovered = new Set(cascade.recoveredSourceKeys);
  const reported = new Set(cascade.reported.map((service) => service.serviceKey).filter((key) => !verified.has(key) && !recovered.has(key)));
  const direct = new Set([...verified, ...reported]);
  const directCriticality = [...direct].map((key) => catalogue.get(key)?.criticality);
  const maxDirect = directCriticality.reduce<number>((highest, value) => Math.max(highest, value ?? 0), 0);
  const criticality = directCriticality.length && directCriticality.every((value) => value !== undefined)
    ? { value: 100 * maxDirect / policy.maxCriticality, explanationHe: `רמת החיוניות המרבית של שירות עם פגיעה ישירה היא ${maxDirect} מתוך ${policy.maxCriticality}` }
    : { value: null, explanationHe: "חסרה חיוניות בקטלוג או שחסר דיווח על פגיעה ישירה" };

  const possible = new Map<string, number>();
  for (const affected of cascade.possible) {
    if (direct.has(affected.serviceKey) || recovered.has(affected.serviceKey)) continue;
    possible.set(affected.serviceKey, Math.min(affected.distance, possible.get(affected.serviceKey) ?? Infinity));
  }
  let cascadeCriterion: CriterionInput = { value: null, explanationHe: "הגרף חלקי או שחסר מקור פגיעה לניתוח שרשרת" };
  if (cascade.coverage === "complete" && cascade.possibleServiceCount !== null) {
    let strongest = 0;
    for (const [key, distance] of possible) {
      const node = catalogue.get(key);
      if (!node || !Number.isInteger(distance) || distance < 1) {
        strongest = NaN;
        break;
      }
      strongest = Math.max(strongest, 100 * node.criticality / policy.maxCriticality / distance ** policy.distanceDecay);
    }
    if (Number.isFinite(strongest)) cascadeCriterion = {
      value: strongest,
      explanationHe: possible.size ? "התרומה הגבוהה ביותר של שירות עם השפעה אפשרית לפי חיוניות ומרחק" : "לא נמצאו השפעות נוספות בגרף הזמין",
    };
  }

  const criteria: RiskCriterionInputs = {
    criticality,
    extent,
    urgency: reportedSeverity === null
      ? { value: null, explanationHe: "לא התקבלה חומרה מדווחת לחישוב דחיפות" }
      : { value: 100 * (reportedSeverity - policy.minSeverity) / (policy.maxSeverity - policy.minSeverity),
        explanationHe: `חומרה מדווחת מרבית ${reportedSeverity} מתוך ${policy.maxSeverity} משמשת אומדן לדחיפות` },
    time: { value: temporal.score, explanationHe: temporal.score === null ? "חסר מידע לחישוב תרומת הזמן" : "תרומת הזמן לפי משך, סוג האירוע וסטטוס הטיפול" },
    cascade: cascadeCriterion,
  };
  return { criteria, reportedSeverity, impacts: { reported: [...reported].sort(), verified: [...verified].sort(), possible: [...possible.keys()].sort() } };
}
