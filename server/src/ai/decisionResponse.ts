import { z } from "zod";
import knowledge from "../../../CrisisMind_AI_Integration/crisismind_ai/data/crisismind_knowledge_base.json" with { type: "json" };
import type { ExerciseBriefingData } from "@ccc/shared";
import type { DecisionCase } from "./decisionAdapter.ts";
import { typescriptValidationRejection as invalid } from "./responseErrors.ts";

const id = z.string().min(1).max(240);
const rank = z.int().positive();
const text = z.string().trim().min(1).max(4000);
const candidate = z.strictObject({
  candidate_id: id, event_ids: z.array(id).min(1), action: text,
  kind: z.enum(["verify", "coordinate", "review_allocation", "technical"]), allocation_id: id.nullable(),
});
const allocation = z.strictObject({
  allocation_id: id, event_id: id, resource_id: id, units: z.int().positive(), status: z.literal("proposed"),
});
const response = z.strictObject({
  mode: z.enum(["mock", "gemini"]),
  decision: z.strictObject({
    scenario_id: id, synthetic: z.literal(true),
    status: z.enum(["supported", "partial", "insufficient_evidence"]),
    recommendations: z.array(z.strictObject({
      candidate, engine_rank: rank.nullable(), allocation: allocation.nullable(), rationale: text,
      evidence: z.array(z.strictObject({ chunk_id: id, quote: text })).min(1).max(20),
    })).max(100),
    omitted_candidates: z.array(id).max(100),
    ineligible_candidate_ids: z.array(id).max(100),
    missing_information: z.array(text).max(200),
    original_engine_ranking: z.array(z.strictObject({ event_id: id, rank, score: z.number().min(0).max(1) })),
    human_review_required: z.literal(true), approval_status: z.literal("pending"), execution_allowed: z.literal(false),
    retrieved_ids: z.array(id).max(100),
  }),
  source_ids: z.array(id).max(100),
});

const approved = new Map(knowledge.filter((row) => row.review_status === "approved_for_prototype"
  && row.external_api_permission_confirmed === true && row.source_kind === "curated_public_guidance")
  .map((row) => [row.chunk_id, row]));
const whitespace = (value: string) => value.replace(/[\s\u0085\u001c-\u001f]+/gu, " ").trim();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameIds = (a: string[], b: string[]) => same([...a].sort(), [...b].sort());
const sourceUrl = (url: string) => /^https:\/\//i.test(url) ? url : null;

export function storedCitationsAreApproved(recommendations: ExerciseBriefingData["recommendations"]): boolean {
  return Array.isArray(recommendations) && recommendations.every((item) => {
    if (!Array.isArray(item?.citations) || !item.citations.length) return false;
    return item.citations.every((citation) => {
      if (typeof citation?.quote !== "string") return false;
      const chunk = approved.get(citation.chunkId);
      const quote = whitespace(citation.quote);
      const length = [...quote].length;
      return length >= 15 && length <= 220 && !!chunk && whitespace(chunk.text).includes(quote)
        && citation.title === chunk.title && citation.locator === chunk.locator && citation.url === sourceUrl(chunk.source_url);
    });
  });
}

function schemaRule(code: string | undefined) {
  switch (code) {
    case "invalid_type": return "TS_SCHEMA_WRONG_TYPE";
    case "unrecognized_keys": return "TS_SCHEMA_UNEXPECTED_FIELD";
    case "invalid_value": return "TS_SCHEMA_INVALID_VALUE";
    case "too_small": return "TS_SCHEMA_BELOW_MINIMUM";
    case "too_big": return "TS_SCHEMA_ABOVE_MAXIMUM";
    default: return "TS_SCHEMA_INVALID";
  }
}
type ValidatedResponse = Pick<ExerciseBriefingData, "mode" | "status" | "recommendations" | "missingInformation">
  & Required<Pick<ExerciseBriefingData, "coverage">>;

export function validateDecisionResponse(raw: unknown, input: DecisionCase): ValidatedResponse {
  const parsed = response.safeParse(raw);
  if (!parsed.success) throw invalid(schemaRule(parsed.error.issues[0]?.code));
  const { mode, decision: result, source_ids: sourceIds } = parsed.data;
  const expected = input.request.decision;
  if (result.scenario_id !== expected.scenario_id) throw invalid("TS_SCENARIO_MISMATCH");
  if (!same(result.original_engine_ranking, expected.ranking)) throw invalid("TS_ENGINE_RANKING_CHANGED");

  const retrieved = new Set(result.retrieved_ids);
  if (retrieved.size !== result.retrieved_ids.length) throw invalid("TS_RETRIEVED_SOURCE_DUPLICATE");
  if ([...retrieved].some((chunk) => !approved.has(chunk))) throw invalid("TS_RETRIEVED_SOURCE_UNKNOWN");
  const ranks = new Map(expected.ranking.map((item) => [item.event_id, item.rank]));
  const allowed = new Map(expected.candidates.map((item) => [item.candidate_id, item]));
  const allocations = new Map(expected.allocations.map((item) => [item.allocation_id, item]));
  const usedCandidates = new Set<string>();
  const usedSources = new Set<string>();
  const recommendations = result.recommendations.map((item) => {
    const original = allowed.get(item.candidate.candidate_id);
    if (!original) throw invalid("TS_CANDIDATE_UNKNOWN");
    if (usedCandidates.has(original.candidate_id)) throw invalid("TS_CANDIDATE_DUPLICATE");
    if (item.candidate.kind !== original.kind) throw invalid("TS_CANDIDATE_KIND_CHANGED");
    if (item.candidate.action !== original.action) throw invalid("TS_CANDIDATE_ACTION_CHANGED");
    if (item.candidate.allocation_id !== original.allocation_id) throw invalid("TS_CANDIDATE_ALLOCATION_REFERENCE_CHANGED");
    if (!same(item.candidate.event_ids, original.event_ids)) throw invalid("TS_CANDIDATE_EVENTS_CHANGED");
    const order = original.event_ids.flatMap((event) => ranks.get(event) ?? []);
    const expectedAllocation = original.allocation_id ? allocations.get(original.allocation_id) : null;
    if (item.engine_rank !== (order.length ? Math.min(...order) : null)) throw invalid("TS_RECOMMENDATION_RANK_CHANGED");
    if (!same(item.allocation, expectedAllocation)) throw invalid("TS_ALLOCATION_CHANGED");
    usedCandidates.add(original.candidate_id);
    return {
      candidateId: original.candidate_id, kind: original.kind, eventIds: original.event_ids, actionHe: original.action,
      rationaleHe: item.rationale,
      citations: item.evidence.map((evidence) => {
        const chunk = approved.get(evidence.chunk_id);
        const quote = whitespace(evidence.quote);
        const length = [...quote].length;
        if (!chunk) throw invalid("TS_CITATION_SOURCE_UNKNOWN");
        if (!retrieved.has(chunk.chunk_id)) throw invalid("TS_CITATION_SOURCE_NOT_RETRIEVED");
        if (length < 15 || length > 220) throw invalid("TS_CITATION_QUOTE_LENGTH");
        if (!whitespace(chunk.text).includes(quote)) throw invalid("TS_CITATION_QUOTE_NOT_LITERAL");
        usedSources.add(chunk.chunk_id);
        return {
          chunkId: chunk.chunk_id, title: chunk.title, locator: chunk.locator, quote,
          url: sourceUrl(chunk.source_url),
        };
      }),
    };
  });
  const omitted = expected.candidates.filter((item) => !usedCandidates.has(item.candidate_id)).map((item) => item.candidate_id);
  const missingInformation = [...new Set([...expected.missing_information, ...result.missing_information])];
  const hasGaps = omitted.length > 0 || missingInformation.length > 0;
  if (!sameIds(result.omitted_candidates, omitted)) throw invalid("TS_OMITTED_CANDIDATES_MISMATCH");
  const ineligible = new Set(result.ineligible_candidate_ids);
  const omittedIds = new Set(omitted);
  if (ineligible.size !== result.ineligible_candidate_ids.length || [...ineligible].some((id) => !omittedIds.has(id))) {
    throw invalid("TS_INELIGIBLE_CANDIDATES_MISMATCH");
  }
  if (new Set(sourceIds).size !== sourceIds.length) throw invalid("TS_CITED_SOURCE_DUPLICATE");
  if (sourceIds.some((chunk) => !approved.has(chunk))) throw invalid("TS_CITED_SOURCE_UNKNOWN");
  if (!sameIds(sourceIds, [...usedSources])) throw invalid("TS_CITED_SOURCE_SET_MISMATCH");
  if (result.status === "insufficient_evidence") {
    if (recommendations.length) throw invalid("TS_STATUS_ABSTENTION_WITH_RECOMMENDATIONS");
    if (!result.missing_information.length) throw invalid("TS_STATUS_ABSTENTION_WITHOUT_MISSING_INFORMATION");
  } else {
    if (!recommendations.length) throw invalid("TS_STATUS_RECOMMENDATIONS_REQUIRED");
    if (result.status === "supported" && hasGaps) throw invalid("TS_STATUS_SUPPORTED_WITH_GAPS");
    if (result.status === "partial" && !hasGaps) throw invalid("TS_STATUS_PARTIAL_WITHOUT_GAPS");
  }
  const unselected = expected.candidates.filter((item) => omittedIds.has(item.candidate_id))
    .map((item) => ({ candidateId: item.candidate_id, actionHe: item.action }));
  return { mode, status: result.status, recommendations, missingInformation, coverage: {
    total: expected.candidates.length, eligible: expected.candidates.length - ineligible.size, recommended: recommendations.length,
    notSelected: unselected.filter((item) => !ineligible.has(item.candidateId)),
    withoutEvidence: unselected.filter((item) => ineligible.has(item.candidateId)),
  } };
}

function recommendationsMatchCase(recommendations: ExerciseBriefingData["recommendations"], input: DecisionCase): boolean {
  const candidates = new Map(input.request.decision.candidates.map((item) => [item.candidate_id, item]));
  return recommendations.every((item) => {
    const candidate = candidates.get(item.candidateId);
    return !!candidate && candidate.kind === item.kind && candidate.action === item.actionHe && candidate.event_ids.length === item.eventIds.length
      && candidate.event_ids.every((id, index) => item.eventIds[index] === id);
  });
}

export function coversCurrentCase(previous: ExerciseBriefingData, input: DecisionCase): boolean {
  const current = input.request.decision;
  if (previous.scenarioId !== current.scenario_id || previous.humanReviewRequired !== true || previous.executionAllowed !== false
      || !current.missing_information.every((item) => previous.missingInformation.includes(item))) return false;
  if (previous.providerSkipped) {
    return previous.status === "insufficient_evidence" && !previous.recommendations.length && !current.candidates.length;
  }
  if (!previous.coverage || previous.coverage.total !== current.candidates.length) return false;
  const candidates = new Map(current.candidates.map((item) => [item.candidate_id, item]));
  const accounted = [...previous.recommendations, ...previous.coverage.notSelected, ...previous.coverage.withoutEvidence];
  return new Set(accounted.map((item) => item.candidateId)).size === candidates.size && accounted.length === candidates.size
    && accounted.every((item) => candidates.get(item.candidateId)?.action === item.actionHe)
    && recommendationsMatchCase(previous.recommendations, input);
}
