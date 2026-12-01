"""CLI bridge for the Node server: reads a DecisionInput JSON from stdin, runs
CrisisMindAI.decide(), and prints the result JSON to stdout. One process per call
(the RAG index build is cached on disk under crisismind_rag_cache/, reused across runs).
"""
import json
import os
import sys

from crisismind_ai import CrisisMindAI


def main():
    payload = json.load(sys.stdin)
    ai = CrisisMindAI(authorized_api_use=True, api_key=os.environ.get("GEMINI_API_KEY"))
    result = ai.decide(payload)
    json.dump(result, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
