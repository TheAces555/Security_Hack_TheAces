import { RISK_CRITERIA, type CityRiskEvaluation, type Incident, type IncidentCriteriaResponse, type IncidentRiskResult, type RiskWeights } from "@ccc/shared";
import { assessCascade, type CascadeInput } from "./cascade.ts";
import { buildRiskCriteria, type RiskCriterionInputs, type RiskReport } from "./mcdmCriteria.ts";
import { riskPolicy, sensitivityWeights, validateRiskPolicy, validateRiskWeights, type RiskPolicy } from "./riskPolicy.ts";
import { assessTemporalRisk, type TemporalIncident } from "./temporalRisk.ts";

export type RiskIncident = TemporalIncident & CascadeInput["incident"] & Pick<Incident, "title_he">;

export interface CityMcdmInput extends Omit<CascadeInput, "incident" | "reports"> {
  cityId: string;
  incidents: readonly RiskIncident[];
  reports: readonly RiskReport[];
}

type PreparedIncident = { incidentId: string; titleHe: string; status: Incident["status"] } & ReturnType<typeof buildRiskCriteria>;

function scoreRisk(criteria: RiskCriterionInputs, policy: RiskPolicy): Pick<IncidentRiskResult,
  "criteria" | "assessment" | "score" | "estimate" | "coveragePercent" | "range" | "band"> {
  const terms = RISK_CRITERIA.map((key) => {
    const input = criteria[key];
    const value = input.value === null || !Number.isFinite(input.value) ? null : Math.max(0, Math.min(input.value, 100));
    return { key, value, explanationHe: input.explanationHe, weightPercent: policy.weights[key] };
  });
  const known = terms.filter((term) => term.value !== null);
  const complete = known.length === terms.length;
  const coveragePercent = complete ? 100 : known.reduce((sum, term) => sum + term.weightPercent, 0);
  const numerator = known.reduce((sum, term) => sum + term.weightPercent * term.value!, 0);
  const min = Math.min(100, numerator / 100);
  const max = Math.min(100, min + (100 - coveragePercent));
  const estimate = coveragePercent === 0 ? null : Math.min(100, numerator / coveragePercent);
  const enough = coveragePercent >= policy.minimumCoveragePercent && known.length >= policy.minimumKnownCriteria;
  const score = enough ? estimate : null;
  const band = score === null ? null : score >= policy.bands.critical ? "critical" : score >= policy.bands.high ? "high"
    : score >= policy.bands.medium ? "medium" : "low";
  return {
    criteria: terms.map((term) => ({ ...term, weightedPoints: term.value === null ? null : term.value * term.weightPercent / 100,
      estimatePoints: term.value === null ? null : term.value * term.weightPercent / coveragePercent })),
    score, estimate, range: { min, max }, coveragePercent, band,
    assessment: !enough ? "insufficient" : complete ? "complete" : "partial",
  };
}

type RiskOrder = Pick<IncidentRiskResult, "incidentId" | "score" | "coveragePercent">;

export function compareRisk(a: RiskOrder, b: RiskOrder) {
  const scoreOrder = (b.score ?? -1) - (a.score ?? -1);
  if (scoreOrder) return scoreOrder;
  if (a.coveragePercent !== b.coveragePercent) return b.coveragePercent - a.coveragePercent;
  return a.incidentId < b.incidentId ? -1 : a.incidentId > b.incidentId ? 1 : 0;
}

function rankRisk(input: readonly PreparedIncident[], policy: RiskPolicy) {
  const results = input.map(({ criteria, ...incident }): IncidentRiskResult => ({ ...incident, ...scoreRisk(criteria, policy), rank: null }));
  const active = results.filter((result) => result.status !== "RESOLVED").sort(compareRisk);
  const closed = results.filter((result) => result.status === "RESOLVED").sort(compareRisk);
  active.forEach((result, i) => { if (result.score !== null) result.rank = i + 1; });
  return { active, closed };
}

function byIncident<T extends { city_id: string; incident_id: string | null }>(records: readonly T[], cityId: string) {
  const grouped = new Map<string, T[]>();
  for (const row of records) {
    if (row.city_id !== cityId || row.incident_id === null) continue;
    if (!grouped.has(row.incident_id)) grouped.set(row.incident_id, []);
    grouped.get(row.incident_id)!.push(row);
  }
  return grouped;
}

/** Calculates both rankings from the same normalised evidence and the same evaluation time. */
export function assessCityRisk(input: CityMcdmInput, policy = riskPolicy, alternativeWeights: RiskWeights = sensitivityWeights): CityRiskEvaluation {
  validateRiskPolicy(policy);
  validateRiskWeights(alternativeWeights);
  const { asOf, cityId } = input;
  const evaluatedAt = asOf.toISOString();
  const nodes = input.nodes.filter((node) => node.city_id === cityId);
  const catalogue = new Map(nodes.map((node) => [node.key, node]));
  const reports = byIncident(input.reports.filter((report) => !report.is_duplicate), cityId);
  const observations = byIncident(input.observations, cityId);
  const incidentCriteria: IncidentCriteriaResponse[] = [];
  const prepared = input.incidents.filter((incident) => incident.city_id === cityId).map((incident): PreparedIncident => {
    const incidentReports = reports.get(incident.id) ?? [];
    const temporal = assessTemporalRisk(incident, incidentReports, asOf);
    const cascade = assessCascade({ incident, reports: incidentReports, nodes, catalogueKeys: input.catalogueKeys,
      observations: observations.get(incident.id) ?? [], asOf });
    incidentCriteria.push({ incidentId: incident.id, asOf: evaluatedAt, temporal, cascade });
    return { incidentId: incident.id, titleHe: incident.title_he, status: incident.status,
      ...buildRiskCriteria(incidentReports, catalogue, temporal, cascade, policy.normalisation) };
  });
  const baseline = rankRisk(prepared, policy);
  const alternative = rankRisk(prepared.filter((incident) => incident.status !== "RESOLVED"), { ...policy, weights: alternativeWeights });
  const alternativeById = new Map(alternative.active.map((incident) => [incident.incidentId, incident]));
  return {
    asOf: evaluatedAt, ...baseline, incidentCriteria,
    sensitivity: { weights: alternativeWeights, changes: baseline.active.map(({ incidentId, rank, score }) => {
      const other = alternativeById.get(incidentId)!;
      return { incidentId, baselineRank: rank, alternativeRank: other.rank, baselineScore: score, alternativeScore: other.score };
    }) },
  };
}
