import { RISK_CRITERIA, type RiskWeights } from "@ccc/shared";

export interface RiskPolicy {
  weights: RiskWeights;
  bands: { medium: number; high: number; critical: number };
  minimumCoveragePercent: number;
  minimumKnownCriteria: number;
  normalisation: {
    maxCriticality: number;
    minSeverity: number;
    maxSeverity: number;
    percentMaximum: number;
    impactBasisTotalClaim: string;
    distanceDecay: number;
  };
}

/** Exercise defaults for a weighted sum. Weights are percentages, not calibrated probabilities. */
export const riskPolicy: RiskPolicy = {
  weights: { criticality: 30, extent: 25, urgency: 20, time: 15, cascade: 10 },
  bands: { medium: 40, high: 60, critical: 80 },
  minimumCoveragePercent: 50,
  minimumKnownCriteria: 2,
  normalisation: {
    maxCriticality: 5, minSeverity: 1, maxSeverity: 5, percentMaximum: 100,
    impactBasisTotalClaim: "impact.basis_total", distanceDecay: 1,
  },
};

export const sensitivityWeights: RiskWeights = { criticality: 20, extent: 35, urgency: 20, time: 15, cascade: 10 };

export function validateRiskWeights(weights: RiskWeights) {
  const values = RISK_CRITERIA.map((key) => weights[key]);
  if (values.some((value) => !Number.isFinite(value) || value <= 0) || Math.abs(values.reduce((sum, value) => sum + value, 0) - 100) > 1e-9) {
    throw new RangeError("Risk weights must be positive percentages that sum to 100");
  }
}

export function validateRiskPolicy(policy: RiskPolicy) {
  validateRiskWeights(policy.weights);
  const { minimumCoveragePercent, minimumKnownCriteria, bands, normalisation: scale } = policy;
  if (!(0 < minimumCoveragePercent && minimumCoveragePercent <= 100)
    || !Number.isInteger(minimumKnownCriteria) || minimumKnownCriteria < 1 || minimumKnownCriteria > RISK_CRITERIA.length
    || !(0 <= bands.medium && bands.medium < bands.high && bands.high < bands.critical && bands.critical <= 100)) {
    throw new RangeError("Invalid risk levels or coverage thresholds");
  }
  if (![scale.maxCriticality, scale.percentMaximum, scale.distanceDecay].every((value) => Number.isFinite(value) && value > 0)
    || !Number.isFinite(scale.minSeverity) || !Number.isFinite(scale.maxSeverity) || scale.maxSeverity <= scale.minSeverity
    || !scale.impactBasisTotalClaim.trim()) throw new RangeError("Invalid risk normalisation");
}
