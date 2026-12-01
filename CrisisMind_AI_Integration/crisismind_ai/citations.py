import hashlib
import json
import re
from dataclasses import dataclass
from textwrap import wrap
from typing import Iterable, Mapping

from .schemas import Evidence
from .validation_errors import DraftOutputError

MIN_QUOTE_LENGTH = 15
MAX_QUOTE_LENGTH = 220
_BREAKS = re.compile(r"(?<=[.!?;]) | (?=[•▪‣] )")


def norm(text: str) -> str:
    return " ".join(text.split())


@dataclass(frozen=True)
class EvidenceSpan:
    evidence_id: str
    chunk_id: str
    quote: str


def build_evidence_catalog(hits: Iterable[Mapping[str, str]]) -> dict[str, EvidenceSpan]:
    catalog: dict[str, EvidenceSpan] = {}
    seen = set()
    for hit in hits:
        chunk_id = hit["chunk_id"]
        for segment in _BREAKS.split(norm(hit["text"])):
            # Keep short sentences intact and split long ones at word boundaries.
            quotes = (segment,) if len(segment) <= MAX_QUOTE_LENGTH else wrap(
                segment, width=MAX_QUOTE_LENGTH, break_long_words=False, break_on_hyphens=False,
            )
            for quote in quotes:
                key = (chunk_id, quote)
                if not MIN_QUOTE_LENGTH <= len(quote) <= MAX_QUOTE_LENGTH or key in seen:
                    continue
                seen.add(key)
                fingerprint = hashlib.sha256(json.dumps(key, ensure_ascii=False).encode("utf-8")).hexdigest()[:16]
                evidence_id = f"E{len(catalog) + 1}-{fingerprint}"
                catalog[evidence_id] = EvidenceSpan(evidence_id, chunk_id, quote)
    return catalog


def resolve_evidence(
    evidence_ids: Iterable[str], catalog: Mapping[str, EvidenceSpan], retrieved_ids: set[str],
) -> list[Evidence]:
    evidence = []
    for evidence_id in evidence_ids:
        span = catalog.get(evidence_id)
        if span is None:
            raise DraftOutputError("PY_OUTPUT_EVIDENCE_ID_UNKNOWN", "Evidence ID was not offered in this request")
        if span.chunk_id not in retrieved_ids:
            raise DraftOutputError("PY_OUTPUT_CITATION_SOURCE_NOT_RETRIEVED", "Citation source was not retrieved")
        evidence.append(Evidence(chunk_id=span.chunk_id, quote=span.quote))
    return evidence
