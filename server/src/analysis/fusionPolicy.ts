export interface FusionPolicy {
  weights: { type: number; attack: number; location: number; services: number; time: number };
  matchThreshold: number;
  suspectedThreshold: number;
  minCoverage: number;
  ambiguityMargin: number;
  maxStartMinutes: number;
  strongStartMinutes: number;
  receiptWindowMinutes: number;
  maxPinMeters: number;
  strongLocation: number;
  domainSimilarity: number;
  receiptSimilarity: number;
  observationWindowMinutes: number;
  impactRelativeTolerance: number;
}

/** Starting values for synthetic exercises. The two candidate windows use positive whole minutes. */
export const fusionPolicy: FusionPolicy = {
  weights: { type: .25, attack: .10, location: .30, services: .25, time: .10 },
  matchThreshold: .78,
  suspectedThreshold: .90,
  minCoverage: .65,
  ambiguityMargin: .08,
  maxStartMinutes: 180,
  strongStartMinutes: 30,
  receiptWindowMinutes: 60,
  maxPinMeters: 500,
  strongLocation: .65,
  domainSimilarity: .65,
  receiptSimilarity: .35,
  observationWindowMinutes: 0,
  impactRelativeTolerance: .10,
};
