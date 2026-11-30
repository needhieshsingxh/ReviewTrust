"""Integration tests using a trained bundle and a disposable MongoDB database."""

import csv
import io
import os
import tempfile
import unittest
from pathlib import Path
from uuid import uuid4
from unittest.mock import patch

from fastapi.testclient import TestClient
from pymongo import MongoClient
from pymongo.errors import ConnectionFailure

from backend.auth import initialize_indexes
from backend.main import app
from backend.tests.auth_support import ORIGIN, register

MONGO_URI = os.environ.get("REVIEWTRUST_TEST_MONGO_URI")
OTT_MODEL = Path(os.environ.get(
    "REVIEWTRUST_TEST_OTT_MODEL", str(Path(__file__).resolve().parents[1] / "artifacts" / "model.joblib"),
))
REVIEWS = [
    {"review_text": "The headphones stayed connected on my two-hour commute.", "rating": 4},
    {"review_text": "=Broken after a week, with no sound from the right side.", "rating": 5},
]


@unittest.skipUnless(
    MONGO_URI and OTT_MODEL.is_file(),
    "Asset-dependent local test: install the Ott model and set REVIEWTRUST_TEST_MONGO_URI.",
)
class ApiTests(unittest.TestCase):
    def setUp(self):
        db = "reviewtrust_test_" + uuid4().hex
        mongo = MongoClient(MONGO_URI, serverSelectionTimeoutMS=2000)
        mongo.admin.command("ping")
        self.addCleanup(mongo.close)
        self.addCleanup(mongo.drop_database, db)
        self.snapshots = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.dict(os.environ, {
            "REVIEWTRUST_MONGO_URI": MONGO_URI,
            "REVIEWTRUST_MONGO_DB": db, "REVIEWTRUST_PUBLIC_ORIGIN": ORIGIN,
            "REVIEWTRUST_SNAPSHOTS": str(self.snapshots),
            # Keep the original model-specific regression fixtures pinned to Ott.
            "REVIEWTRUST_MODEL": os.environ.get(
                "REVIEWTRUST_TEST_OTT_MODEL", str(Path(__file__).resolve().parents[1] / "artifacts" / "model.joblib"),
            ),
        }))

    def test_real_inference_metrics_persistence_and_private_exports(self):
        with TestClient(app) as client:
            _, owner = register(client, "Owner")
            _, other = register(client, "Other")
            evaluation = client.get("/api/evaluation").json()
            health = client.get("/api/health")
            self.assertEqual(health.status_code, 200)
            self.assertEqual(health.json(), {"modelReady": True, "mongoReady": True})
            self.assertEqual(len(evaluation["models"]), 5)
            for model in evaluation["models"]:
                self.assertEqual(sum(map(sum, model["test"]["confusionMatrix"])), evaluation["splits"]["test"]["reviews"])
            for left, right in (("train", "validation"), ("train", "test"), ("validation", "test")):
                self.assertFalse(set(evaluation["splits"][left]["hotels"]) & set(evaluation["splits"][right]["hotels"]))

            progress_id = "a" * 32
            response = client.post("/api/analyze/manual", headers={**owner, "X-ReviewTrust-Progress": progress_id},
                                   json={"reviews": REVIEWS})
            self.assertEqual(response.status_code, 201, response.text)
            self.assertEqual(response.headers["cache-control"], "private, no-store")
            progress = f"/api/analysis-progress/{progress_id}"
            self.assertEqual(client.get(progress, headers=owner).json(), {"stage": "saved"})
            self.assertEqual(client.get(progress, headers=other).status_code, 404)
            self.assertEqual(client.get(progress).status_code, 401)
            saved = response.json()
            self.assertEqual(saved["modelName"], evaluation["selectedModel"])
            self.assertEqual(saved["originalRating"], 4.5)
            self.assertEqual(saved["timeline"], [])
            self.assertEqual(len(saved["analyzedReviews"]), 2)
            below_cutoff = []
            threshold = saved["screening"]["threshold"]
            self.assertEqual(saved["scoringVersion"], "ml-screening-v2")
            for review in saved["analyzedReviews"]:
                self.assertTrue(0 <= review["mlScore"] <= 100)
                self.assertTrue(review["modelEvidence"])
                self.assertEqual(review["suspicionScore"], review["mlScore"])
                self.assertEqual(review["classification"], "Suspicious" if review["mlScore"] >= threshold else "Likely Genuine")
                self.assertFalse(review["heuristicCoverage"]["temporal"])
                self.assertFalse(review["heuristicCoverage"]["reviewerRatings"])
                self.assertFalse(review["heuristicCoverage"]["reviewerVelocity"])
                self.assertNotIn("verified_purchase", review)
                if review["classification"] == "Likely Genuine":
                    below_cutoff.append(review["rating"])
            self.assertEqual(saved["adjustedRating"], sum(below_cutoff) / len(below_cutoff) if below_cutoff else None)
            scores = [review["suspicionScore"] for review in saved["analyzedReviews"]]
            self.assertAlmostEqual(saved["trustScore"], 100 - sum(scores) / 2)

        path = f"/api/analyses/{saved['id']}"
        with TestClient(app) as client:
            self.assertEqual(client.get("/api/analyses").status_code, 401)
            self.assertEqual(client.get("/api/analyses", headers=other).json()["entries"], [])
            self.assertEqual(client.get("/api/analyses", headers=owner).json()["entries"][0]["id"], saved["id"])
            self.assertEqual(client.get(path, headers=other).status_code, 404)
            self.assertEqual(client.get(path, headers=owner).json(), saved)

            self.assertEqual(client.get(f"{path}/report/pdf", headers=other).status_code, 404)
            pdf = client.get(f"{path}/report/pdf", headers=owner)
            self.assertTrue(pdf.content.startswith(b"%PDF-"))
            export = client.get(f"{path}/report/csv", headers=owner)
            content = export.content.decode("utf-8-sig")
            rows = list(csv.DictReader(io.StringIO(content)))
            self.assertEqual(len(rows), 2)
            self.assertEqual(rows[1]["review_text"], "'" + REVIEWS[1]["review_text"])
            self.assertEqual(rows[0]["screening_method"], "ml-only")
            self.assertEqual(rows[0]["indicator_status"], "Experimental")
            self.assertIn("reviewer posting velocity", rows[0]["unavailable_heuristics"])

    def test_readiness_recovers_index_initialization_without_restart(self):
        with patch("backend.main.initialize_indexes", side_effect=ConnectionFailure("Index setup unavailable")) as initialize:
            with TestClient(app) as client:
                health = client.get("/api/health")
                self.assertEqual(health.status_code, 503)
                self.assertEqual(health.json(), {"modelReady": True, "mongoReady": False})
                self.assertEqual(initialize.call_count, 2)
                initialize.side_effect = initialize_indexes
                self.assertEqual(client.get("/api/health").json(), {"modelReady": True, "mongoReady": True})
                self.assertEqual(client.get("/api/health").status_code, 200)
                self.assertEqual(initialize.call_count, 3)

    def test_csv_and_both_marketplace_inputs(self):
        csv_bytes = b'review_text,rating,review_date\n"Folded nicely,\nand fit in my bag",4,2024-05-16\n'
        with TestClient(app) as client:
            _, owner = register(client, "Owner")
            csv_response = client.post("/api/analyze/csv", headers=owner, files={"file": ("sample.csv", csv_bytes)})
            self.assertEqual(csv_response.status_code, 201, csv_response.text)
            self.assertIn("\n", csv_response.json()["analyzedReviews"][0]["review_text"])
            unsupported = client.post("/api/analyze/url", headers=owner, data={"url": "https://example.com/dp/B08N5WRWNW"})
            self.assertEqual(unsupported.status_code, 422)

            for marketplace, key, url in (
                ("Amazon", "B08N5WRWNW", "https://www.amazon.in/dp/B08N5WRWNW"),
                ("Flipkart", "MOB123456789", "https://www.flipkart.com/example/p/itm12345678?pid=MOB123456789"),
            ):
                with self.subTest(marketplace=marketplace):
                    missing = client.post("/api/analyze/url", headers=owner, data={"url": url})
                    self.assertEqual(missing.status_code, 404)
                    uploaded = client.post("/api/analyze/url", headers=owner, data={"url": url},
                                           files={"file": ("sample.csv", csv_bytes)})
                    self.assertEqual(uploaded.status_code, 201, uploaded.text)
                    self.assertEqual(uploaded.json()["productId"], key)

                    directory = self.snapshots / marketplace.lower()
                    directory.mkdir()
                    (directory / f"{key}.csv").write_bytes(csv_bytes)
                    (directory / f"{key}.json").write_text('{"source": "Integration test fixture"}')
                    stored = client.post("/api/analyze/url", headers=owner, data={"url": url})
                    self.assertEqual(stored.status_code, 201, stored.text)
                    self.assertEqual(stored.json()["provenance"], "Integration test fixture")

    def test_empty_input_and_validation(self):
        with TestClient(app) as client:
            _, owner = register(client, "Owner")
            empty_response = client.post("/api/analyze/manual", headers=owner, json={"reviews": []})
            self.assertEqual(empty_response.status_code, 201, empty_response.text)
            for field in ("trustScore", "originalRating", "adjustedRating"):
                self.assertIsNone(empty_response.json()[field])
            flagged = client.post("/api/analyze/manual", headers=owner, json={"reviews": [{
                "review_text": (
                    "My husband and I stayed here with our family. It was horrible, awful, "
                    "defective and broken. Buy now with coupon."
                ),
                "rating": 5,
            }]})
            self.assertEqual(flagged.status_code, 201, flagged.text)
            self.assertEqual(flagged.json()["classificationCounts"]["suspicious"], 1)
            self.assertIsNone(flagged.json()["adjustedRating"])
            invalid = client.post("/api/analyze/manual", headers=owner, json={"reviews": [
                {"review_text": "test", "rating": 5, "review_date": "2025-02-30"},
            ]})
            self.assertEqual(invalid.status_code, 422)
            self.assertIn("review_date", invalid.json()["detail"])
            oversized = client.post("/api/analyze/manual", headers=owner, content=b" " * 4_000_001)
            self.assertEqual(oversized.status_code, 413)
            demo = client.post("/api/analyze/demo", headers=owner)
            self.assertEqual(demo.status_code, 201, demo.text)
            self.assertTrue(demo.json()["isDemoDataset"])
            self.assertEqual(demo.json()["totalReviews"], 169)
