import type { Domain, IncidentStatus, ReportEventType, ReportSeverity, ServiceStatus } from "./types.ts";
import type { RiskLevel } from "./labels.ts";

export type TemporalProfile = ReportEventType | Domain | "DEFAULT";
export type TemporalIssue = "missing_start" | "invalid_start" | "future_start" | "missing_resolution" | "invalid_resolution" | "future_resolution";

export interface TemporalCriterion {
  status: IncidentStatus;
  startedAt: string | null;
  startReportId: string | null;
  firstReceivedAt: string | null;
  resolvedAt: string | null;
  /** Duration since the reported start, stopping at municipal resolution. */
  elapsedMinutes: number | null;
  score: number | null;
  issue: TemporalIssue | null;
  profile: TemporalProfile;
  horizonMinutes: number;
  statusMultiplier: number;
}

export interface ReportedServiceImpact {
  serviceKey: string;
  reportIds: string[];
}

export interface VerifiedServiceImpact extends ReportedServiceImpact {
  status: Extract<ServiceStatus, "DOWN" | "DEGRADED">;
  observedAt: string;
  evidenceId: string;
}

export interface DocumentedBackup {
  serviceKey: string;
  type: string | null;
  documentedMinutes: number | null;
  availability: "unknown";
}

export interface PossibleServiceImpact {
  serviceKey: string;
  distance: number;
  /** One shortest path in the direction in which an impact can spread. */
  path: string[];
  criticality: 1 | 2 | 3 | 4 | 5;
  backupsOnPath: DocumentedBackup[];
}

export interface CascadeServiceDetails {
  nameHe: string;
  criticality: number | null;
  backupType: string | null;
  backupMinutes: number | null;
}

/** Review priority in the default cascade policy, on the 0–100 scale. */
export function cascadeReviewPriority(criticality: number | null | undefined, distance: number): number | null {
  if (criticality == null || !Number.isInteger(criticality) || criticality < 1 || criticality > 5
    || !Number.isInteger(distance) || distance < 1) return null;
  return 100 * criticality / 5 / distance;
}

export function groupPossibleImpacts(impacts: readonly PossibleServiceImpact[]) {
  return [
    { depth: 1, items: impacts.filter((item) => item.distance === 1) },
    { depth: 2, items: impacts.filter((item) => item.distance === 2) },
    { depth: 3, items: impacts.filter((item) => item.distance >= 3) },
  ].map(({ depth, items }) => ({ depth, items: items.sort((a, b) =>
    (cascadeReviewPriority(b.criticality, b.distance) ?? -1) - (cascadeReviewPriority(a.criticality, a.distance) ?? -1)
    || a.distance - b.distance || a.serviceKey.localeCompare(b.serviceKey)),
  }));
}

export interface CascadeCriterion {
  coverage: "missing" | "partial" | "complete";
  missingCatalogueKeys: string[];
  missingDependencies: Array<{ serviceKey: string; dependencyKey: string }>;
  unknownSourceKeys: string[];
  /** Previously reported sources that an incident-specific check found operational. */
  recoveredSourceKeys: string[];
  reported: ReportedServiceImpact[];
  verified: VerifiedServiceImpact[];
  possible: PossibleServiceImpact[];
  /** Null when topology is incomplete or no known impact source can be analysed. */
  possibleServiceCount: number | null;
  farthestHop: number | null;
}

export interface IncidentCriteriaResponse {
  incidentId: string;
  asOf: string;
  temporal: TemporalCriterion;
  cascade: CascadeCriterion;
}

export const RISK_CRITERIA = ["criticality", "extent", "urgency", "time", "cascade"] as const;
export type RiskCriterion = (typeof RISK_CRITERIA)[number];
export type RiskWeights = Record<RiskCriterion, number>;

export interface RiskCriterionResult {
  key: RiskCriterion;
  value: number | null;
  /** Percentage points of the full model, e.g. 30. */
  weightPercent: number;
  /** Points contributed under the original weights (included in the lower bound). */
  weightedPoints: number | null;
  /** Points contributed to the displayed estimate after normalising known weights. */
  estimatePoints: number | null;
  explanationHe: string;
}

export interface IncidentRiskResult {
  incidentId: string;
  titleHe: string;
  status: IncidentStatus;
  reportedSeverity: ReportSeverity | null;
  impacts: { reported: string[]; verified: string[]; possible: string[] };
  criteria: RiskCriterionResult[];
  assessment: "complete" | "partial" | "insufficient";
  /** The unrounded prioritisation score, null below the evidence threshold. */
  score: number | null;
  /** A provisional estimate when any criterion is known, even below the threshold. */
  estimate: number | null;
  coveragePercent: number;
  range: { min: number; max: number };
  band: RiskLevel | null;
  /** Active prioritisation only. */
  rank: number | null;
}

export function directRiskServiceKeys(risk: IncidentRiskResult | undefined): string[] {
  return risk ? [...risk.impacts.verified, ...risk.impacts.reported] : [];
}

export interface CityRiskAssessment {
  asOf: string;
  active: IncidentRiskResult[];
  closed: IncidentRiskResult[];
  sensitivity: {
    weights: RiskWeights;
    changes: Array<{ incidentId: string; baselineRank: number | null; alternativeRank: number | null; baselineScore: number | null; alternativeScore: number | null }>;
  };
}

/** Risk, temporal and cascade results from the same city snapshot and evaluation time. */
export interface CityRiskEvaluation extends CityRiskAssessment {
  incidentCriteria: IncidentCriteriaResponse[];
}
