import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from dataclasses import asdict

from crisismind_ai import CrisisMindAI
from crisismind_ai.action_guidance import VERIFY
from crisismind_ai.citations import EvidenceSpan
from crisismind_ai.config import create_client
from crisismind_ai.validators import validate_input, assemble_output
from crisismind_ai.knowledge_base import load_knowledge_file
from crisismind_ai.rag import RAGIndex, build_decision_queries

ROOT = Path(__file__).resolve().parents[1]

class OfflineTests(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((ROOT/'examples/decision_input.json').read_text(encoding='utf-8'))
        self.case = validate_input(self.data)
        chunk_id, quote = VERIFY.passages[0]
        self.hits = [dict(chunk_id=chunk_id, text=quote, title='Synthetic fixture', locator='Test')]
        self.draft = dict(status='partial', recommendations=[dict(candidate_id='P1', rationale='בדיקת מידע תחילה.', evidence=[dict(chunk_id=chunk_id,quote=quote)])],missing_information=['מידע חסר'])
        self.ai = CrisisMindAI.__new__(CrisisMindAI)
        self.ai.model_name = 'mock'
        self.ai.rag = SimpleNamespace(multi_query_retrieve=lambda queries:self.hits, retrieve_action_guidance=lambda _: [])
        self.ai.client = SimpleNamespace(models=SimpleNamespace(generate_content=self.select_evidence))

    def select_evidence(self, *, contents, **_):
        offered = {
            (span["chunk_id"], span["quote"]): span["evidence_id"]
            for span in json.loads(contents)["retrieved_evidence"]
        }
        selection = deepcopy(self.draft)
        for recommendation in selection["recommendations"]:
            recommendation["evidence_ids"] = [
                offered[(evidence["chunk_id"], evidence["quote"])] for evidence in recommendation.pop("evidence")
            ]
        return SimpleNamespace(text=json.dumps(selection))

    def test_valid_partial(self):
        self.assertEqual(assemble_output(self.draft,self.case,self.hits)['status'],'partial')

    def test_unknown_candidate(self):
        self.draft['recommendations'][0]['candidate_id']='P999'
        with self.assertRaises(ValueError): assemble_output(self.draft,self.case,self.hits)

    def test_fabricated_quote(self):
        self.draft['recommendations'][0]['evidence'][0]['quote']='An invented evidence statement.'
        with self.assertRaises(ValueError): assemble_output(self.draft,self.case,self.hits)

    def test_unknown_source(self):
        self.draft['recommendations'][0]['evidence'][0]['chunk_id']='MISSING'
        with self.assertRaises(ValueError): assemble_output(self.draft,self.case,self.hits)

    def test_unsupported_full_status(self):
        self.draft['status']='supported'
        with self.assertRaises(ValueError): assemble_output(self.draft,self.case,self.hits)

    def test_unavailable_allocation(self):
        self.data['candidates'][2]['allocation_id']='A2'
        with self.assertRaises(ValueError): validate_input(self.data)

    def test_unknown_allocation(self):
        self.data['candidates'][2]['allocation_id']='A999'
        with self.assertRaises(ValueError): validate_input(self.data)

    def test_valid_abstention(self):
        self.ai.rag.multi_query_retrieve=lambda q:[]
        out=self.ai.decide(self.data)
        self.assertEqual(out['status'],'insufficient_evidence')
        self.assertFalse(out['recommendations'])
        self.assertTrue(out['human_review_required'])
        self.assertFalse(out['execution_allowed'])

    def test_status_downgrade(self):
        self.draft['status']='supported'
        self.draft['missing_information']=[]
        out=self.ai.decide(self.data)
        self.assertEqual(out['status'],'partial')
        self.assertTrue(set(self.data['missing_information'])<=set(out['missing_information']))
        self.assertEqual(out['omitted_candidates'],['P2','P3'])
        self.assertFalse(out['execution_allowed'])

    def test_invalid_quote_still_blocked_after_downgrade(self):
        self.draft['status']='supported'
        self.draft['recommendations'][0]['evidence'][0]['quote']=self.hits[0]["text"] + " Fabricated suffix."
        quote = self.draft["recommendations"][0]["evidence"][0]["quote"]
        with patch("crisismind_ai.decision_support.build_evidence_catalog", return_value={
            "corrupt-fixture": EvidenceSpan("corrupt-fixture", self.hits[0]["chunk_id"], quote),
        }):
            out=self.ai.decide(self.data)
        self.assertEqual(out['status'],'error')
        self.assertEqual(out['error_stage'],'output_validation')
        self.assertEqual(out["error_code"], "PY_OUTPUT_CITATION_QUOTE_NOT_LITERAL")
        self.assertFalse(out['recommendations'])

    def test_conflict_query(self):
        self.data['fusion'][0]['certainty']='conflicting'
        self.assertIn('דיווחים סותרים',build_decision_queries(validate_input(self.data))[0])

    def test_knowledge_and_mock_index(self):
        self.assertEqual(len(load_knowledge_file()),58)
        mock=SimpleNamespace(models=SimpleNamespace(embed_content=lambda **kwargs:SimpleNamespace(embeddings=[SimpleNamespace(values=[1.0]+[0.0]*767)])))
        with tempfile.TemporaryDirectory() as tmp:
            rag=RAGIndex(mock,cache_dir=tmp)
            self.assertEqual(rag.vector_index.shape,(58,768))
            hits=rag.multi_query_retrieve(['query A','query B'])
            self.assertEqual(len(hits),3)
            self.assertEqual(len({h['chunk_id'] for h in hits}),3)

    def test_extraction(self):
        ev=self.data['extracted_report']['events'][0]
        self.ai.client.models.generate_content=lambda **kwargs:SimpleNamespace(text=json.dumps({'events':[ev]}))
        self.assertEqual(self.ai.extract(ev['evidence'])['events'][0]['type'],'power_outage')
        with self.assertRaises(ValueError): self.ai.extract('Unrelated report')

    def test_authorization_required(self):
        with self.assertRaises(RuntimeError): create_client()

    def test_api_failure_closed(self):
        def fail(**kwargs): raise RuntimeError('secret detail')
        self.ai.client.models.generate_content=fail
        out=self.ai.decide(self.data)
        self.assertEqual(out['status'],'error')
        self.assertFalse(out['execution_allowed'])
        self.assertTrue(out['human_review_required'])
        self.assertNotIn('secret detail',json.dumps(out))

if __name__=='__main__': unittest.main()
