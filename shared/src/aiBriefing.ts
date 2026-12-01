import type { CityResourceAllocation } from "./allocation.ts";
import type { CityRiskAssessment, IncidentCriteriaResponse } from "./assessment.ts";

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
  humanReviewRequired: true;
  executionAllowed: false;
  exerciseId?: string;
  revision?: number;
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
  reports: Array<{ id: string; incidentId: string | null; titleHe: string }>;
  contradictions: Array<{ id: string; incidentId: string; descriptionHe: string }>;
  candidates: ExerciseCandidateSummary[];
  missingInformation: string[];
}
