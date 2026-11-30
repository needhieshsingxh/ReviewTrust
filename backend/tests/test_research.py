"""Research split checks and integration with the measured study artifacts."""

import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import pandas as pd
from fastapi.testclient import TestClient
from pymongo import MongoClient

from backend.main import app
from backend.tests.auth_support import ORIGIN, register
from backend.train_amazon import AMAZON_MODEL, OTT_MODEL, assign_splits, create_cohort, group_calibration_folds

ROOT = Path(__file__).resolve().parents[2]
MONGO_URI = os.environ.get("REVIEWTRUST_TEST_MONGO_URI")


class CohortTests(unittest.TestCase):
    def test_matching_uses_same_product_rating_and_opposite_sides_of_start(self):
        def row(review, text, **overrides):
            return {
                "review": review, "product": "product-a", "reviewer": f"author-{review}",
                "text": text, "date": "2020-02-01", "campaign": "2020-01-01", "rating": 5,
                "fake": "1.0", "honest": "0.0", "classified_honest": "False", "classified_fake": "True",
                **overrides,
            }

        control = {
            "date": "2019-12-30", "fake": "0.0", "classified_honest": "True", "classified_fake": "False",
        }
        cohort, counts = create_cohort(pd.DataFrame([
            row("positive", "Retained positive"),
            row("control", "Retained comparison", **control),
            row("wrong-star", "Exclude other stars", **{**control, "rating": 4}),
            row("post-control", "Exclude this after the observed start", **{**control, "date": "2020-01-02"}),
            row("untagged", "Exclude unknown reviewer label", fake="", honest=""),
            row("different-product", "Exclude unmatched product", **control, product="product-b"),
            row("conflicting-positive", "Same phrase!"),
            row("conflicting-negative", "SAME phrase.", **control),
        ]))
        self.assertEqual(dict(zip(cohort["review"], cohort.label)), {"control": 0, "positive": 1})
        self.assertEqual(counts["conflictingLabelRows"], 2)
        self.assertEqual(counts["unmatchedRows"], 1)

    def test_outer_and_calibration_partitions_purge_author_overlap(self):
        rows = []
        for product in range(30):
            for label in (0, 1):
                review = f"record-{product}-{label}"
                rows.append({
                    "product": str(product), "review": review, "key": review,
                    "text": review, "label": label, "reviewer": f"unique-{review}",
                })
            review = f"shared-{product}"
            rows.append({
                "product": str(product), "review": review, "key": review,
                "text": review, "label": 1, "reviewer": "cross-product-author",
            })
        partitions, _, audit, purges = assign_splits(pd.DataFrame(rows))
        self.assertEqual(audit, dict.fromkeys(("product", "reviewer", "review", "key"), 0))
        self.assertGreater(sum(purges.values()), 0)

        train = partitions["train"]
        folds, _ = group_calibration_folds(train)
        for fit, calibration in folds:
            for field in ("product", "reviewer"):
                self.assertFalse(set(train.iloc[fit][field]) & set(train.iloc[calibration][field]))


@unittest.skipUnless(MONGO_URI and AMAZON_MODEL.is_file() and OTT_MODEL.is_file(),
                     "Asset-dependent local test: set REVIEWTRUST_TEST_MONGO_URI and install both research artifacts.")
class ResearchApiTests(unittest.TestCase):
    def test_studies_and_active_inference_match_real_artifacts(self):
        db = "reviewtrust_test_" + uuid4().hex
        mongo = MongoClient(MONGO_URI, serverSelectionTimeoutMS=2000)
        self.addCleanup(mongo.close)
        self.addCleanup(mongo.drop_database, db)
        with patch.dict(os.environ, {
            "REVIEWTRUST_MODEL": "", "REVIEWTRUST_MONGO_URI": MONGO_URI, "REVIEWTRUST_MONGO_DB": db, "REVIEWTRUST_PUBLIC_ORIGIN": ORIGIN,
        }), TestClient(app) as client:
            amazon = client.get("/api/evaluation?study=amazon").json()
            ott = client.get("/api/evaluation?study=ott").json()
            self.assertEqual(ott, json.loads((ROOT / "docs" / "EVALUATION_RESULTS.json").read_text()))
            self.assertEqual(amazon["leakageChecks"], dict.fromkeys(("product", "reviewer", "review", "key"), 0))
            for study in (amazon, ott):
                self.assertEqual(len(study["models"]), 5)
                for row in study["models"]:
                    self.assertEqual(sum(map(sum, row["test"]["confusionMatrix"])), study["splits"]["test"]["reviews"])
            self.assertEqual(len(amazon["crossDomain"]), 4)
            self.assertEqual(amazon["hybrid"]["reviews"], amazon["splits"]["test"]["reviews"])
            self.assertEqual(amazon["hybrid"]["status"], "Exploratory proxy evaluation")

            active = client.get("/api/evaluation").json()
            expected = amazon if amazon["recommendedForDeployment"] else ott
            self.assertEqual(active["availableStudies"], ["ott", "amazon"])
            self.assertEqual(active["datasetDigest"], expected["datasetDigest"])
            self.assertEqual(active["screeningStudy"]["selected"]["method"], "ml-only")
            self.assertFalse(active["screeningStudy"]["usedPriorHoldout"])
            self.assertEqual(active["activeScreening"]["threshold"], 49 if amazon["recommendedForDeployment"] else 50)
            _, headers = register(client, "Researcher")
            response = client.post("/api/analyze/manual", headers=headers, json={
                "reviews": [{"review_text": (
                    "The product was easy to assemble, with clear instructions for every step. "
                    "The battery still works after using it for three days."
                ), "rating": 4}],
            })
            self.assertEqual(response.status_code, 201, response.text)
            result = response.json()
            self.assertEqual(result["modelDataset"], expected["dataset"])
            self.assertEqual(result["modelPositiveLabel"], expected["positiveLabel"])
            self.assertEqual(result["datasetDigest"], expected["datasetDigest"])
            self.assertEqual(result["modelName"], expected["selectedModel"])
            self.assertEqual(result["screening"], active["activeScreening"])
            self.assertTrue(result["analyzedReviews"][0]["modelEvidence"])
            self.assertTrue(client.get(f"/api/analyses/{result['id']}/report/pdf", headers=headers).content.startswith(b"%PDF-"))
