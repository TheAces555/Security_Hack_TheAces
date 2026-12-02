import os
from pathlib import Path

MODEL_NAME = "gemini-3.5-flash-lite"
EMBEDDING_MODEL = "gemini-embedding-2"
TOP_K = 3
MIN_SCORE = None
KB_PATH = Path(__file__).resolve().parent / "data" / "crisismind_knowledge_base.json"


def create_client(*, authorized_api_use=False, api_key=None):
    if authorized_api_use is not True:
        raise RuntimeError("Confirm authorized API use first")
    key = api_key or os.environ.get("GEMINI_API_KEY")
    if not key or not key.strip():
        raise ValueError("Set GEMINI_API_KEY in your environment")
    from google import genai
    from google.genai import types
    return genai.Client(api_key=key.strip(), http_options=types.HttpOptions(
        timeout=30000, retry_options=types.HttpRetryOptions(attempts=1)))
