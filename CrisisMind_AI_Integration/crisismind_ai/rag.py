import json, hashlib
from pathlib import Path
from dataclasses import asdict
import numpy as np
from .action_guidance import candidate_policies
from .config import EMBEDDING_MODEL, KB_PATH, TOP_K, MIN_SCORE
from .knowledge_base import load_knowledge_file

def normalize_vector(values):
    v = np.asarray(values, dtype=np.float32)
    norm = np.linalg.norm(v)
    if v.ndim != 1 or not np.isfinite(v).all() or norm == 0:
        raise ValueError("Invalid embedding")
    return v / norm


def rank_chunks(query_vector, matrix, documents, top_k=3, min_score=None):
    if top_k < 1:
        raise ValueError("top_k must be positive")
    q = normalize_vector(query_vector)
    if matrix.ndim != 2 or matrix.shape != (len(documents), len(q)):
        raise ValueError("Index dimension mismatch; rebuild the index")
    scores = matrix @ q
    order = np.argsort(-scores, kind="stable")[:top_k]
    return [dict(asdict(documents[int(i)]), score=float(scores[i])) for i in order
            if min_score is None or scores[i] >= min_score]


EVENT_QUERIES = {
    "power_outage": "מהן ההשפעות האפשריות של הפסקת חשמל על תשתיות חיוניות ומערכות גיבוי?",
    "water_failure": "כיצד מעריכים פגיעה באספקת מים ותלות בתשתיות אחרות?",
    "traffic_light_failure": "כיצד מעריכים פגיעה בתשתיות תחבורה ובנגישות צוותי חירום?",
    "communication_failure": "כיצד פגיעה בתקשורת משפיעה על תיאום גורמי החירום?",
    "cyber_incident": "כיצד מאמתים דיווח ראשוני על אירוע סייבר?",
    "fire_incident": "כיצד גורמי החירום מעריכים במשותף מפגעים, איומים וסיכונים לחיי אדם וקובעים אמצעי בקרה?",
    "security_incident": "כיצד מבצעים הערכת איומים וסיכונים משותפת?",
    "road_blockage": "כיצד שירותי חירום וצוותי תיקון תשתיות תלויים בדרכי גישה ובמערכות תחבורה?",
    "unknown_incident": "כיצד אוספים מידע ומאמתים דיווחים בזמן אירוע חירום?"
}
def build_queries(extracted_report):
    event_types={e["type"] for e in extracted_report.get("events",[])}
    queries=[]
    if {"power_outage","water_failure"} <= event_types:
        queries.append("כיצד הפסקת חשמל עלולה להשפיע על אספקת מים?")
        event_types -= {"power_outage","water_failure"}
    queries.extend(EVENT_QUERIES.get(t,EVENT_QUERIES["unknown_incident"]) for t in sorted(event_types))
    return list(dict.fromkeys(queries))


def build_decision_queries(case):

    queries = build_queries(
        case.extracted_report.model_dump()
    )

    if any(
        finding.certainty == "conflicting"
        for finding in case.fusion
    ):
        queries.insert(
            0,
            "כיצד בודקים אמינות ועדכניות של דיווחים סותרים?"
        )

    return list(dict.fromkeys(queries))

class RAGIndex:
    def __init__(self, client, *, kb_path=KB_PATH, cache_dir="crisismind_rag_cache", embedding_model=EMBEDDING_MODEL):
        self.client = client
        self.embedding_model = embedding_model
        self.cache_dir = Path(cache_dir)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.chunks = load_knowledge_file(kb_path)
        self.vector_index = np.stack([self.cached_document_vector(c) for c in self.chunks])
        self.index_model = embedding_model

    def embed_text(self, text, *, is_query=False, title="none"):
        if self.embedding_model == "gemini-embedding-2":
            content = f"task: search result | query: {text}" if is_query else f"title: {title} | text: {text}"
            config = {"output_dimensionality": 768}
        elif self.embedding_model == "gemini-embedding-001":
            content = text
            config = {"task_type": "RETRIEVAL_QUERY" if is_query else "RETRIEVAL_DOCUMENT", "output_dimensionality": 768}
            if not is_query:
                config["title"] = title
        else:
            raise ValueError("Unsupported embedding model configuration")
        result = self.client.models.embed_content(model=self.embedding_model, contents=content, config=config)
        if not result.embeddings or len(result.embeddings) != 1:
            raise ValueError("Expected one embedding per text")
        return normalize_vector(result.embeddings[0].values)


    def cached_document_vector(self, chunk):
        key = hashlib.sha256(json.dumps([self.embedding_model, 768, "prefix-v1", chunk.title, chunk.text], ensure_ascii=False).encode()).hexdigest()
        path = self.cache_dir / (key + ".npy")
        if path.exists():
            return normalize_vector(np.load(path, allow_pickle=False))
        v = self.embed_text(chunk.text, title=chunk.title)
        np.save(path, v, allow_pickle=False)
        return v


    def retrieve_protocols(self, query, top_k=TOP_K, min_score=MIN_SCORE):
        if not query.strip():
            raise ValueError("Empty query")
        if self.index_model != self.embedding_model:
            raise ValueError("Embedding model changed; rebuild the index first")
        return rank_chunks(self.embed_text(query, is_query=True), self.vector_index, self.chunks, top_k, min_score)


    def multi_query_retrieve(self, queries,top_k=3,max_chunks=3):
        if top_k<1 or max_chunks<1: raise ValueError("Positive limits required")
        results=[self.retrieve_protocols(q,top_k=top_k) for q in queries]
        combined=[]; seen=set()
        for rank in range(top_k):
            for hits in results:
                if rank>=len(hits): continue
                h=hits[rank]
                if h["chunk_id"] not in seen:
                    combined.append(h); seen.add(h["chunk_id"])
                if len(combined)>=max_chunks: return combined
        return combined

    def retrieve_action_guidance(self, case):
        """Retrieve reviewed procedural guidance from the same approved corpus."""
        policies = set(candidate_policies(case).values())
        return [
            asdict(chunk) for chunk in self.chunks
            if any(policy.allows(chunk.chunk_id, chunk.text) for policy in policies)
        ]
