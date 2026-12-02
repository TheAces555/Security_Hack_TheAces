import type { CityResourceAllocation } from "./allocation.ts";
import type { CascadeServiceDetails, CityRiskAssessment, IncidentCriteriaResponse, IncidentRiskResult } from "./assessment.ts";
import type { SourceEvidence } from "./sourceEvidence.ts";

export type BriefingSupport = "supported" | "partial" | "insufficient_evidence";
export type BriefingCandidateKind = "verify" | "coordinate" | "review_allocation" | "technical";

export interface ExerciseRecommendation {
  candidateId: string;
  kind: BriefingCandidateKind;
  eventIds: string[];
  actionHe: string;
  rationaleHe: string;
  citations: Array<{ chunkId: string; title: string; locator: string; url: string | null; quote: string }>;
}

export interface ExerciseCandidateSummary {
  candidateId: string;
  actionHe: string;
}

export interface ExerciseRecommendationCoverage {
  total: number;
  eligible: number;
  recommended: number;
  notSelected: ExerciseCandidateSummary[];
  withoutEvidence: ExerciseCandidateSummary[];
}

export interface ExerciseBriefingData {
  version: 1;
  scenarioId: string;
  inputFingerprint: string;
  mode: "mock" | "gemini";
  status: BriefingSupport;
  generatedAt: string;
  expiresAt: string;
  revalidatedAt?: string;
  humanReviewRequired: true;
  executionAllowed: false;
  exerciseId?: string;
  revision?: number;
  eventId?: string;
  /** Model-local event alias for a report-based demo. The database event UUID stays server-side. */
  modelEventId?: string;
  eventFingerprint?: string;
  updateReasons?: string[];
  eventAdvice?: IncidentAdviceContext;
  providerSkipped?: true;
  coverage?: ExerciseRecommendationCoverage;
  recommendations: ExerciseRecommendation[];
  missingInformation: string[];
  engine: { risk: CityRiskAssessment; allocation: CityResourceAllocation; criteria: IncidentCriteriaResponse[] };
}

export interface ExerciseBriefingView extends ExerciseBriefingData {
  id: string;
  current: boolean;
  approvedCandidateIds: string[];
}

export interface ExerciseBriefingResponse {
  enabled: boolean;
  briefing: ExerciseBriefingView | null;
}

export interface DynamicExerciseSummary {
  id: string;
  revision: number;
  createdAt: string;
}

export interface DynamicExerciseResponse extends ExerciseBriefingResponse {
  exerciseId: string;
  revision: number;
  canAddOperations: boolean;
  options: { reports: Array<{ key: string; label: string }>; resources: Array<{ key: string; label: string }> };
  engine: ExerciseBriefingData["engine"];
  reports: Array<{ id: string; incidentId: string | null; titleHe: string; fusionReasons: string[] }>;
  contradictions: Array<{ id: string; incidentId: string; descriptionHe: string }>;
  candidates: ExerciseCandidateSummary[];
  missingInformation: string[];
  serviceDetails?: Record<string, CascadeServiceDetails>;
}

export interface AssessmentRecommendationsResponse extends DynamicExerciseResponse {
  scope: "synthetic_demo";
  serviceNames: Record<string, string>;
}

export interface IncidentAdviceContext {
  urgency: IncidentRiskResult["band"];
  coveragePercent: number;
  services: string[];
  resources: string[];
  proposals?: Array<{ candidateId: string; task: string; resource: string }>;
  sources: SourceEvidence;
  openConflicts: number;
}

export interface SyntheticIncidentAdvice {
  risk: IncidentRiskResult;
  criteria: IncidentCriteriaResponse;
  context: IncidentAdviceContext;
  history: ExerciseBriefingView[];
  workerStatus: "waiting" | "working" | "failed" | "ready" | "closed" | "expired" | "unconfigured" | "archived";
  updateReasons: string[];
  missingInformation: string[];
  serviceDetails: Record<string, CascadeServiceDetails>;
  canAddOperations: boolean;
}

export interface SyntheticIncidentAdviceSummary {
  incidentId: string;
  advisory: boolean;
  titleHe: string;
  rank: number | null;
  generatedAt: string | null;
  current: boolean;
  count: number;
  pending: number;
  firstAction: string | null;
}
