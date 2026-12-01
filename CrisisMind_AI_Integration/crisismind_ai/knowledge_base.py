import json
from pathlib import Path
from dataclasses import dataclass
from .config import KB_PATH

@dataclass(frozen=True)
class Chunk:
    chunk_id: str
    doc_id: str
    title: str
    locator: str
    text: str
    source_kind: str
    metadata: dict | None = None

def load_knowledge(raw):
    if not isinstance(raw,list) or not raw: raise ValueError("Expected approved JSON list")
    base=("chunk_id","doc_id","title","locator","text","source_kind")
    chunks=[]
    for row in raw:
        if (row.get("review_status")!="approved_for_prototype" or row.get("external_api_permission_confirmed") is not True
            or row.get("source_kind")!="curated_public_guidance"): raise ValueError("Unapproved or synthetic source")
        if any(not isinstance(row.get(k),str) or not row[k].strip() for k in base+("jurisdiction","source_url","knowledge_type")):
            raise ValueError("Missing source fields")
        chunks.append(Chunk(**{k:row[k] for k in base},metadata={k:v for k,v in row.items() if k not in base}))
    if len({c.chunk_id for c in chunks})!=len(chunks): raise ValueError("Duplicate chunk ID")
    return chunks


def load_knowledge_file(path=KB_PATH):
    return load_knowledge(json.loads(Path(path).read_text(encoding="utf-8-sig")))
