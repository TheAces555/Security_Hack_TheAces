# CrisisMind AI — MVP integration package

Source: final user-uploaded Decision Support V3 Organized (1) notebook, frozen extraction evaluation notebook, and the curated 58-chunk knowledge base. Python 3.10+; run from this directory. No API key included. This is for **synthetic exercises only**, not real operational decisions.

## Setup

```bash
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
```

Set `GEMINI_API_KEY` in your backend environment (do not commit secrets). Confirm authorized external API use and permission to use/send the approved excerpts before running live tests. Then run `python -m examples.smoke_test`. Initial index construction calls Gemini for 58 embeddings; a local cache is reused. Do not serve cache or source files publicly. No API calls on import.

## Two integration points

```python
from crisismind_ai import CrisisMindAI
ai = CrisisMindAI(authorized_api_use=True)  # initialize once, server side
report = ai.extract(synthetic_report_text)  # dict: {"events": [...]}
# Team engines consume events and produce fusion, ranking, dependencies,
# allocations, candidates, and missing_information. Assign event IDs in order.
result = ai.decide(team_payload)  # JSON-compatible dict
```

See `examples/decision_input.json` for the proposed input contract. The team's real engine outputs still need an adapter/agreed schema. Do not use the mock input in production. No invented candidates or automatic dispatch. The backend must retain human review and disabled execution flags. `error` and `insufficient_evidence` are not approvals. `supported` means supported within the supplied facts/excerpts, not a real-world authorization. Scores and ranks come from the team's engines, not the AI. Sources are international methodology, not binding Israeli procedures.

The Evidence Eligibility Gate in `crisismind_ai/action_guidance.py` associates server-authored action templates with reviewed passages. A `technical` candidate may supply a server-owned `technical_action_key` for a registered action and its dedicated evidence. The registry currently contains no operational technical actions. Candidates with missing eligible passages are omitted, and an empty set returns `insufficient_evidence` before generation. The response keeps the original engine ranking, candidate list for omission accounting, and human review requirements.

## Validation and limits

The notebook's final correction only downgrades `supported` to `partial` when a known gap exists; all original validators are retained. Extraction now enforces the notebook's exact-evidence check at the function boundary. The public decision method does not accept caller-supplied retrieved excerpts. This package has offline mock tests; live Gemini, teammate adapters, UI and real-world validity are not verified here. The notebook's reported results are small synthetic development/regression checks; quote validation checks literal presence, not semantic entailment. API versions are minimum requirements, not a tested lockfile. Check distribution and external API permissions for the included knowledge base; metadata is not independent proof of rights.
