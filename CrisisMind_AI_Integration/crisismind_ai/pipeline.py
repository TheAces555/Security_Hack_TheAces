import time
from pydantic import ValidationError
from .config import create_client, MODEL_NAME, EMBEDDING_MODEL, KB_PATH
from .rag import RAGIndex, build_decision_queries
from .validators import validate_input, assemble_output
from .decision_support import generate_decision, prepare_decision_evidence
from .information_extraction import extract_report
from .validation_errors import DecisionValidationError

# Only known, static validation messages may be shown.
SAFE_VALIDATION_MESSAGES = {
    "Event IDs must uniquely match event positions", "Unknown fusion event",
    "Unknown ranked event", "Ranking must be consecutive", "Unknown dependency event",
    "Unknown allocation event", "Invalid candidate",
    "Candidate references unavailable or unrelated allocation", "Unexpected allocation reference",
    "Invalid embedding", "Index dimension mismatch; rebuild the index",
    "Embedding model changed; rebuild the index first", "Empty query",
    "Expected one embedding per text", "Positive limits required"
}

def safe_error_reason(exc):
    if isinstance(exc, DecisionValidationError):
        return str(exc)  # Constructed only with static messages at decision validation sites.
    if isinstance(exc, ValidationError):
        # Error types only, never the model's raw output or input values.
        issues = exc.errors(include_input=False, include_context=False, include_url=False)
        return "Schema validation: " + ", ".join(sorted({e["type"] for e in issues}))
    if type(exc) is ValueError and str(exc) in SAFE_VALIDATION_MESSAGES:
        return str(exc)
    return "Details withheld; inspect locally if needed."

class CrisisMindAI:
    """Synthetic exercise only. Instantiate once per backend process."""
    def __init__(self, *, authorized_api_use=False, api_key=None, kb_path=KB_PATH,
                 cache_dir="crisismind_rag_cache", model_name=MODEL_NAME,
                 embedding_model=EMBEDDING_MODEL):
        self.client = create_client(authorized_api_use=authorized_api_use, api_key=api_key)
        self.model_name = model_name
        self.rag = RAGIndex(self.client, kb_path=kb_path, cache_dir=cache_dir,
                            embedding_model=embedding_model)

    def extract(self, report_text):
        """Use synthetic reports only. Return JSON-compatible extraction."""
        return extract_report(report_text, client=self.client, model_name=self.model_name).model_dump(mode="json")

    def decision_pipeline(self, data):
        retrieval_version = "V5"
        start = time.perf_counter()
        stage = "input_validation"
        validated_case = None
        queries = []
        retrieved_ids = []
        retrieval_seconds = None
        generation_seconds = None
        try:
            validated_case = validate_input(data)
            stage = "query_builder"
            queries = build_decision_queries(validated_case)
            stage = "retrieval"
            retrieval_start = time.perf_counter()
            hits = self.rag.multi_query_retrieve(queries)
            retrieved = {hit["chunk_id"]: hit for hit in hits}
            for hit in self.rag.retrieve_action_guidance(validated_case):
                retrieved.setdefault(hit["chunk_id"], hit)
            hits = list(retrieved.values())
            retrieval_seconds = time.perf_counter() - retrieval_start
            retrieved_ids = [h["chunk_id"] for h in hits]
            stage = "generation"
            generation_start = time.perf_counter()
            try:
                prepared = prepare_decision_evidence(validated_case, hits)
                eligible = prepared[2]
                draft = generate_decision(validated_case, hits, client=self.client, model_name=self.model_name, prepared=prepared)
            finally:
                generation_seconds = time.perf_counter() - generation_start
            stage = "output_validation"
            output = assemble_output(draft, validated_case, hits)
            output["ineligible_candidate_ids"] = [
                candidate.candidate_id for candidate in validated_case.candidates if candidate.candidate_id not in eligible
            ]
            output.update(queries=queries, retrieved_ids=retrieved_ids,
                          retrieval_version=retrieval_version,
                          retrieval_seconds=retrieval_seconds,
                          generation_seconds=generation_seconds,
                          total_seconds=time.perf_counter()-start)
            return output
        except Exception as exc:
            validation_error = exc if isinstance(exc, DecisionValidationError) else None
            return dict(scenario_id=validated_case.scenario_id if validated_case else None,
                        synthetic=True, status="error", error_type=type(exc).__name__,
                        error_stage=validation_error.stage if validation_error else stage,
                        error_code=validation_error.code if validation_error else None,
                        error_reason=safe_error_reason(exc),
                        recommendations=[],
                        missing_information=list(validated_case.missing_information) if validated_case else [],
                        omitted_candidates=[c.candidate_id for c in validated_case.candidates] if validated_case else [],
                        queries=queries, retrieved_ids=retrieved_ids,
                        retrieval_version=retrieval_version, retrieval_seconds=retrieval_seconds,
                        generation_seconds=generation_seconds,
                        human_review_required=True, approval_status="pending", execution_allowed=False,
                        total_seconds=time.perf_counter()-start)


    decide = decision_pipeline
