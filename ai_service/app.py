"""Private transport for the existing synthetic-only CrisisMind package."""

import asyncio
import hmac
import json
import logging
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from dataclasses import asdict, dataclass
from pathlib import Path
from types import SimpleNamespace

from fastapi import FastAPI, HTTPException, Request
from pydantic import ValidationError

from CrisisMind_AI_Integration.crisismind_ai import CrisisMindAI
from CrisisMind_AI_Integration.crisismind_ai.knowledge_base import load_knowledge_file
from CrisisMind_AI_Integration.crisismind_ai.rag import RAGIndex
from CrisisMind_AI_Integration.crisismind_ai.validators import validate_input

PROVENANCE = "bundled-synthetic-fixture-v1"
SCENARIO_ID = "SYN-CITY-UTILITIES-V1"
DYNAMIC_PROVENANCE = "catalogued-synthetic-exercise-v1"
_DYNAMIC_SCENARIO_ID = re.compile(r"SYN-EXERCISE-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
MAX_BODY_BYTES = 150_000
logger = logging.getLogger("uvicorn.error")
_REJECTION_STAGES = {
    "schema_validation": "python_schema_validation",
    "output_validation": "python_output_validation",
}


@dataclass(frozen=True)
class Settings:
    token: str
    mode: str = "mock"
    timeout_seconds: float = 18

    @classmethod
    def from_env(cls):
        return cls(os.environ.get("CRISISMIND_AI_SERVICE_TOKEN", "").strip(),
                   os.environ.get("CRISISMIND_AI_MODE", "mock").strip(),
                   float(os.environ.get("CRISISMIND_AI_DEADLINE_SECONDS", "18")))

    def validate(self):
        if len(self.token) < 32 or self.mode not in {"mock", "gemini"} or not 0 < self.timeout_seconds <= 180:
            raise RuntimeError("Invalid internal AI service settings")
        if self.mode == "gemini" and os.environ.get("CRISISMIND_AI_ALLOW_GEMINI") != "true":
            raise RuntimeError("Gemini mode requires explicit authorisation for synthetic exercises")
        if self.mode == "gemini" and not os.environ.get("GEMINI_API_KEY", "").strip():
            raise RuntimeError("Gemini mode requires GEMINI_API_KEY in the Python process")


def duration(value):
    return f"{value:.3f}" if value is not None else "unavailable"


def mock_engine(*, with_action_guidance=False):
    """Run the real decision validators with deterministic retrieval and generation stubs."""
    approved = load_knowledge_file()
    chunks = [asdict(chunk) for chunk in approved
              if chunk.chunk_id in {"C-73120f56cb4f16e6", "C-878ee0968e76d198"}]
    chunks.sort(key=lambda chunk: chunk["chunk_id"])

    def generate_content(*, contents, **_):
        payload = json.loads(contents)
        candidates = payload["case"]["candidates"]
        candidate = next((c for c in candidates if c["kind"] == "verify"), candidates[0])
        return SimpleNamespace(text=json.dumps({
            "status": "partial",
            "recommendations": [{"candidate_id": candidate["candidate_id"],
                                 "rationale": "הדמיית חוזה. הציטוט הבא בודק את מסלול הצגת המקור בתרגיל.",
                                 "evidence_ids": payload["eligible_evidence_by_candidate"][candidate["candidate_id"]][:1]}],
            "missing_information": ["תוצאת דמו לצורך בדיקת הממשק"],
        }, ensure_ascii=False))

    engine = CrisisMindAI.__new__(CrisisMindAI)
    engine.model_name = "offline-mock"
    engine.rag = SimpleNamespace(multi_query_retrieve=lambda _: chunks, retrieve_action_guidance=lambda _: [])
    if with_action_guidance:
        index = RAGIndex.__new__(RAGIndex)
        index.chunks = approved
        engine.rag.retrieve_action_guidance = index.retrieve_action_guidance
    engine.client = SimpleNamespace(models=SimpleNamespace(generate_content=generate_content))
    return engine


def create_engine(settings):
    if settings.mode == "mock":
        return mock_engine(with_action_guidance=True)
    cache = Path(os.environ.get("CRISISMIND_AI_CACHE_DIR", "crisismind_rag_cache"))
    return CrisisMindAI(authorized_api_use=True, cache_dir=cache)


class DecisionRunner:
    def __init__(self, settings, factory):
        self.settings = settings
        self.factory = factory
        self.engine = None
        self.initialisation_attempted = False
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="crisismind-ai")
        self.pending = None

    def decide(self, case):
        if not self.initialisation_attempted:
            self.initialisation_attempted = True
            start = time.perf_counter()
            try:
                self.engine = self.factory(self.settings)
            except Exception as exc:
                logger.warning("ai_initialization mode=%s status=error error_type=%s seconds=%s",
                               self.settings.mode, type(exc).__name__, duration(time.perf_counter() - start))
                raise
            logger.info("ai_initialization mode=%s status=ok seconds=%s",
                        self.settings.mode, duration(time.perf_counter() - start))
        if self.engine is None:
            raise RuntimeError("AI initialisation failed")
        result = self.engine.decide(case)
        logger.info("ai_decision mode=%s status=%s error_stage=%s error_code=%s error_type=%s retrieval_seconds=%s "
                    "generation_seconds=%s total_seconds=%s retrieved_count=%d cited_count=%d",
                    self.settings.mode, result.get("status"), result.get("error_stage", "-"),
                    result.get("error_code") or "-", result.get("error_type", "-"),
                    duration(result.get("retrieval_seconds")), duration(result.get("generation_seconds")),
                    duration(result.get("total_seconds")), len(result.get("retrieved_ids", [])), len(result.get("sources", [])))
        return result

    async def execute(self, case):
        if self.pending is not None and not self.pending.done():
            raise HTTPException(503, "AI service busy")
        loop = asyncio.get_running_loop()
        self.pending = loop.run_in_executor(self.executor, self.decide, case)
        # The dedicated worker stays busy after a request deadline until the provider call really exits.
        self.pending.add_done_callback(lambda result: result.exception() if not result.cancelled() else None)
        try:
            return await asyncio.wait_for(asyncio.shield(self.pending), self.settings.timeout_seconds)
        except asyncio.TimeoutError as exc:
            raise HTTPException(504, "AI service deadline exceeded") from exc
        except Exception as exc:
            raise HTTPException(502, "AI decision unavailable") from exc


async def read_case(request):
    body = bytearray()
    async for part in request.stream():
        body.extend(part)
        if len(body) > MAX_BODY_BYTES:
            raise HTTPException(413, "AI request too large")
    try:
        envelope = json.loads(body)
        if not isinstance(envelope, dict) or envelope.keys() != {"provenance", "decision"}:
            raise ValueError("Invalid exercise envelope")
        raw = envelope["decision"]
        if not isinstance(raw, dict) or raw.get("synthetic") is not True:
            raise ValueError("Synthetic exercise required")
        scope = raw.get("scenario_id")
        if not isinstance(scope, str) or not (
            (envelope["provenance"] == PROVENANCE and scope == SCENARIO_ID)
            or (envelope["provenance"] == DYNAMIC_PROVENANCE and _DYNAMIC_SCENARIO_ID.fullmatch(scope))
        ):
            raise ValueError("Invalid synthetic provenance")
        return validate_input(raw).model_dump(mode="json")
    except (ValueError, ValidationError) as exc:
        raise HTTPException(422, "Invalid synthetic exercise contract") from exc


def create_app(settings=None, factory=create_engine):
    @asynccontextmanager
    async def lifespan(application):
        active = settings or Settings.from_env()
        active.validate()
        application.state.runner = DecisionRunner(active, factory)
        try:
            yield
        finally:
            application.state.runner.executor.shutdown(wait=False, cancel_futures=True)

    application = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    @application.post("/v1/decide")
    async def decide(request: Request):
        runner = request.app.state.runner
        authorization = request.headers.get("authorization", "").encode("utf-8")
        if not hmac.compare_digest(authorization, f"Bearer {runner.settings.token}".encode("utf-8")):
            raise HTTPException(401, "Internal service authentication required")
        result = await runner.execute(await read_case(request))
        if result.get("status") == "error":
            stage = _REJECTION_STAGES.get(result.get("error_stage"))
            if stage and result.get("error_code"):
                raise HTTPException(502, {"code": "AI_RESPONSE_INVALID", "stage": stage, "rule": result["error_code"]})
            raise HTTPException(502, "AI decision unavailable")
        # Source text stays on the servers. The Node adapter independently verifies the returned quotes.
        return {"mode": runner.settings.mode, "decision": {
            key: result[key] for key in ("scenario_id", "synthetic", "status", "recommendations", "omitted_candidates",
                                         "missing_information", "original_engine_ranking", "ineligible_candidate_ids", "human_review_required",
                                         "approval_status", "execution_allowed", "retrieved_ids")
        }, "source_ids": [source["chunk_id"] for source in result["sources"]]}

    return application


app = create_app()
