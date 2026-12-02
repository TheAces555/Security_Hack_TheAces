import json
import os
import sys
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import httpx
from fastapi.testclient import TestClient
from google import genai
from google.genai import types

from ai_service.app import DYNAMIC_PROVENANCE, PROVENANCE, SCENARIO_ID, Settings, create_app, mock_engine
from CrisisMind_AI_Integration.crisismind_ai.action_guidance import (
    ALLOCATION_REVIEW_GAP, ALLOCATION_REVIEW_RATIONALE, TECHNICAL_ACTIONS, VERIFY,
    EvidencePolicy, TechnicalActionPolicy,
)
from CrisisMind_AI_Integration.crisismind_ai.citations import EvidenceSpan, build_evidence_catalog, norm
from CrisisMind_AI_Integration.crisismind_ai.config import MODEL_NAME
from CrisisMind_AI_Integration.crisismind_ai.knowledge_base import load_knowledge_file
from CrisisMind_AI_Integration.crisismind_ai.rag import RAGIndex
from dataclasses import asdict

TEST_TOKEN = "mock-transport-token-for-tests-only"
HEADERS = {"Authorization": f"Bearer {TEST_TOKEN}"}
EXAMPLE = Path(__file__).resolve().parents[2] / "CrisisMind_AI_Integration" / "examples" / "decision_input.json"


def example():
    decision = json.loads(EXAMPLE.read_text(encoding="utf-8-sig"))
    decision["scenario_id"] = SCENARIO_ID
    return {"provenance": PROVENANCE, "decision": decision}


def engine_with_reply(rewrite):
    engine = mock_engine()
    original = engine.client.models.generate_content

    def generate(**kwargs):
        draft = json.loads(original(**kwargs).text)
        return SimpleNamespace(text=rewrite(draft))

    engine.client.models.generate_content = generate
    return engine


def add_review_guidance(engine):
    index = RAGIndex.__new__(RAGIndex)
    index.chunks = load_knowledge_file()
    engine.rag.retrieve_action_guidance = index.retrieve_action_guidance
    return engine


class ServiceTests(unittest.TestCase):
    def test_revalidation_checks_exact_eligible_passages_without_initialising_gemini(self):
        case = example()
        candidate = next(c for c in case["decision"]["candidates"] if c["kind"] == "verify")
        case["decision"]["candidates"] = [candidate]
        catalog = build_evidence_catalog(asdict(chunk) for chunk in load_knowledge_file())
        span = next(span for span in catalog.values() if VERIFY.allows(span.chunk_id, span.quote))
        citation = {"chunk_id": span.chunk_id, "quote": span.quote}
        review = {"ineligible_candidate_ids": [], "draft": {
            "status": "partial", "missing_information": ["פרט חסר בהדגמה"],
            "recommendations": [{"candidate_id": candidate["candidate_id"], "rationale": "בדיקת מידע", "evidence": [citation]}],
        }}
        body = {"case": case, "review": review}
        factory = Mock(side_effect=AssertionError("Revalidation must run without a provider"))
        with TestClient(create_app(Settings(TEST_TOKEN), factory)) as client:
            self.assertEqual(client.post("/v1/revalidate", json=body).status_code, 401)
            self.assertEqual(client.post("/v1/revalidate", json=body, headers=HEADERS).json(), {"valid": True})
            citation["quote"] += " Unapproved suffix."
            self.assertEqual(client.post("/v1/revalidate", json=body, headers=HEADERS).json(), {"valid": False})
            case["decision"]["synthetic"] = False
            self.assertEqual(client.post("/v1/revalidate", json=body, headers=HEADERS).status_code, 422)
        factory.assert_not_called()

    def test_authentication_precedes_parsing_and_initialisation(self):
        factory = Mock()
        with TestClient(create_app(Settings(TEST_TOKEN), factory)) as client:
            self.assertEqual(client.post("/v1/decide", content="not JSON").status_code, 401)
            self.assertEqual(client.post("/v1/decide", json=example(), headers={"Authorization": "Bearer wrong"}).status_code, 401)
        factory.assert_not_called()

    def test_missing_false_coerced_and_wrong_provenance_are_rejected(self):
        factory = Mock()
        with TestClient(create_app(Settings(TEST_TOKEN), factory)) as client:
            forbidden = [example() for _ in range(5)]
            forbidden[0]["decision"].pop("synthetic")
            forbidden[1]["decision"]["synthetic"] = False
            forbidden[2]["decision"]["synthetic"] = 1
            forbidden[3]["decision"]["scenario_id"] = "real-city-case"
            forbidden[4]["provenance"] = "arbitrary"
            for case in forbidden:
                self.assertEqual(client.post("/v1/decide", json=case, headers=HEADERS).status_code, 422)
            self.assertEqual(client.post("/v1/decide", content="x" * 150_001, headers=HEADERS).status_code, 413)
        factory.assert_not_called()

    def test_dynamic_provenance_requires_internal_auth_and_a_catalogue_scope(self):
        envelope = example()
        envelope["provenance"] = DYNAMIC_PROVENANCE
        envelope["decision"]["scenario_id"] = "SYN-EXERCISE-55555555-1111-4444-8111-555555555555"
        factory = Mock(return_value=mock_engine())
        with TestClient(create_app(Settings(TEST_TOKEN), factory)) as client:
            self.assertEqual(client.post("/v1/decide", json=envelope).status_code, 401)
            mislabeled = {**envelope, "decision": {**envelope["decision"], "scenario_id": "operational-city"}}
            self.assertEqual(client.post("/v1/decide", json=mislabeled, headers=HEADERS).status_code, 422)
            factory.assert_not_called()
            valid = client.post("/v1/decide", json=envelope, headers=HEADERS)
            self.assertEqual(valid.status_code, 200, valid.text)
            self.assertTrue(valid.json()["decision"]["ineligible_candidate_ids"])

    def test_structured_mock_uses_real_decision_validator_and_reuses_engine(self):
        engine = mock_engine()
        engine.extract = Mock(side_effect=AssertionError("Structured decisions must use decide directly"))
        factory = Mock(return_value=engine)
        case = example()
        with TestClient(create_app(Settings(TEST_TOKEN), factory)) as client:
            for _ in range(2):
                result = client.post("/v1/decide", json=case, headers=HEADERS)
                self.assertEqual(result.status_code, 200, result.text)
                body = result.json()
                self.assertEqual(body["mode"], "mock")
                self.assertEqual(body["decision"]["original_engine_ranking"], case["decision"]["ranking"])
                self.assertTrue(body["decision"]["human_review_required"])
                self.assertFalse(body["decision"]["execution_allowed"])
                self.assertEqual(body["decision"]["status"], "partial")
                self.assertEqual(len(body["source_ids"]), 1)
        factory.assert_called_once()
        engine.extract.assert_not_called()

    def test_provider_error_is_closed_and_does_not_leak_details(self):
        factory = Mock(side_effect=RuntimeError("private failure detail"))
        with TestClient(create_app(Settings(TEST_TOKEN), factory)) as client:
            for _ in range(2):
                result = client.post("/v1/decide", json=example(), headers=HEADERS)
                self.assertEqual(result.status_code, 502)
                self.assertNotIn("private failure detail", result.text)
        factory.assert_called_once()

    def test_live_mode_checks_authorisation_and_key_without_calling_provider(self):
        settings = Settings(TEST_TOKEN, mode="gemini")
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, "explicit authorisation"):
                settings.validate()
            os.environ["CRISISMIND_AI_ALLOW_GEMINI"] = "true"
            with self.assertRaisesRegex(RuntimeError, "requires GEMINI_API_KEY"):
                settings.validate()
            os.environ["GEMINI_API_KEY"] = "test-placeholder"
            settings.validate()

    def test_gemini_generation_outage_fails_closed_after_retrieval(self):
        engine = mock_engine()
        engine.client.models.generate_content = Mock(side_effect=httpx.ConnectError("private upstream detail"))
        with TestClient(create_app(Settings(TEST_TOKEN), lambda _: engine)) as client:
            result = client.post("/v1/decide", json=example(), headers=HEADERS)
            self.assertEqual(result.status_code, 502)
            self.assertEqual(result.json(), {"detail": "AI decision unavailable"})
        engine.client.models.generate_content.assert_called_once()

    def test_schema_rejection_codes_without_model_text(self):
        private_marker = "private-model-content"
        cases = {
            "PY_SCHEMA_EMPTY_RESPONSE": lambda draft: "",
            "PY_SCHEMA_INVALID_JSON": lambda draft: "{ " + private_marker,
            "PY_SCHEMA_REQUIRED_FIELD": lambda draft: json.dumps({"status": "partial"}),
            "PY_SCHEMA_UNEXPECTED_FIELD": lambda draft: json.dumps({**draft, "ranking": [private_marker]}),
            "PY_SCHEMA_INVALID_ENUM": lambda draft: json.dumps({**draft, "status": private_marker}),
            "PY_SCHEMA_WRONG_TYPE": lambda draft: json.dumps({**draft, "recommendations": private_marker}),
            "PY_SCHEMA_MIN_LENGTH": lambda draft: json.dumps({
                **draft, "recommendations": [{**draft["recommendations"][0], "evidence_ids": []}],
            }),
        }
        for rule, rewrite in cases.items():
            with self.subTest(rule=rule):
                engine = engine_with_reply(rewrite)
                with TestClient(create_app(Settings(TEST_TOKEN), lambda _: engine)) as client:
                    with self.assertLogs("uvicorn.error", level="INFO") as log:
                        result = client.post("/v1/decide", json=example(), headers=HEADERS)
                self.assertEqual(result.status_code, 502)
                self.assertEqual(result.json(), {"detail": {
                    "code": "AI_RESPONSE_INVALID", "stage": "python_schema_validation", "rule": rule,
                }})
                self.assertIn(f"error_code={rule}", "\n".join(log.output))
                self.assertNotIn(private_marker, result.text + "\n".join(log.output))

    def test_output_rejection_codes(self):
        def update_rec(draft, **fields):
            return {**draft, "recommendations": [{**draft["recommendations"][0], **fields}]}

        cases = {
            "PY_OUTPUT_CANDIDATE_UNKNOWN": lambda draft: update_rec(draft, candidate_id="invented-ID"),
            "PY_OUTPUT_CANDIDATE_DUPLICATE": lambda draft: {**draft, "recommendations": draft["recommendations"] * 2},
            "PY_OUTPUT_RATIONALE_BLANK": lambda draft: update_rec(draft, rationale="  "),
            "PY_OUTPUT_EVIDENCE_ID_UNKNOWN": lambda draft: update_rec(draft, evidence_ids=["invented-ID"]),
            "PY_OUTPUT_MISSING_INFORMATION_BLANK": lambda draft: {**draft, "missing_information": ["  "]},
            "PY_OUTPUT_ABSTENTION_WITH_RECOMMENDATIONS": lambda draft: {**draft, "status": "insufficient_evidence"},
            "PY_OUTPUT_ABSTENTION_WITHOUT_MISSING_INFORMATION": lambda draft: {
                "status": "insufficient_evidence", "recommendations": [], "missing_information": [],
            },
            "PY_OUTPUT_RECOMMENDATIONS_REQUIRED": lambda draft: {**draft, "recommendations": []},
        }
        for rule, rewrite in cases.items():
            with self.subTest(rule=rule):
                engine = engine_with_reply(lambda draft: json.dumps(rewrite(draft)))
                with TestClient(create_app(Settings(TEST_TOKEN), lambda _: engine)) as client:
                    result = client.post("/v1/decide", json=example(), headers=HEADERS)
                self.assertEqual(result.status_code, 502)
                self.assertEqual(result.json(), {"detail": {
                    "code": "AI_RESPONSE_INVALID", "stage": "python_output_validation", "rule": rule,
                }})

    def test_selection_schema_and_exact_external_quote(self):
        engine = mock_engine()
        generate = Mock(wraps=engine.client.models.generate_content)
        engine.client.models.generate_content = generate
        with TestClient(create_app(Settings(TEST_TOKEN), lambda _: engine)) as client:
            result = client.post("/v1/decide", json=example(), headers=HEADERS)
        self.assertEqual(result.status_code, 200)
        request = generate.call_args.kwargs
        payload = json.loads(request["contents"])
        offered = payload["retrieved_evidence"][0]
        hit = engine.rag.multi_query_retrieve([])[0]
        self.assertEqual(offered["chunk_id"], hit["chunk_id"])
        self.assertIn(offered["quote"], norm(hit["text"]))
        self.assertTrue(15 <= len(offered["quote"]) <= 220)
        properties = request["config"]["response_json_schema"]["$defs"]["SelectedRecommendation"]["properties"]
        self.assertEqual(set(properties), {"candidate_id", "rationale", "evidence_ids"})
        self.assertEqual(properties["evidence_ids"]["items"]["enum"], [
            span["evidence_id"] for span in payload["retrieved_evidence"]
        ])
        self.assertEqual(properties["candidate_id"]["enum"], [
            candidate["candidate_id"] for candidate in payload["case"]["candidates"]
        ])
        case = example()["decision"]
        self.assertEqual(payload["engine_facts"], {field: case[field] for field in ("ranking", "dependencies", "allocations")})
        self.assertNotIn("allocations", payload["case"])
        withheld_reviews = {c["candidate_id"] for c in case["candidates"] if c["kind"] == "review_allocation"}
        self.assertTrue(withheld_reviews.isdisjoint(properties["candidate_id"]["enum"]))
        recommendation = result.json()["decision"]["recommendations"][0]
        self.assertEqual(recommendation["evidence"], [{"chunk_id": offered["chunk_id"], "quote": offered["quote"]}])
        self.assertNotIn("evidence_ids", recommendation)

    def test_installed_sdk_serializes_per_request_enums_without_network(self):
        calls = []

        def respond(request):
            self.assertEqual(request.url.host, "gemini.invalid")
            self.assertTrue(request.url.path.endswith(f"/{MODEL_NAME}:generateContent"))
            sent = json.loads(request.content)
            model_input = json.loads(sent["contents"][0]["parts"][0]["text"])
            schema = sent["generationConfig"]["responseJsonSchema"]
            fields = schema["$defs"]["SelectedRecommendation"]["properties"]
            self.assertEqual(fields["candidate_id"]["enum"], [
                candidate["candidate_id"] for candidate in model_input["case"]["candidates"]
            ])
            self.assertEqual(fields["evidence_ids"]["items"]["enum"], [
                span["evidence_id"] for span in model_input["retrieved_evidence"]
            ])
            self.assertNotIn("minItems", schema["properties"]["recommendations"])
            calls.append(fields["candidate_id"]["enum"])
            output = {"status": "insufficient_evidence", "recommendations": [], "missing_information": ["No suitable evidence."]}
            return httpx.Response(200, json={"candidates": [
                {"content": {"role": "model", "parts": [{"text": json.dumps(output)}]}, "finishReason": "STOP"},
            ]})

        engine = mock_engine()
        engine.model_name = MODEL_NAME
        case = example()["decision"]
        with httpx.Client(transport=httpx.MockTransport(respond)) as transport:
            options = types.HttpOptions(base_url="https://gemini.invalid", httpx_client=transport)
            with genai.Client(api_key="offline-test-placeholder", http_options=options) as client:
                engine.client = client
                for candidate in case["candidates"][:2]:
                    output = engine.decide({**case, "candidates": [candidate]})
                    self.assertEqual(output["status"], "insufficient_evidence", output.get("error_type"))
        self.assertEqual(calls, [[c["candidate_id"]] for c in case["candidates"][:2]])

    def test_evidence_id_must_have_been_offered_exactly_in_this_request(self):
        different_hit = {"chunk_id": "different-chunk", "text": "A literal quote from a different retrieval."}
        other_id = next(iter(build_evidence_catalog([different_hit])))

        def choose(draft, evidence_id):
            ids = draft["recommendations"][0]["evidence_ids"]
            ids[:] = [evidence_id if evidence_id else " " + ids[0]]
            return json.dumps(draft)

        for evidence_id in [other_id, None]:
            with self.subTest(evidence_id=evidence_id):
                engine = engine_with_reply(lambda draft: choose(draft, evidence_id))
                output = engine.decide(example()["decision"])
                self.assertEqual(output["error_code"], "PY_OUTPUT_EVIDENCE_ID_UNKNOWN")
                self.assertEqual(output["recommendations"], [])

    def test_existing_checks_reject_invalid_materialized_evidence(self):
        source, anchor = VERIFY.passages[0]
        absent_source, absent_anchor = VERIFY.passages[-1]
        cases = [
            ("PY_OUTPUT_CITATION_SOURCE_NOT_RETRIEVED", absent_source, absent_anchor),
            ("PY_OUTPUT_CITATION_QUOTE_LENGTH", source, anchor + " text" * 50),
            ("PY_OUTPUT_CITATION_QUOTE_NOT_LITERAL", source, anchor + " Fabricated suffix."),
        ]
        for rule, chunk_id, quote in cases:
            with self.subTest(rule=rule):
                engine = mock_engine()
                first_hit = engine.rag.multi_query_retrieve([])[0]
                engine.rag.multi_query_retrieve = lambda _: [first_hit]
                with patch("CrisisMind_AI_Integration.crisismind_ai.decision_support.build_evidence_catalog", return_value={
                    "corrupt-fixture": EvidenceSpan("corrupt-fixture", chunk_id, quote),
                }):
                    output = engine.decide(example()["decision"])
                self.assertEqual(output["error_code"], rule)
                self.assertFalse(output["recommendations"])

    def test_no_quote_candidates_abstains_without_model_call(self):
        engine = mock_engine()
        engine.rag.multi_query_retrieve = lambda _: [{"chunk_id": "too-short", "text": "Short"}]
        generate = Mock(side_effect=AssertionError("No admissible evidence to send"))
        engine.client.models.generate_content = generate
        output = engine.decide(example()["decision"])
        self.assertEqual(output["status"], "insufficient_evidence")
        self.assertEqual(output["recommendations"], [])
        generate.assert_not_called()

    def test_model_can_abstain_when_offered_evidence_does_not_support_candidates(self):
        engine = engine_with_reply(lambda _: json.dumps({
            "status": "insufficient_evidence", "recommendations": [], "missing_information": ["No relevant evidence."],
        }))
        output = engine.decide(example()["decision"])
        self.assertEqual(output["status"], "insufficient_evidence")
        self.assertEqual(output["recommendations"], [])
        self.assertIn("No relevant evidence.", output["missing_information"])
        self.assertEqual(output["sources"], [])

    def test_status_correction_only_downgrades_when_gaps_exist_and_keeps_evidence_checks(self):
        def reply(draft, status, evidence_id=None):
            draft.update(status=status, missing_information=[])
            if evidence_id is not None:
                draft["recommendations"][0]["evidence_ids"] = [evidence_id]
            return json.dumps(draft)

        normal = example()["decision"]
        complete = {**normal, "candidates": normal["candidates"][:1], "missing_information": []}
        supported = engine_with_reply(lambda draft: reply(draft, "supported"))
        self.assertEqual(supported.decide(normal)["status"], "partial")
        self.assertEqual(supported.decide(complete)["status"], "supported")
        partial = engine_with_reply(lambda draft: reply(draft, "partial"))
        self.assertEqual(partial.decide(complete)["error_code"], "PY_OUTPUT_PARTIAL_WITHOUT_GAPS")
        unsafe = engine_with_reply(lambda draft: reply(draft, "supported", "unoffered-evidence"))
        self.assertEqual(unsafe.decide(normal)["error_code"], "PY_OUTPUT_EVIDENCE_ID_UNKNOWN")

    def test_allocation_review_uses_authoritative_engine_values(self):
        case = example()["decision"]
        candidate = next(c for c in case["candidates"] if c["kind"] == "review_allocation")
        allocation = next(a for a in case["allocations"] if a["allocation_id"] == candidate["allocation_id"])

        engine = add_review_guidance(mock_engine())
        generate = engine.client.models.generate_content

        def recommend_review(**kwargs):
            payload = json.loads(kwargs["contents"])
            draft = json.loads(generate(**kwargs).text)
            row = draft["recommendations"][0]
            row["candidate_id"] = candidate["candidate_id"]
            row["rationale"] = "The concrete resource is definitely available and suitable."
            row["evidence_ids"] = payload["eligible_evidence_by_candidate"][candidate["candidate_id"]]
            return SimpleNamespace(text=json.dumps(draft))

        engine.client.models.generate_content = recommend_review
        output = engine.decide(case)
        self.assertEqual(output["status"], "partial")
        self.assertEqual(output["original_engine_ranking"], case["ranking"])
        recommendation = output["recommendations"][0]
        self.assertEqual(recommendation["allocation"], allocation)
        self.assertEqual(recommendation["rationale"], ALLOCATION_REVIEW_RATIONALE)
        self.assertEqual({citation["chunk_id"] for citation in recommendation["evidence"]}, {"C-8bd1354304aca78d"})
        self.assertIn("C-8bd1354304aca78d", output["retrieved_ids"])
        self.assertEqual(case, example()["decision"])
        self.assertFalse(output["execution_allowed"])

        def inject_allocation(draft):
            draft["recommendations"][0]["allocation"] = {**allocation, "units": allocation["units"] + 1}
            return json.dumps(draft)

        rejected = engine_with_reply(inject_allocation).decide(case)
        self.assertEqual(rejected["error_code"], "PY_SCHEMA_UNEXPECTED_FIELD")
        self.assertFalse(rejected["recommendations"])

    def test_allocation_review_is_omitted_when_no_direct_evidence_was_retrieved(self):
        baseline = example()["decision"]
        candidate = next(c for c in baseline["candidates"] if c["kind"] == "review_allocation")
        standalone = {**baseline, "candidates": [candidate], "missing_information": []}

        no_guidance = mock_engine()
        no_guidance.client.models.generate_content = Mock(side_effect=AssertionError("No candidate to send"))
        result = no_guidance.decide(standalone)
        self.assertEqual(result["status"], "insufficient_evidence")
        self.assertTrue(any(ALLOCATION_REVIEW_GAP in item for item in result["missing_information"]))
        self.assertEqual(result["omitted_candidates"], [candidate["candidate_id"]])
        no_guidance.client.models.generate_content.assert_not_called()

    def test_evidence_for_a_different_candidate_is_rejected(self):
        baseline = example()["decision"]
        candidate = next(c for c in baseline["candidates"] if c["kind"] == "review_allocation")
        def use_generic_for_both(draft):
            draft["recommendations"].append({**draft["recommendations"][0], "candidate_id": candidate["candidate_id"]})
            return json.dumps(draft)

        result = add_review_guidance(engine_with_reply(use_generic_for_both)).decide(baseline)
        self.assertEqual(result["error_code"], "PY_OUTPUT_EVIDENCE_NOT_ELIGIBLE")
        self.assertEqual(result["recommendations"], [])

        # With the feasibility source missing, the same known candidate is not offered at all.
        withheld = engine_with_reply(use_generic_for_both).decide(baseline)
        self.assertEqual(withheld["error_code"], "PY_OUTPUT_CANDIDATE_NOT_ELIGIBLE")
        self.assertEqual(withheld["recommendations"], [])

    def test_generic_sources_cannot_make_unknown_technical_actions_eligible(self):
        baseline = example()["decision"]
        verify = baseline["candidates"][0]
        candidates = [
            {**verify, "action": "לאמת את ערך הכיול המקומי המדויק של סמל התרגיל SYN-ACCEPT-771 על סמך אסמכתה מקצועית."},
            {**verify, "kind": "technical", "technical_action_key": "calibration-certificate", "action": "לאמת ערך כיול מדויק."},
            {**verify, "kind": "technical", "technical_action_key": "backup-commissioning", "action": "לאשר תוצאת בדיקת גיבוי לפי תקן ייעודי."},
            {**verify, "kind": "technical", "technical_action_key": "sensor-diagnostic", "action": "לאמת קוד תקלה של חיישן לפי מפרט יצרן."},
        ]
        for candidate in candidates:
            with self.subTest(kind=candidate["kind"], key=candidate.get("technical_action_key")):
                engine = mock_engine()
                generate = Mock(side_effect=AssertionError("No eligible candidate"))
                engine.client.models.generate_content = generate
                outcome = engine.decide({**baseline, "candidates": [candidate]})
                self.assertEqual(outcome["status"], "insufficient_evidence")
                self.assertEqual(outcome["omitted_candidates"], [candidate["candidate_id"]])
                self.assertEqual(outcome["recommendations"], [])
                self.assertEqual(outcome["original_engine_ranking"], baseline["ranking"])
                generate.assert_not_called()

    def test_mixed_gate_keeps_supported_kinds_and_original_missing_information(self):
        baseline = example()["decision"]
        withheld = {**baseline["candidates"][0], "candidate_id": "T-unknown", "kind": "technical",
                    "technical_action_key": "calibration-certificate", "action": "לאמת ערך כיול מדויק."}
        case = {**baseline, "candidates": [*baseline["candidates"], withheld]}
        engine = add_review_guidance(mock_engine())
        requests = []

        def respond(**kwargs):
            payload = json.loads(kwargs["contents"])
            requests.append(payload)
            return SimpleNamespace(text=json.dumps({
                "status": "supported", "missing_information": [],
                "recommendations": [
                    {"candidate_id": candidate["candidate_id"], "rationale": "הנחיה מקצועית לבדיקה.",
                     "evidence_ids": ids[:1]}
                    for candidate in payload["case"]["candidates"]
                    if (ids := payload["eligible_evidence_by_candidate"][candidate["candidate_id"]])
                ],
            }))

        engine.client.models.generate_content = respond
        output = engine.decide(case)
        self.assertEqual(output["status"], "partial")
        self.assertEqual(output["omitted_candidates"], [withheld["candidate_id"]])
        self.assertTrue(set(baseline["missing_information"]) <= set(output["missing_information"]))
        self.assertTrue(any(withheld["candidate_id"] in item for item in output["missing_information"]))
        self.assertEqual(len(requests), 1)
        self.assertNotIn(withheld["candidate_id"], requests[0]["eligible_evidence_by_candidate"])
        self.assertEqual({row["candidate"]["kind"] for row in output["recommendations"]},
                         {"verify", "coordinate", "review_allocation"})
        self.assertEqual(output["original_engine_ranking"], baseline["ranking"])
        review = next(row for row in output["recommendations"] if row["candidate"]["kind"] == "review_allocation")
        self.assertEqual(review["allocation"], baseline["allocations"][0])

    def test_reviewed_technical_policy_requires_its_canonical_action_and_passage(self):
        case = example()["decision"]
        hit = mock_engine().rag.multi_query_retrieve([])[0]
        anchor = VERIFY.passages[0][1]
        action = "פעולה טכנית מדומה המותרת רק בבדיקת מדיניות."
        fixture = TechnicalActionPolicy(action, EvidencePolicy(((hit["chunk_id"], anchor),), "Missing test passage"))
        candidate = {**case["candidates"][0], "kind": "technical", "technical_action_key": "fixture", "action": action}
        with patch.dict(TECHNICAL_ACTIONS, {"fixture": fixture}):
            result = mock_engine().decide({**case, "candidates": [candidate]})
            self.assertEqual(result["status"], "partial")
            self.assertEqual(result["recommendations"][0]["candidate"]["kind"], "technical")
            self.assertNotIn("technical_action_key", result["recommendations"][0]["candidate"])
            rejected = mock_engine().decide({**case, "candidates": [{**candidate, "action": "פעולה אחרת."}]})
            self.assertEqual(rejected["status"], "insufficient_evidence")


    def test_targeted_retrieval_uses_an_approved_passage_without_duplicates(self):
        case = example()["decision"]
        review = next(c for c in case["candidates"] if c["kind"] == "review_allocation")
        engine = add_review_guidance(mock_engine())
        targeted = [chunk for chunk in load_knowledge_file() if chunk.chunk_id == "C-8bd1354304aca78d"]
        self.assertEqual(len(targeted), 1)
        engine.rag.multi_query_retrieve = lambda _: [asdict(targeted[0])]
        self.assertEqual(engine.decide({**case, "candidates": [review]})["retrieved_ids"], [targeted[0].chunk_id])
        without_review = {**case, "candidates": [candidate for candidate in case["candidates"] if candidate != review]}
        engine.rag.multi_query_retrieve = lambda _: []
        self.assertEqual(set(engine.decide(without_review)["retrieved_ids"]), {"C-73120f56cb4f16e6", "C-878ee0968e76d198"})

    def test_decision_tracks_retrieval_and_generation_separately(self):
        output = mock_engine().decide(example()["decision"])
        self.assertEqual(output["status"], "partial")
        self.assertGreaterEqual(output["retrieval_seconds"], 0)
        self.assertGreaterEqual(output["generation_seconds"], 0)
        self.assertGreaterEqual(output["total_seconds"], output["retrieval_seconds"] + output["generation_seconds"])

    def test_deadline_and_worker_capacity(self):
        def slow(_):
            time.sleep(0.2)
            return {"status": "error"}

        with TestClient(create_app(Settings(TEST_TOKEN, timeout_seconds=0.02), lambda _: SimpleNamespace(decide=slow))) as client:
            self.assertEqual(client.post("/v1/decide", json=example(), headers=HEADERS).status_code, 504)
            self.assertEqual(client.post("/v1/decide", json=example(), headers=HEADERS).status_code, 503)


if __name__ == "__main__":
    if sys.argv[1:2] == ["--contract-probe"]:
        probe = sys.argv[2] if len(sys.argv) > 2 else "valid"
        if probe == "schema":
            factory = lambda _: engine_with_reply(lambda draft: "{")
        elif probe == "output":
            def unoffered_evidence(draft):
                draft["recommendations"][0]["evidence_ids"] = ["not-offered"]
                return json.dumps(draft)
            factory = lambda _: engine_with_reply(unoffered_evidence)
        elif probe == "pair":
            def crossed_pair(_):
                engine = mock_engine()
                generate = engine.client.models.generate_content
                def respond(**kwargs):
                    payload = json.loads(kwargs["contents"])
                    draft = json.loads(generate(**kwargs).text)
                    coordinate = next(c for c in payload["case"]["candidates"] if c["kind"] == "coordinate")
                    draft["recommendations"][0]["candidate_id"] = coordinate["candidate_id"]
                    return SimpleNamespace(text=json.dumps(draft))
                engine.client.models.generate_content = respond
                return engine
            factory = crossed_pair
        elif probe == "abstain":
            def no_generation(_):
                engine = mock_engine()
                engine.client.models.generate_content = Mock(side_effect=AssertionError("Candidate was not eligible"))
                return engine
            factory = no_generation
        else:
            factory = lambda _: mock_engine()
        with TestClient(create_app(Settings(TEST_TOKEN), factory)) as client:
            result = client.post("/v1/decide", json=json.load(sys.stdin), headers=HEADERS)
            json.dump({"status": result.status_code, "body": result.json()}, sys.stdout, ensure_ascii=True)
    else:
        unittest.main()
