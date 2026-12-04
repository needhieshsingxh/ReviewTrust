import hashlib
import json
import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from pymongo import MongoClient

from backend.intake import load_historical_snapshot, normalize_marketplace_url
from backend.main import app
from backend.tests.auth_support import ORIGIN, ensure_test_bundle, register

MONGO_URI = os.environ.get("REVIEWTRUST_TEST_MONGO_URI")
AMAZON = "https://www.amazon.in/dp/B08N5WRWNW"
FLIPKART = "https://www.flipkart.com/product/p/itm12345678?pid=KIT123456789"


def write_fixture(root, url):
    product = normalize_marketplace_url(url)
    directory = root / product.site / product.item_id / product.product_id
    directory.mkdir(parents=True)
    content = (
        "review_text,rating,review_date,product_id\n"
        f"The mount fits firmly on my desk.,4,2025-01-10,{product.product_id}\n"
    ).encode()
    (directory / "reviews.csv").write_bytes(content)
    manifest = directory / "manifest.json"
    manifest.write_text(json.dumps({
        "productUrl": url, "source": "Test fixture", "sourceUrl": "https://example.org/archive",
        "licenseUrl": "https://example.org/license", "release": "Test release",
        "collectedOn": "2025-01-11", "sha256": hashlib.sha256(content).hexdigest(),
    }), encoding="utf-8")
    return manifest


class HistoricalLookupTests(unittest.TestCase):
    def test_exact_site_and_variant_and_manifest_checksum(self):
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            manifest = write_fixture(root, FLIPKART)
            matches, archive = load_historical_snapshot(root, normalize_marketplace_url(FLIPKART + "&tracking=1"))
            self.assertEqual((len(matches), archive["reviewDateFrom"]), (1, "2025-01-10"))
            for url in (FLIPKART.split("?")[0], FLIPKART.replace("KIT123456789", "KIT123456780")):
                with self.assertRaises(LookupError):
                    load_historical_snapshot(root, normalize_marketplace_url(url))
            original = json.loads(manifest.read_text(encoding="utf-8"))
            for edit in ({"sha256": "0" * 64}, {"productUrl": FLIPKART.split("?")[0]}, {"licenseUrl": ""}):
                manifest.write_text(json.dumps({**original, **edit}), encoding="utf-8")
                with self.assertRaises(ValueError):
                    load_historical_snapshot(root, normalize_marketplace_url(FLIPKART))
            write_fixture(root, AMAZON)
            with self.assertRaises(LookupError):
                load_historical_snapshot(root, normalize_marketplace_url(AMAZON.replace(".in", ".com")))

    @unittest.skipUnless(MONGO_URI, "Set REVIEWTRUST_TEST_MONGO_URI for the historical URL API test.")
    def test_url_to_private_aggregate_analysis_without_provider(self):
        name = "reviewtrust_historical_test_" + uuid4().hex
        with MongoClient(MONGO_URI) as mongo, TemporaryDirectory() as temporary, patch.dict(os.environ, {
            "REVIEWTRUST_MONGO_URI": MONGO_URI, "REVIEWTRUST_MONGO_DB": name, "REVIEWTRUST_PUBLIC_ORIGIN": ORIGIN,
            "REVIEWTRUST_HISTORICAL_REVIEWS": temporary,
        }), patch("backend.acquisition_jobs.EnrichedClient") as live_provider:
            try:
                with TestClient(app) as client, ensure_test_bundle(app):
                    _, owner = register(client, "HistoryOwner")
                    _, outsider = register(client, "HistoryOutsider")
                    source = "/api/analyze/url/historical"
                    self.assertEqual(client.post(source, headers=owner, data={"url": AMAZON}).status_code, 404)
                    for url in (AMAZON, FLIPKART):
                        write_fixture(Path(temporary), url)
                        response = client.post(source, headers=owner, data={"url": url})
                        self.assertEqual(response.status_code, 201, response.text)
                        result = response.json()
                        self.assertEqual(result["inputSource"], "Hosted historical reviews")
                        self.assertEqual(result["totalReviews"], 1)
                        counts = result["classificationCounts"]
                        self.assertEqual(sum(counts[key] for key in ("likelyGenuine", "uncertain", "suspicious")), 1)
                        self.assertEqual(result["reviewArchive"]["licenseUrl"], "https://example.org/license")
                        self.assertEqual(result["analyzedReviews"], [])
                        self.assertNotIn("reviewAcquisition", result)
                        analysis = f"/api/analyses/{result['id']}"
                        self.assertEqual(client.get(analysis, headers=outsider).status_code, 404)
                        self.assertEqual(client.get(analysis, headers=owner).json(), result)
                    live_provider.assert_not_called()
                    self.assertEqual(mongo[name].marketplace_budget.count_documents({}), 0)
            finally:
                mongo.drop_database(name)
