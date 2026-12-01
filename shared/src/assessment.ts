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

export interface CityRiskAssessment {
  asOf: string;
  active: IncidentRiskResult[];
  closed: IncidentRiskResult[];
  sensitivity: {
    weights: RiskWeights;
    changes: Array<{ incidentId: string; baselineRank: number | null; alternativeRank: number | null; baselineScore: number | null; alternativeScore: number | null }>;
  };
}
