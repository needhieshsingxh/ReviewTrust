"""Comparison regression tests using owner-scoped storage and the real Amazon archive."""

import csv
import io
import os
import unittest
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from pymongo import MongoClient

from backend.amazon_archive import ARCHIVE
from backend.comparison import comparison_notes
from backend.main import app
from backend.tests.auth_support import ORIGIN, register

PRODUCTS = ("B01LSUQSB0", "B076F5P28T")
OPTIONS = "/api/analyses/comparison/options"
REPORT = "/api/analyses/comparison/report"
MONGO_URI = os.environ.get("REVIEWTRUST_TEST_MONGO_URI")


class ComparisonNotesTests(unittest.TestCase):
    def test_mixed_sources_methods_models_and_unequal_coverage(self):
        a = {"productId": "B01LSUQSB0", "marketplace": "Amazon", "reviewArchive": {"datasetChecksum": "archive"},
             "modelName": "Logistic Regression", "datasetDigest": "first", "scoringVersion": "ml-only-v2",
             "screening": {"method": "ml-only", "threshold": 49}, "totalReviews": 50,
             "classificationCounts": {"suspicious": 22}}
        b = {"productId": "FLIPKART99", "marketplace": "Flipkart", "reviewAcquisition": {"sourceName": "test"},
             "modelName": "Linear SVM", "datasetDigest": "second", "scoringVersion": "hybrid-v1",
             "totalReviews": 6, "classificationCounts": {"suspicious": 1}}
        insight, warnings = comparison_notes(a, b)
        self.assertIn("flagged 22 of 50", insight)
        self.assertIn("1 of 6 for Product B", insight)
        self.assertEqual(len(warnings), 4)
        for term in ("model", "scoring", "historical", "coverage"):
            self.assertTrue(any(term in warning for warning in warnings))
        self.assertNotIn("percentage point", insight)

    def test_missing_sample_and_same_product(self):
        item = {"productId": "B01LSUQSB0", "marketplace": "Amazon", "totalReviews": 0}
        insight, warnings = comparison_notes(item, item)
        self.assertIn("unavailable", insight)
        self.assertTrue(any("no available review sample" in warning for warning in warnings))
        self.assertTrue(any("same listing" in warning for warning in warnings))


@unittest.skipUnless(MONGO_URI and ARCHIVE.is_file(), "Asset-dependent local test: install the archive and set REVIEWTRUST_TEST_MONGO_URI.")
class ComparisonApiTests(unittest.TestCase):
    def test_real_archive_pair_isolation_aggregate_reports_and_no_provider_use(self):
        name = "reviewtrust_test_compare_" + uuid4().hex
        with MongoClient(MONGO_URI) as mongo, patch.dict(os.environ, {
            "REVIEWTRUST_MONGO_URI": MONGO_URI, "REVIEWTRUST_MONGO_DB": name,
            "REVIEWTRUST_PUBLIC_ORIGIN": ORIGIN, "REVIEWTRUST_MODEL": "",
        }):
            try:
                with TestClient(app) as client:
                    self.assertEqual(client.get(OPTIONS).status_code, 401)
                    _, owner = register(client, "PairOwner")
                    _, other = register(client, "OtherPair")
                    results = []
                    for asin in PRODUCTS:
                        response = client.post("/api/analyze/url/archive", headers=owner,
                                               data={"url": f"https://www.amazon.com/dp/{asin}"})
                        self.assertEqual(response.status_code, 201, response.text)
                        results.append(response.json())
                    left, right = [item["id"] for item in results]
                    catalog = client.get(OPTIONS, headers=owner, params={"offset": 25, "include": [left, right]})
                    self.assertEqual(catalog.status_code, 200, catalog.text)
                    self.assertEqual(catalog.headers["cache-control"], "private, no-store")
                    self.assertEqual(catalog.json()["entries"], [])
                    included = {entry["id"]: entry for entry in catalog.json()["included"]}
                    self.assertEqual(set(included), {left, right})
                    for result, assessed in zip(results, (48, 50), strict=True):
                        entry = included[result["id"]]
                        self.assertEqual(entry["totalReviews"], assessed)
                        self.assertEqual(entry["languageCoverage"]["received"], 50)
                        self.assertEqual(entry["screening"]["threshold"], 49)
                        self.assertEqual(entry["classificationCounts"], {"suspicious": result["classificationCounts"]["suspicious"]})
                        self.assertEqual(entry["positiveTopics"], [])
                        self.assertNotIn("analyzedReviews", entry)
                        self.assertNotIn("owner", entry)
                    foreign = client.get(OPTIONS, headers=other, params={"include": [left, right]})
                    self.assertEqual(foreign.json(), {"entries": [], "included": [], "nextOffset": None})
                    self.assertEqual(client.get(OPTIONS, headers=owner, params={"include": "unknown"}).status_code, 422)
                    self.assertEqual(client.get(OPTIONS, headers=owner, params={"include": [left, right, left]}).status_code, 422)
                    params = {"left": left, "right": right, "format_name": "csv"}
                    self.assertEqual(client.get(REPORT, params=params).status_code, 401)
                    self.assertEqual(client.get(REPORT, headers=other, params=params).status_code, 404)
                    self.assertEqual(client.get(REPORT, headers=owner, params={**params, "right": left}).status_code, 422)
                    self.assertEqual(client.get(REPORT, headers=owner, params={**params, "right": "0" * 32}).status_code, 404)

                    report = client.get(REPORT, headers=owner, params=params)
                    self.assertEqual(report.status_code, 200, report.text)
                    self.assertIn("reviewtrust-comparison.csv", report.headers["content-disposition"])
                    rows = {row[0]: row[1:] for row in csv.reader(io.StringIO(report.text.lstrip("\ufeff")))}
                    self.assertEqual(rows["Product ID"], list(PRODUCTS))
                    percentages = [100 * item["classificationCounts"]["suspicious"] / item["totalReviews"] for item in results]
                    self.assertEqual(rows["Flagged percentage"], [f"{pct:.2f}%" for pct in percentages])
                    self.assertEqual(rows["Analyzed reviews"], ["48", "50"])
                    self.assertEqual(rows["Unassessed reviews"], ["2", "0"])
                    self.assertNotIn("review_text", report.text)
                    self.assertIn(f"{abs(percentages[0] - percentages[1]):.1f} percentage point", rows["Comparison insight"][0])
                    pdf = client.get(REPORT, headers=owner, params={**params, "format_name": "pdf"})
                    self.assertEqual(pdf.status_code, 200)
                    self.assertTrue(pdf.content.startswith(b"%PDF-"))
                    self.assertEqual(mongo[name].marketplace_jobs.count_documents({}), 0)
                    self.assertEqual(mongo[name].marketplace_budget.count_documents({}), 0)
            finally:
                mongo.drop_database(name)
