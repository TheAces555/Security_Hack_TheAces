import unittest
from dataclasses import asdict

from crisismind_ai.citations import MAX_QUOTE_LENGTH, MIN_QUOTE_LENGTH, build_evidence_catalog, norm
from crisismind_ai.knowledge_base import load_knowledge_file


class CitationCatalogTests(unittest.TestCase):
    def test_approved_corpus_yields_stable_literal_spans(self):
        hits = [asdict(chunk) for chunk in load_knowledge_file()]
        lookup = {hit["chunk_id"]: norm(hit["text"]) for hit in hits}
        catalog = build_evidence_catalog(hits)

        self.assertEqual(catalog, build_evidence_catalog(hits))
        self.assertEqual(set(lookup), {span.chunk_id for span in catalog.values()})
        self.assertGreater(len(catalog), len(hits))
        for evidence_id, span in catalog.items():
            self.assertEqual(evidence_id, span.evidence_id)
            self.assertIn(span.quote, lookup[span.chunk_id])
            self.assertTrue(MIN_QUOTE_LENGTH <= len(span.quote) <= MAX_QUOTE_LENGTH)

    def test_limit_boundaries_and_long_sentences(self):
        minimum = "a" * MIN_QUOTE_LENGTH
        maximum = "b" * MAX_QUOTE_LENGTH
        long_sentence = " ".join(f"word{i:02d}" for i in range(40)) + "."
        hits = [
            {"chunk_id": "minimum", "text": "  " + minimum + "\n"},
            {"chunk_id": "maximum", "text": maximum},
            {"chunk_id": "tiny", "text": minimum[:-1]},
            {"chunk_id": "long-unbroken", "text": maximum + "x"},
            {"chunk_id": "long-sentence", "text": long_sentence},
        ]
        catalog = build_evidence_catalog(hits)
        quotes_by_source = {}
        for span in catalog.values():
            quotes_by_source.setdefault(span.chunk_id, []).append(span.quote)

        self.assertEqual(quotes_by_source["minimum"], [minimum])
        self.assertEqual(quotes_by_source["maximum"], [maximum])
        self.assertNotIn("tiny", quotes_by_source)
        self.assertNotIn("long-unbroken", quotes_by_source)
        self.assertGreater(len(quotes_by_source["long-sentence"]), 1)
        self.assertEqual(" ".join(quotes_by_source["long-sentence"]), long_sentence)

    def test_repeated_spans_are_deduplicated_only_within_their_source(self):
        quote = "Review shared information before deciding."
        hits = [
            {"chunk_id": "first", "text": f"{quote}\n  {quote}"},
            {"chunk_id": "second", "text": quote},
        ]
        catalog = build_evidence_catalog(hits)
        self.assertEqual([(span.chunk_id, span.quote) for span in catalog.values()], [
            ("first", quote), ("second", quote),
        ])


if __name__ == "__main__":
    unittest.main()
