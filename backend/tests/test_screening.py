"""Screening math, metadata coverage and legacy replay regressions."""

import csv
import io
import unittest
from unittest.mock import patch

import numpy as np

from backend.pipeline import analyze, hybrid_suspicion
from backend.reports import csv_report, pdf_report, safe_cell
from backend.screening import VERSION
from backend.train_screening import learned_scores, weighted_scores

BUNDLE = {"model": None, "evaluation": {"selectedModel": "Test", "datasetDigest": "fixture",
                                         "dataset": "Test", "positiveLabel": "test"}}
POLICY = {"method": "ml-only", "threshold": 49, "source": "Test"}
METADATA = {"source": "Test", "marketplace": "Manual Input", "product_name": "Test product"}


def review(number, **fields):
    return {"review_id": str(number), "review_text": "The fabric felt fine in hot weather", "rating": 3, **fields}


class ScreeningTests(unittest.TestCase):
    def test_historical_ceiling_and_alternative_fusions_never_reduce_ml(self):
        self.assertEqual(hybrid_suspicion(100, 0), 65)
        ml = np.array([0.0, 49.0, 65.0, 100.0])
        np.testing.assert_array_equal(weighted_scores(ml, np.zeros(4), 65), ml)
        self.assertTrue((weighted_scores(ml, np.array([40, 100, 20, 90]), 65) >= ml).all())
        np.testing.assert_allclose(learned_scores(ml / 100, np.zeros((4, 2)), np.array([2, 2])), ml, atol=1e-6)

    def test_missing_behavior_does_not_suppress_a_flag_at_unrounded_cutoff(self):
        dated = [review(i, reviewer_id="many", review_date=f"2025-06-{i + 1:02}") for i in range(6)]
        # Known rating concentration and velocity checks are measurable in this second batch.
        with patch("backend.pipeline.explain_model", return_value=[(49.0, [])]):
            missing = analyze([review(0)], BUNDLE, screening=POLICY, **METADATA)["analyzedReviews"][0]
        with patch("backend.pipeline.explain_model", return_value=[(49.0, [])] * len(dated)):
            present = analyze(dated, BUNDLE, screening=POLICY, **METADATA)["analyzedReviews"][0]
        self.assertFalse(any(missing["heuristicCoverage"].values()))
        self.assertEqual(missing["heuristicScore"], 0)
        self.assertTrue(all(present["heuristicCoverage"].values()))
        self.assertGreater(present["heuristicScore"], 0)
        for row in (missing, present):
            self.assertEqual((row["suspicionScore"], row["classification"]), (49.0, "Suspicious"))

        with patch("backend.pipeline.explain_model", return_value=[(48.999, []), (63.0, [])]):
            result = analyze([review(0), review(1, rating=5)], BUNDLE, screening=POLICY, **METADATA)
        self.assertEqual(result["scoringVersion"], VERSION)
        self.assertEqual(result["analyzedReviews"][0]["classification"], "Likely Genuine")
        self.assertEqual(result["adjustedRating"], 3)
        self.assertAlmostEqual(result["trustScore"], 100 - (48.999 + 63) / 2)

    def test_historical_export_preserves_stored_decisions(self):
        with patch("backend.pipeline.explain_model", return_value=[(90, [])]):
            result = analyze([review(0)], BUNDLE, screening=POLICY, **METADATA)
        result.pop("screening")
        result["scoringVersion"] = "hybrid-v1"
        result["analyzedReviews"][0].update(suspicionScore=59, classification="Uncertain")
        result["analyzedReviews"][0].pop("heuristicCoverage")
        export = csv_report(result).decode("utf-8-sig")
        row = next(csv.DictReader(io.StringIO(export)))
        self.assertEqual(row["screening_decision"], "Uncertain")
        self.assertEqual(row["suspicion_score"], "59")
        self.assertEqual(row["screening_cutoff"], "70")
        self.assertEqual(row["unavailable_heuristics"], "")
        self.assertTrue(pdf_report(result).startswith(b"%PDF-"))


class ExportSafetyTests(unittest.TestCase):
    def test_spreadsheet_control_prefix_stays_literal(self):
        for text in ("=1+1", "\ufeff =1+1", "\u200b＋1+1", "\tplain text"):
            self.assertEqual(safe_cell(text), "'" + text)
        self.assertEqual(safe_cell("Ordinary review"), "Ordinary review")
