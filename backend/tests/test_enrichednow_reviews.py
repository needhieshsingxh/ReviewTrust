"""EnrichedNow contract tests with simulated responses, real MongoDB and real inference."""

import json
import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

import httpx
from fastapi.testclient import TestClient
from pymongo import MongoClient

from backend.apify_reviews import AcquisitionError
from backend.acquisition_jobs import reserve_budget
from backend.enrichednow_reviews import EnrichedClient, EnrichedSettings, choose_enriched, normalize_records
from backend.intake import normalize_marketplace_url
from backend.main import app
from backend.tests.auth_support import ORIGIN, ensure_test_bundle, register

AMAZON = "https://www.amazon.in/dp/B08N5WRWNW"
FLIPKART = "https://www.flipkart.com/fixture-table/p/itm12345678?pid=KIT123456789"
TOKEN = "enriched-test-token"
STAMP = "2025-01-12T09:10:24Z"
ID = "run_0123456789abcdef01234567"
MONGO_URI = os.environ.get("REVIEWTRUST_TEST_MONGO_URI")
SETTINGS = {
    "ENRICHEDNOW_API_KEY": TOKEN, "REVIEWTRUST_LIVE_RETRIEVAL_ENABLED": "true",
    "REVIEWTRUST_LIVE_PROVIDER": "auto", "ENRICHEDNOW_DAILY_UNITS": "6",
    "ENRICHEDNOW_REVIEW_LIMIT": "5", "ENRICHEDNOW_RUN_TIMEOUT_SECONDS": "75",
    "APIFY_API_TOKEN": "separate-apify-test-token",
}
BODY = "The stand stays in place on my desk."


def amazon_rows():
    row = {"asin": "B08N5WRWNW", "marketplace": "amazon.in", "url": AMAZON, "review_id": "Fixture-id",
           "text": BODY, "rating": 4.0, "written": "Reviewed in India on 10 January 2025",
           "verified_purchase": False, "helpful_count": 3, "title": "Steady", "language": "en",
           "fetched_at": STAMP}
    return [row, row, {**row, "marketplace": "amazon.com"},
            {**row, "review_id": "Second-fixture", "text": "The center screw loosened after a week.",
             "rating": 2, "written": "unknown", "verified_purchase": None, "helpful_count": None}]


def flipkart_rows():
    return [{"item_id": "itm12345678", "product_id": "KIT123456789", "url": FLIPKART,
             "name": "Fixture table", "images": ["https://rukminim2.flixcart.com/image/fixture.jpg"],
             "rating": 4.6, "rating_count": 81, "review_count": 27, "fetched_at": STAMP,
             "reviews": [{"title": "Steady", "text": BODY, "rating": 4, "written_on": "2025-01-10"},
                         {"text": "No individual rating", "written_on": "2025-01-08"}]}]


class Transport:
    def __init__(self, *, status="partial", price_change=False, start_code=200, timeout_once=False, queued=False):
        self.status = status
        self.price_change = price_change
        self.start_code = start_code
        self.timeout_once = timeout_once
        self.queued = queued
        self.recorder = []
        self.active = None
        self.quota = {"X-Units-Limit": "1000", "X-Units-Remaining": "1000", "X-Units-Topup": "0"}

    def __call__(self, request):
        self.recorder.append(request)
        path = request.url.path
        if path == "/v1/runs/summary":
            return httpx.Response(200, headers=self.quota, json={})
        if path.startswith("/v1/scrapers/"):
            scraper = path.split("/")[3]
            units = 5 if scraper == "amazon.reviews" else 1
            if request.method == "GET":
                return httpx.Response(200, json={"id": scraper, "version": 1, "availability": "public",
                                                "data_class": "public", "billing_unit": "request",
                                                "units_per_request": units + self.price_change})
            if self.timeout_once and request.url.params["wait"] == "60":
                raise httpx.ReadTimeout("fixture timeout", request=request)
            if self.start_code != 200:
                return httpx.Response(self.start_code, headers={"Location": "https://untrusted.invalid/"})
            rows = amazon_rows() if units == 5 else flipkart_rows()
            self.active = (scraper, units, rows)
            return self.run("queued" if self.queued else self.status)
        if path == f"/v1/runs/{ID}":
            return self.run(self.status)
        if path == f"/v1/runs/{ID}/records":
            return httpx.Response(200, json={"records": self.active[2], "next_cursor": None})
        raise AssertionError(path)

    def run(self, status):
        scraper, units, rows = self.active
        return httpx.Response(202 if status == "queued" else 200, json={
            "id": ID, "scraper_id": scraper, "scraper_version": 1, "status": status, "record_count": len(rows),
            "finished_at": STAMP if status != "queued" else None,
            "units": units if status in {"partial", "ok"} else 0,
        })


class ContractTests(unittest.TestCase):
    def test_amazon_limit_increases_without_changing_unit_price(self):
        with patch.dict(os.environ, {**SETTINGS, "ENRICHEDNOW_REVIEW_LIMIT": "50"}):
            settings = EnrichedSettings.from_env()
        amazon = choose_enriched(settings, normalize_marketplace_url(AMAZON))
        flipkart = choose_enriched(settings, normalize_marketplace_url(FLIPKART))
        self.assertEqual((amazon.limit, amazon.provider_input["max_results"], amazon.run_units), (50, 50, 5))
        self.assertEqual((flipkart.limit, flipkart.run_units), (300, 1))

    def test_aliexpress_preserves_original_review_and_checks_page_and_product(self):
        product = normalize_marketplace_url("https://m.aliexpress.com/item/1005006882938593.html")
        with patch.dict(os.environ, SETTINGS):
            plan = choose_enriched(EnrichedSettings.from_env(), product)
        self.assertEqual((plan.reference, plan.limit, plan.run_units), ("aliexpress.reviews", 50, 1))
        self.assertEqual(plan.provider_input, {"product_id": product.product_id, "page": 1})
        row = {"product_id": product.product_id, "page": 1, "review_id": "case-one", "rating": 4,
               "text": "El producto funciona muy bien.", "translated_text": "The product works very well.",
               "date": "2025-01-10", "variant": "Color:Blue", "helpful_votes": 2}
        reviews, _, source, detail = normalize_records(
            [row, row, {**row, "page": 2}, {**row, "product_id": "1005006882938594"},
             {**row, "review_id": "no-text", "text": None}], product, plan.limit, STAMP,
        )
        self.assertEqual(len(reviews), 1)
        self.assertEqual(reviews[0].review_text, row["text"])
        self.assertEqual(reviews[0].helpful_votes, 2)
        self.assertEqual(detail[reviews[0].review_id]["variant"], "Color:Blue")
        self.assertEqual(source["retrievedAtSource"], "run-completed")

    def test_new_retailers_preserve_identity_and_individual_ratings(self):
        with patch.dict(os.environ, SETTINGS):
            settings = EnrichedSettings.from_env()
        for url, field, count in (
            ("https://www.walmart.com/ip/a-product/12345678?utm_source=share", "item_id", 10),
            ("https://www.target.com/p/a-product/-/A-12345678?tracking=1", "tcin", 50),
        ):
            with self.subTest(field=field):
                product = normalize_marketplace_url(url)
                self.assertNotIn("?", product.url)
                plan = choose_enriched(settings, product)
                self.assertEqual(plan.provider_input, {field: "12345678", "page": 1})
                self.assertEqual((plan.limit, plan.run_units), (count, 1))
                row = {field: "12345678", "page": 1, "review_id": "fixture", "text": BODY, "rating": 4,
                       "verified_purchase": True, "submitted": "2025-01-10"}
                reviews, _, _, _ = normalize_records(
                    [row, row, {**row, field: "99999999"}, {**row, "page": 2}], product, count, STAMP,
                )
                self.assertEqual([(r.product_id, r.rating, r.review_date.isoformat()) for r in reviews],
                                 [("12345678", 4, "2025-01-10")])
        selected = normalize_marketplace_url("https://www.target.com/p/a-product/-/A-12345678?preselect=23456789")
        self.assertEqual(choose_enriched(settings, selected).provider_input, {"tcin": "23456789", "page": 1})
        url = "https://www.wayfair.com/furniture/pdp/a-product-w123456789.html?piid=23456789"
        product = normalize_marketplace_url(url + "&tracking=1")
        plan = choose_enriched(settings, product)
        self.assertEqual(plan.provider_input, {"url": url})
        row = {"sku": "W123456789", "url": url, "title": "Fixture",
               "reviews": [{"review_id": "fixture", "text": BODY, "rating": 4, "date": "01/10/2025"}]}
        reviews, _, _, _ = normalize_records([row], product, plan.limit, STAMP)
        self.assertEqual((reviews[0].product_id, reviews[0].review_date.isoformat()), ("W123456789:23456789", "2025-01-10"))
        with self.assertRaisesRegex(AcquisitionError, "matching"):
            normalize_records([{**row, "url": url.replace("23456789", "34567890")}], product, 5, STAMP)

    def collect(self, transport, url=AMAZON):
        with patch.dict(os.environ, SETTINGS):
            settings = EnrichedSettings.from_env()
        product = normalize_marketplace_url(url)
        plan = choose_enriched(settings, product)
        client = EnrichedClient(TOKEN, transport=httpx.MockTransport(transport))
        self.addCleanup(client.close)
        with patch("backend.enrichednow_reviews.time.sleep"):
            rows, run = client.collect(plan, settings, lambda *args, **kwargs: None, "fixture-job-reference")
        return normalize_records(rows, product, plan.limit, run["providerFinishedAt"]), run

    def test_amazon_normalization_bounded_poll_and_idempotency(self):
        transport = Transport(timeout_once=True, queued=True)
        (reviews, name, result, sources), run = self.collect(transport)
        requests = transport.recorder
        self.assertTrue(all(req.url.host == "api.enrichednow.com" for req in requests))
        self.assertTrue(all(req.headers["Authorization"] == f"Bearer {TOKEN}" for req in requests))
        self.assertEqual([req.method for req in requests], ["GET", "GET", "POST", "POST", "GET", "GET"])
        self.assertEqual(requests[2].headers["Idempotency-Key"], requests[3].headers["Idempotency-Key"])
        self.assertEqual(requests[2].content, requests[3].content)
        self.assertEqual(json.loads(requests[2].content), {"input": {
            "asin": "B08N5WRWNW", "marketplace": "in", "max_results": 5,
        }})
        self.assertEqual(requests[-1].url.params["limit"], "100")
        self.assertEqual(run["providerUnits"], 5)
        self.assertTrue(run["partial"])
        self.assertIsNone(name)
        self.assertEqual(len(reviews), 2)
        self.assertIs(reviews[0].verified_purchase, False)
        self.assertEqual(reviews[0].helpful_votes, 3)
        self.assertIsNone(reviews[0].reviewer_id)
        self.assertEqual(reviews[0].review_date.isoformat(), "2025-01-10")
        self.assertIsNone(reviews[1].review_date)
        self.assertEqual(sources[reviews[0].review_id]["language"], "en")
        self.assertEqual(result["retrievedAtSource"], "page")

    def test_flipkart_listing_and_review_fields_are_separate(self):
        (reviews, title, listing, _), run = self.collect(Transport(status="ok"), FLIPKART)
        self.assertEqual(title, "Fixture table")
        self.assertEqual(listing["listingRating"], 4.6)
        self.assertEqual(listing["listingReviewCount"], 27)
        self.assertEqual(listing["listingRatingCount"], 81)
        self.assertEqual(listing["listingProductId"], "KIT123456789")
        self.assertEqual(len(reviews), 1)
        self.assertEqual(reviews[0].rating, 4)
        self.assertIsNone(reviews[0].verified_purchase)
        self.assertEqual(run["providerUnits"], 1)
        wrong = normalize_marketplace_url(FLIPKART.replace("KIT123456789", "OTHERKIT123"))
        with self.assertRaisesRegex(AcquisitionError, "matching"):
            normalize_records(flipkart_rows(), wrong, 5, STAMP)

    def test_provider_failures_stop_without_records_or_redirects(self):
        for transport, status, requests in (
            (Transport(price_change=True), 503, 1), (Transport(start_code=402), 503, 3),
            (Transport(start_code=429), 429, 3), (Transport(start_code=307), 502, 3),
            (Transport(status="unsupported"), 422, 3), (Transport(status="failed"), 502, 3),
            (Transport(status="cancelled"), 502, 3),
        ):
            with self.subTest(status=status), self.assertRaises(AcquisitionError) as error:
                try:
                    self.collect(transport)
                finally:
                    self.assertEqual(len(transport.recorder), requests)
            self.assertEqual(error.exception.status, status)

    def test_free_allowance_check_stops_before_submission(self):
        for key, value, status in (
            ("X-Units-Remaining", "4", 429), ("X-Units-Topup", "1", 503),
            ("X-Units-Limit", "5000", 503), ("X-Units-Topup", "unknown", 503),
        ):
            transport = Transport()
            transport.quota[key] = value
            with self.subTest(key=key, value=value), self.assertRaises(AcquisitionError) as error:
                self.collect(transport)
            self.assertEqual(error.exception.status, status)
            self.assertEqual([request.method for request in transport.recorder], ["GET", "GET"])


@unittest.skipUnless(
    MONGO_URI,
    "Set REVIEWTRUST_TEST_MONGO_URI for the operator pilot API tests.",
)
class LiveEndpointTests(unittest.TestCase):
    def setUp(self):
        name = "reviewtrust_enriched_test_" + uuid4().hex
        mongo = MongoClient(MONGO_URI, serverSelectionTimeoutMS=2000)
        self.addCleanup(mongo.close)
        self.addCleanup(mongo.drop_database, name)
        self.db = mongo[name]
        self.enterContext(patch.dict(os.environ, {
            **SETTINGS, "REVIEWTRUST_MONGO_URI": MONGO_URI, "REVIEWTRUST_MONGO_DB": name,
            "REVIEWTRUST_PUBLIC_ORIGIN": ORIGIN, "REVIEWTRUST_MODEL": "",
        }))
        self.client = self.enterContext(TestClient(app))
        self.enterContext(ensure_test_bundle(app, amazon_cutoff=True))
        _, self.owner = register(self.client, "EnrichedOwner")
        _, self.other = register(self.client, "EnrichedOther")

    def start(self, url):
        return self.client.post("/api/analyze/url/live", data={"url": url}, headers=self.owner)

    def test_daily_and_monthly_reservation_limits(self):
        with patch.dict(os.environ, {"ENRICHEDNOW_DAILY_UNITS": "50"}):
            settings = EnrichedSettings.from_env()
        ledger = self.db.marketplace_budget
        instant = datetime(2040, 1, 1, tzinfo=timezone.utc)
        for _ in range(10):
            reserve_budget(ledger, settings, instant, enriched_units=5)
        with self.assertRaisesRegex(AcquisitionError, "daily"):
            reserve_budget(ledger, settings, instant, enriched_units=1)
        month = {"_id": "enrichednow:month:2040-01"}
        ledger.update_one(month, {"$set": {"reserved": 995}})
        next_day = instant + timedelta(days=1)
        reserve_budget(ledger, settings, next_day, enriched_units=5)
        with self.assertRaisesRegex(AcquisitionError, "monthly"):
            reserve_budget(ledger, settings, next_day, enriched_units=1)
        self.assertEqual(ledger.find_one(month)["reserved"], 1000)
        reserve_budget(ledger, settings, instant.replace(month=2), enriched_units=5)

    def test_switch_controls_availability_before_contact_or_reservation(self):
        with patch("backend.acquisition_jobs.EnrichedClient") as provider:
            sources = "/api/analyze/url/sources"
            for headers in (self.owner, self.other):
                advertised = self.client.get(sources, headers=headers).json()["marketplaces"]
                self.assertEqual({source["site"] for source in advertised if source["live"]},
                                 {"amazon.in", "flipkart.com", "aliexpress.com", "walmart.com", "target.com", "wayfair.com"})
            with patch.dict(os.environ, {"REVIEWTRUST_LIVE_RETRIEVAL_ENABLED": "false"}):
                self.assertTrue(all(not source["live"] for source in self.client.get(sources, headers=self.owner).json()["marketplaces"]))
                for url in (AMAZON, FLIPKART):
                    self.assertEqual(self.start(url).status_code, 503)
            with patch.dict(os.environ, {"ENRICHEDNOW_REVIEW_LIMIT": "51"}):
                self.assertEqual(self.start(AMAZON).status_code, 503)
            provider.assert_not_called()
        self.assertEqual(self.db.marketplace_jobs.count_documents({}), 0)
        self.assertEqual(self.db.marketplace_budget.count_documents({}), 0)

    def test_two_simulated_runs_reach_private_screening_and_reports(self):
        transport = Transport()
        with patch("backend.acquisition_jobs.EnrichedClient", side_effect=lambda token: EnrichedClient(
            token, transport=httpx.MockTransport(transport),
        )), patch("backend.acquisition_jobs.ApifyClient") as apify:
            ids = []
            for url, count, units in ((AMAZON, 2, 5), (FLIPKART, 1, 1)):
                response = self.start(url)
                self.assertEqual(response.status_code, 202, response.text)
                self.assertEqual(response.json()["provider"], "EnrichedNow")
                self.assertEqual(response.json()["reviewLimit"], 5 if url == AMAZON else 300)
                job = response.json()["id"]
                ids.append(job)
                endpoint = f"/api/marketplace/jobs/{job}"
                status = self.client.get(endpoint, headers=self.owner).json()
                self.assertEqual(status["stage"], "complete", status)
                self.assertEqual(status["providerUnits"], units)
                self.assertEqual(status["providerRunId"], ID)
                self.assertEqual(self.client.get(endpoint, headers=self.other).status_code, 404)
                analysis = f"/api/analyses/{job}"
                result = self.client.get(analysis, headers=self.owner).json()
                self.assertEqual(result["totalReviews"], count)
                self.assertEqual(result["screening"]["threshold"], 49)
                self.assertTrue(result["reviewAcquisition"]["partial"])
                self.assertTrue(result["analyzedReviews"][0]["sourceReview"])
                csv = self.client.get(analysis + "/report/csv", headers=self.owner)
                self.assertIn("sample_scope", csv.text)
                self.assertNotIn(BODY, csv.text)
                self.assertNotIn(TOKEN, csv.text)
                self.assertTrue(self.client.get(analysis + "/report/pdf", headers=self.owner).content.startswith(b"%PDF"))
                self.assertEqual(self.client.get(analysis, headers=self.other).status_code, 404)
                self.assertEqual(self.client.post(analysis + "/ai-summary", json={"consent": True},
                                                  headers=self.owner).status_code, 409)
            self.assertEqual(self.start(FLIPKART).status_code, 429)
            options = self.client.get("/api/analyses/comparison/options", headers=self.owner).json()
            self.assertEqual({item["id"] for item in options["entries"]}, set(ids))
            self.assertTrue(all(item["reviewAcquisition"]["sampleScope"] for item in options["entries"]))
            for fmt, expected in (("csv", b"Marketplace sample scope"), ("pdf", b"%PDF")):
                report = self.client.get("/api/analyses/comparison/report", params={
                    "left": ids[0], "right": ids[1], "format_name": fmt,
                }, headers=self.owner)
                self.assertEqual(report.status_code, 200)
                self.assertIn(expected, report.content)
                self.assertNotIn(BODY.encode(), report.content)
            self.assertEqual(len([req for req in transport.recorder if req.method == "POST"]), 2)
            apify.assert_not_called()
