"""Real research ZIP lookup and authenticated aggregate export regression checks."""

import csv
import io
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from pymongo import MongoClient

from backend.amazon_archive import ARCHIVE, CATALOG_LIMIT, SAMPLE_LIMIT, catalog, get_index, lookup
from backend.intake import normalize_marketplace_url
from backend.main import app
from backend.tests.auth_support import ORIGIN, register

MONGO_URI = os.environ.get("REVIEWTRUST_TEST_MONGO_URI")
EXAMPLE = "https://www.amazon.com/Revlon/dp/B01LSUQSB0/ref=demo?tag=tracking"
ABSENT = "https://www.amazon.com/dp/ZZZZZZZZZZ"


@unittest.skipUnless(ARCHIVE.is_file(), "Asset-dependent local test: install the pinned Amazon research ZIP.")
class ArchiveLookupTests(unittest.TestCase):
    def test_real_asin_sample_and_coverage(self):
        product = normalize_marketplace_url(EXAMPLE)
        records, title, archive = lookup(product)
        self.assertIn("Revlon", title)
        self.assertEqual(len(records), SAMPLE_LIMIT)
        self.assertGreater(archive["archivedReviewCount"], SAMPLE_LIMIT)
        self.assertEqual(archive["productUrl"], "https://www.amazon.com/dp/B01LSUQSB0")
        self.assertTrue(all(record.review_text and record.product_id == product.product_id for record in records))
        self.assertEqual(len({record.review_id for record in records}), SAMPLE_LIMIT)
        self.assertEqual(archive["reviewDateFrom"], records[-1].review_date.isoformat())
        self.assertEqual(archive["reviewDateThrough"], records[0].review_date.isoformat())
        self.assertIn("June 15, 2020", archive["collectionPeriod"])
        self.assertIsNone(lookup(normalize_marketplace_url(ABSENT)))

    def test_unpinned_archive_is_rejected(self):
        with tempfile.TemporaryDirectory() as location:
            path = Path(location) / "unverified.zip"
            path.write_bytes(b"Different content")
            with self.assertRaisesRegex(ValueError, "checksum"):
                lookup(normalize_marketplace_url(EXAMPLE), path)

    def test_full_index_catalog_and_exact_marketplace_matching(self):
        index = get_index()
        self.assertEqual(index.counts, {
            "archiveRows": 381734, "archiveAsins": 3389, "supportedProducts": 3388,
            "usableReviews": 381726, "uniqueReviewIds": 381726, "productsWithFullSample": 1639,
        })
        with patch("backend.amazon_archive.build_index", side_effect=AssertionError("Warm lookup opened the ZIP")):
            first = catalog()
            second = catalog(offset=first["nextOffset"])
            self.assertEqual(len(first["entries"]), CATALOG_LIMIT)
            self.assertEqual(second["previousOffset"], 0)
            self.assertTrue({row["asin"] for row in first["entries"]}.isdisjoint(row["asin"] for row in second["entries"]))
            self.assertEqual(catalog(search="revlon one-step")["entries"][0]["asin"], "B01LSUQSB0")
            mobile = "https://amazon.com/gp/aw/d/b01lsuqsb0?tag=tracking"
            match, = catalog(search=mobile)["entries"]
            self.assertEqual(match["asin"], "B01LSUQSB0")
            self.assertEqual(len(lookup(normalize_marketplace_url(mobile))[0]), SAMPLE_LIMIT)
            india = mobile.replace("amazon.com", "amazon.in")
            self.assertEqual(catalog(search=india)["entries"], [])
            self.assertIsNone(lookup(normalize_marketplace_url(india)))


@unittest.skipUnless(MONGO_URI and ARCHIVE.is_file(), "Asset-dependent local test: install the archive and set REVIEWTRUST_TEST_MONGO_URI.")
class ArchiveApiTests(unittest.TestCase):
    def test_real_archive_inference_history_and_exports(self):
        name = "reviewtrust_test_archive_" + uuid4().hex
        with MongoClient(MONGO_URI) as mongo, patch.dict(os.environ, {
            "REVIEWTRUST_MONGO_URI": MONGO_URI, "REVIEWTRUST_MONGO_DB": name,
            "REVIEWTRUST_PUBLIC_ORIGIN": ORIGIN, "REVIEWTRUST_MODEL": "",
        }):
            try:
                with TestClient(app) as client:
                    route = "/api/analyze/url/archive"
                    self.assertEqual(client.get("/api/archive/products").status_code, 401)
                    self.assertEqual(client.post(route, headers={"Origin": ORIGIN}, data={"url": EXAMPLE}).status_code, 401)
                    _, owner = register(client, "Archivist")
                    _, other = register(client, "Other")
                    products = client.get("/api/archive/products", params={"search": "B01LSUQSB0"}, headers=owner)
                    self.assertEqual(products.status_code, 200)
                    self.assertEqual(products.headers["Cache-Control"], "private, no-store")
                    entry, = products.json()["entries"]
                    self.assertEqual(set(entry), {"asin", "name", "url", "reviewCount", "reviewDateFrom", "reviewDateThrough"})
                    self.assertEqual(entry["asin"], "B01LSUQSB0")
                    wrong_site = client.post(route, headers=owner, data={"url": EXAMPLE.replace("amazon.com", "amazon.in")})
                    self.assertEqual(wrong_site.status_code, 422)
                    self.assertEqual(client.post(route, headers=owner, data={"url": ABSENT}).status_code, 404)
                    response = client.post(route, headers=owner, data={"url": EXAMPLE})
                    self.assertEqual(response.status_code, 201, response.text)
                    result = response.json()
                    self.assertEqual(result["totalReviews"], 48)
                    self.assertEqual(result["languageCoverage"]["received"], 50)
                    self.assertEqual(result["languageCoverage"]["unassessed"], 2)
                    self.assertEqual(result["unassessedReviews"], [])
                    self.assertEqual(result["screening"]["threshold"], 49)
                    self.assertIsInstance(result["trustScore"], float)
                    self.assertEqual(result["analyzedReviews"], [])
                    self.assertEqual(result["positiveTopics"], [])
                    self.assertNotIn("reviewAcquisition", result)
                    self.assertEqual(mongo[name].marketplace_jobs.count_documents({}), 0)
                    self.assertEqual(mongo[name].marketplace_budget.count_documents({}), 0)
                    self.assertEqual(client.get("/api/analyses", headers=owner).json()["entries"][0]["id"], result["id"])
                    detail = f"/api/analyses/{result['id']}"
                    self.assertEqual(client.get(detail, headers=owner).json(), result)
                    self.assertEqual(client.get(detail, headers=other).status_code, 404)
                    report = client.get(detail + "/report/csv", headers=owner)
                    row, = list(csv.DictReader(io.StringIO(report.text.lstrip("\ufeff"))))
                    self.assertEqual(row["sample_reviews"], "48")
                    self.assertEqual(row["received_reviews"], "50")
                    self.assertIn("Hollenbeck", row["archive_source"])
                    self.assertNotIn("review_text", row)
                    self.assertTrue(client.get(detail + "/report/pdf", headers=owner).content.startswith(b"%PDF-"))
            finally:
                mongo.drop_database(name)
