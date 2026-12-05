"""Apify contract tests use a mock HTTP transport. API tests use real MongoDB and inference."""

import json
import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Event
from unittest.mock import patch
from uuid import uuid4

import httpx
from fastapi.testclient import TestClient
from pymongo import MongoClient

from backend.acquisition_jobs import reserve_budget
from backend.apify_reviews import (
    AcquisitionError, ApifyClient, ApifySettings, PILOT_AMAZON_ACTOR_ID, choose_provider, local_pilot_enabled, normalize_reviews,
)
from backend.intake import normalize_marketplace_url
from backend.main import app
from backend.tests.auth_support import ORIGIN, register

AMAZON = "https://www.amazon.in/widget/dp/B08N5WRWNW/ref=share?tag=ignore"
FLIPKART = "https://www.flipkart.com/fixture-table/p/itm12345678?pid=KIT123456789&lid=ignore"
TOKEN = "reviewtrust-test-token"
MONGO_URI = os.environ.get("REVIEWTRUST_TEST_MONGO_URI")
AMAZON_MODEL = Path(__file__).resolve().parents[1] / "artifacts" / "amazon-model.joblib"
SETTINGS = {
    "APIFY_API_TOKEN": TOKEN, "REVIEWTRUST_LIVE_RETRIEVAL_ENABLED": "true",
    "APIFY_AMAZON_TASK_ID": "", "APIFY_FLIPKART_TASK_ID": "TestFlipkartTask",
    "APIFY_REVIEW_LIMIT": "20", "APIFY_MAX_RUN_USD": ".25", "APIFY_DAILY_BUDGET_USD": ".50",
    "APIFY_RUN_TIMEOUT_SECONDS": "30", "APIFY_CACHE_TTL_SECONDS": "600",
    "APIFY_LOCAL_PILOT": "false", "APIFY_LOCAL_PILOT_SOURCE_BASIS": "", "APIFY_LOCAL_PILOT_COMPLETED_RUN_ID": "",
    "APIFY_LOCAL_PILOT_COMPLETED_ASIN": "",
    "REVIEWTRUST_LIVE_PROVIDER": "apify",
}


def dataset_rows(product_id):
    common = {"productId": product_id, "productTitle": "Integration-test listing"}
    return [
        {**common, "reviewId": "providerRowOne", "reviewText": "The stand stays in place on my desk.",
         "rating": 4, "reviewDate": "Reviewed in India on 10 January 2025", "verifiedPurchase": True,
         "helpfulVotes": 3, "productRating": 4.2, "totalReviews": 120},
        {**common, "reviewId": "providerRowTwo", "reviewText": "The centre screw loosened after a week.",
         "rating": 2, "reviewDate": "invalid", "reviewerName": "Fixture name"},
        {**common, "reviewId": "providerRowTwo", "reviewText": "The centre screw loosened after a week.", "rating": 2},
        {"productId": "DIFFERENT123", "reviewId": "otherProduct", "reviewText": "Wrong product.", "rating": 5},
    ]


class FakeTransport:
    def __init__(self, *, start_code=201, end="SUCCEEDED", summary=None, running=True):
        self.start_code = start_code
        self.end = end
        self.summary = summary
        self.running = running
        self.requests = []
        self.product_id = "B08N5WRWNW"

    def __call__(self, request):
        self.requests.append(request)
        path = request.url.path
        if path.endswith("/runs"):
            if self.start_code == 307:
                return httpx.Response(307, headers={"Location": "https://outside.invalid/secret"})
            if self.start_code != 201:
                return httpx.Response(self.start_code)
            data = json.loads(request.content)
            if "productId" in data:
                self.product_id = data["productId"]
            else:
                self.product_id = data["productUrls"][0].rsplit("/", 1)[1]
            return self.run("RUNNING" if self.running else self.end, 201)
        if path.endswith("/abort"):
            return self.run("ABORTING")
        if path.endswith("/TestRun0001"):
            if self.end == "poll-timeout":
                raise httpx.ReadTimeout("mock timeout", request=request)
            return self.run(self.end)
        if path.endswith("/OUTPUT_SUMMARY"):
            return httpx.Response(200, json=self.summary if self.summary is not None else {
                "status": "SUCCEEDED", "itemsStored": len(dataset_rows(self.product_id)), "isPartial": False,
            })
        if path.endswith("/items"):
            return httpx.Response(200, json=dataset_rows(self.product_id))
        raise AssertionError(path)

    @staticmethod
    def run(status, code=200):
        return httpx.Response(code, json={"data": {
            "id": "TestRun0001", "status": status, "defaultDatasetId": "TestDataset01",
            "defaultKeyValueStoreId": "TestStore01", "usageTotalUsd": 0.0123,
        }})


class CompletedRunTransport:
    def __init__(self):
        self.paths = []

    def __call__(self, request):
        assert request.method == "GET", request.method
        path = request.url.path
        self.paths.append(path)
        if path.endswith("/TestRun0001"):
            data = FakeTransport.run("SUCCEEDED").json()["data"]
            return httpx.Response(200, json={"data": {
                **data, "actId": PILOT_AMAZON_ACTOR_ID, "buildNumber": "0.1.16",
                "finishedAt": "2026-02-12T11:10:04Z",
            }})
        if path.endswith("/INPUT"):
            return httpx.Response(200, json={"productUrls": [AMAZON], "maxReviewsPerProduct": 10})
        if path.endswith("/OUTPUT_SUMMARY"):
            return httpx.Response(200, json={
                "status": "SUCCEEDED", "dataStatus": "COMPLETE", "successfulItems": 2,
                "directTransport": True, "usedProxy": False, "requestErrorCount": 0, "blockedCount": 0,
            })
        if path.endswith("/datasets/TestDataset01"):
            return httpx.Response(200, json={"data": {
                "id": "TestDataset01", "actRunId": "TestRun0001", "actId": PILOT_AMAZON_ACTOR_ID, "cleanItemCount": 2,
            }})
        if path.endswith("/items"):
            fields = request.url.params["fields"].split(",")
            assert request.url.params["limit"] == "5"
            assert "reviewText" in fields and "reviewerName" not in fields and "reviewerProfileUrl" not in fields
            return httpx.Response(200, json=[
                {**dataset_rows("B08N5WRWNW")[0], "reviewDate": "Unrecognized displayed date",
                 "reviewDateIso": "2025-01-10", "reviewDatePrecision": "day",
                 "reviewerName": "Private reviewer name", "reviewerProfileUrl": "https://www.amazon.in/gp/profile/amzn1.account.Fixture",
                 "reviewerIdentityRedacted": False},
                {**dataset_rows("B08N5WRWNW")[1], "reviewDateIso": "2025-01-01", "reviewDatePrecision": "month",
                 "reviewText": "この製品は毎日使用しています。", "locale": "en-IN"},
            ])
        raise AssertionError(path)


class NativeActorTests(unittest.TestCase):
    def test_meesho_and_nykaa_use_individual_rows_and_reject_other_variants(self):
        with patch.dict(os.environ, {**SETTINGS, "APIFY_MEESHO_TASK_ID": "FixtureMeeshoTask",
                                      "APIFY_NYKAA_TASK_ID": "FixtureNykaaTask"}):
            settings = ApifySettings.from_env()
        meesho = normalize_marketplace_url("https://www.meesho.com/example/p/1a2b3c?tracking=1")
        plan = choose_provider(settings, meesho)
        self.assertEqual(plan.actor_input["productUrls"], [meesho.url])
        self.assertFalse(plan.actor_input["proxyConfiguration"]["useApifyProxy"])
        sample = {"productId": "1a2b3c", "productUrl": meesho.url, "reviewId": 44,
                  "rating": 4, "comment": "Fixture review.", "authorName": "Fixture display name"}
        records, _, _ = normalize_reviews([sample, sample], meesho, plan.limit)
        self.assertEqual(len(records), 1)
        self.assertIsNone(records[0].reviewer_id)

        nykaa = normalize_marketplace_url("https://www.nykaa.com/example/p/1234567?skuId=7654321")
        plan = choose_provider(settings, nykaa)
        self.assertEqual(plan.actor_input["startUrls"], [{"url": nykaa.url}])
        self.assertTrue(plan.actor_input["includeReviews"])
        sample = {"type": "review", "productId": "1234567", "productUrl": nykaa.url.split("?")[0],
                  "shadeId": "7654321", "reviewId": "five", "rating": 5, "text": "Fixture review."}
        records, _, _ = normalize_reviews(
            [{**sample, "type": "product"}, {**sample, "shadeId": "1111111"}, sample], nykaa, plan.limit,
        )
        self.assertEqual([(r.rating, r.product_id) for r in records], [(5, "1234567:7654321")])

    def test_native_task_rejects_the_wrong_actor_before_start(self):
        with patch.dict(os.environ, {**SETTINGS, "APIFY_MEESHO_TASK_ID": "FixtureMeeshoTask"}):
            settings = ApifySettings.from_env()
        plan = choose_provider(settings, normalize_marketplace_url("https://www.meesho.com/example/p/1a2b3c"))
        methods = []

        def transport(request):
            methods.append(request.method)
            return httpx.Response(200, json={"data": {"actId": "WrongActor"}})

        client = ApifyClient(TOKEN, transport=httpx.MockTransport(transport))
        self.addCleanup(client.close)
        with self.assertRaisesRegex(AcquisitionError, "different review Actor"):
            client.collect(plan, settings, lambda *args, **kwargs: None)
        self.assertEqual(methods, ["GET"])


class ProviderTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, SETTINGS))
        self.settings = ApifySettings.from_env()
        self.amazon = normalize_marketplace_url(AMAZON)
        self.plan = choose_provider(self.settings, self.amazon)

    def collect(self, transport, updates=None):
        provider = ApifyClient(TOKEN, transport=httpx.MockTransport(transport))
        self.addCleanup(provider.close)
        if updates is None:
            updates = []
        with patch("backend.apify_reviews.time.sleep"):
            return provider.collect(self.plan, self.settings, lambda stage, **kwargs: updates.append(stage))

    def test_canonicalization_and_provider_plans(self):
        self.assertEqual(self.amazon.url, "https://www.amazon.in/dp/B08N5WRWNW")
        flipkart = normalize_marketplace_url(FLIPKART)
        self.assertEqual(flipkart.url, "https://www.flipkart.com/fixture-table/p/itm12345678?pid=KIT123456789")
        plan = choose_provider(self.settings, flipkart)
        self.assertEqual(plan.endpoint, "actor-tasks/TestFlipkartTask/runs")
        self.assertEqual(plan.actor_input["maxReviews"], 5)
        with patch.dict(os.environ, {"APIFY_REVIEW_LIMIT": "100", "APIFY_FLIPKART_TASK_ID": ""}):
            production = ApifySettings.from_env()
            self.assertEqual(choose_provider(production, self.amazon).limit, 5)
            with self.assertRaisesRegex(AcquisitionError, "APIFY_FLIPKART_TASK_ID"):
                choose_provider(production, flipkart)
        with self.assertRaisesRegex(AcquisitionError, "unavailable"):
            choose_provider(self.settings, normalize_marketplace_url("https://www.amazon.com/dp/B08N5WRWNW"))
        for url in (AMAZON.replace("www.amazon.in", "www.amazon.in.attacker.org"),
                    AMAZON.replace("www.amazon.in", "www.amazon.in@attacker.org"),
                    AMAZON.replace("www.amazon.in", "www.amazon.in:443"),
                    FLIPKART + "&pid=KIT987654321", "https://amzn.in/short"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                normalize_marketplace_url(url)

    def test_myntra_uses_configured_review_task_and_validates_style_id(self):
        url = "https://www.myntra.com/tops/brand/product/27950524/buy?tracking=1"
        product = normalize_marketplace_url(url)
        self.assertEqual(product.product_id, "27950524")
        self.assertNotIn("tracking", product.url)
        with patch.dict(os.environ, {**SETTINGS, "APIFY_MYNTRA_TASK_ID": "TestMyntraTask"}):
            plan = choose_provider(ApifySettings.from_env(), product)
        self.assertEqual(plan.endpoint, "actor-tasks/TestMyntraTask/runs")
        self.assertEqual(plan.actor_input["productId"], product.product_id)
        reviews, _, _ = normalize_reviews([
            {"productId": product.product_id, "reviewId": "m1", "reviewText": "Well made and comfortable.", "rating": 4},
            {"productId": "27950525", "reviewId": "m2", "reviewText": "Text for a different style.", "rating": 5},
        ], product, plan.limit)
        self.assertEqual(len(reviews), 1)

    def test_actor_contract_caps_provenance_and_normalization(self):
        transport = FakeTransport()
        updates = []
        rows, provenance = self.collect(transport, updates)
        requests = transport.requests
        self.assertEqual(updates, ["starting", "running", "retrieving"])
        self.assertTrue(all(req.url.host == "api.apify.com" and req.url.scheme == "https" for req in requests))
        self.assertTrue(all(req.headers["Authorization"] == f"Bearer {TOKEN}" for req in requests))
        self.assertTrue(all(TOKEN not in str(req.url) for req in requests))
        self.assertEqual(requests[0].url.params["maxTotalChargeUsd"], "0.25")
        self.assertEqual(requests[0].url.params["timeout"], "30")
        self.assertEqual(requests[0].url.params["build"], "1.1.9")
        self.assertEqual(requests[0].url.params["forcePermissionLevel"], "LIMITED_PERMISSIONS")
        self.assertEqual(requests[0].url.params["restartOnError"], "false")
        options = json.loads(requests[0].content)
        self.assertEqual(options["maxReviewsPerProduct"], 5)
        self.assertFalse(options["proxyConfiguration"]["useApifyProxy"])
        self.assertEqual(requests[-1].url.params["limit"], "5")
        self.assertAlmostEqual(provenance["providerCostUsd"], 0.0123)
        records, title, listing = normalize_reviews(rows, self.amazon, 20)
        self.assertEqual(len(records), 2)
        self.assertEqual(title, "Integration-test listing")
        self.assertEqual(listing, {"listingRating": 4.2, "listingReviewCount": 120})
        self.assertEqual(records[0].review_date.isoformat(), "2025-01-10")
        self.assertEqual(records[0].helpful_votes, 3)
        self.assertIs(records[0].verified_purchase, True)
        self.assertIsNone(records[1].review_date)
        self.assertIsNone(records[1].verified_purchase)
        self.assertIsNone(records[1].reviewer_id)

    def test_pilot_plan_does_not_enable_production(self):
        with patch.dict(os.environ, {"APIFY_LOCAL_PILOT": "true"}):
            self.assertTrue(local_pilot_enabled(ORIGIN, "127.0.0.1"))
            self.assertTrue(local_pilot_enabled("http://[::1]:3000", "::1"))
            self.assertFalse(local_pilot_enabled("https://reviewtrust.example", "127.0.0.1"))
            self.assertFalse(local_pilot_enabled(ORIGIN, "192.0.2.1"))
            ordinary = choose_provider(ApifySettings.from_env(), self.amazon)
            self.assertNotEqual(ordinary.build, "0.1.16")
            pilot = ApifySettings.from_env(local_pilot=True)
            plan = choose_provider(pilot, self.amazon)
            self.assertEqual((pilot.run_budget, pilot.daily_budget, pilot.cache_seconds), (100_000, 100_000, 0))
            self.assertEqual(plan.endpoint, "actors/w3crawler~amazon-reviews-scraper/runs")
            self.assertEqual(plan.build, "0.1.16")
            self.assertEqual(plan.actor_input["maxPages"], 1)
            self.assertEqual(plan.actor_input["productUrls"], [self.amazon.url])
            self.assertEqual((plan.limit, plan.actor_input["maxReviewsPerProduct"]), (5, 5))
            self.assertFalse(plan.actor_input["proxyConfiguration"]["useApifyProxy"])
            self.assertIs(plan.actor_input["redactReviewerIdentity"], True)
            with self.assertRaisesRegex(AcquisitionError, "No permitted public Flipkart Actor"):
                choose_provider(pilot, normalize_marketplace_url(FLIPKART))

    def test_pilot_will_not_fetch_outputs_without_a_confirmed_capped_run_cost(self):
        settings = ApifySettings.from_env(local_pilot=True)
        plan = choose_provider(settings, self.amazon)
        for cost in (None, .091):
            with self.subTest(cost=cost):
                def transport(request):
                    self.assertEqual(request.method, "POST")
                    self.assertTrue(request.url.path.endswith("/runs"))
                    self.assertEqual(request.url.params["maxTotalChargeUsd"], "0.09")
                    return httpx.Response(201, json={"data": {
                        "id": "TestRun0001", "status": "SUCCEEDED", "usageTotalUsd": cost,
                    }})

                provider = ApifyClient(TOKEN, transport=httpx.MockTransport(transport))
                try:
                    with self.assertRaisesRegex(AcquisitionError, "No output was fetched"):
                        provider.collect(plan, settings, lambda *args, **kwargs: None)
                finally:
                    provider.close()

    def test_listing_images_accept_only_marketplace_https_image_hosts(self):
        rows = dataset_rows(self.amazon.product_id)
        rows[0]["productImageUrl"] = "https://m.media-amazon.com@other.example/image.jpg"
        rows[1]["productImage"] = "https://m.media-amazon.com/images/I/test.jpg"
        _, _, listing = normalize_reviews(rows, self.amazon, 20)
        self.assertEqual(listing["listingImageUrl"], rows[1]["productImage"])
        rows[1]["productImage"] = "https://m.media-amazon.com:443/images/I/test.jpg"
        _, _, listing = normalize_reviews(rows, self.amazon, 20)
        self.assertNotIn("listingImageUrl", listing)

    def test_normalization_rejects_bad_metadata_and_fingerprints_explicit_profiles(self):
        flipkart = normalize_marketplace_url(FLIPKART)
        self.assertEqual(normalize_reviews([{
            "productId": flipkart.item_id, "productUrl": flipkart.url, "reviewText": "Fine for work.",
            "rating": 3, "certifiedBuyer": True,
        }], flipkart, 20)[0][0].verified_purchase, True)
        base = {"productAsin": self.amazon.product_id, "reviewText": "Works with the original cable.", "rating": 5,
                "reviewerProfileUrl": "https://www.amazon.in/gp/profile/amzn1.account.EXAMPLEPROFILE"}
        records, _, _ = normalize_reviews([base, {**base, "reviewText": "  Works with the original cable.  "}],
                                           self.amazon, 20)
        self.assertEqual(len(records), 1)
        self.assertRegex(records[0].reviewer_id, r"^profile-[0-9a-f]{24}$")
        for changes in ({"rating": True}, {"rating": 2.5}, {"reviewText": " "},
                        {"reviewText": None, "reviewTitle": "Only a title"}, {"productAsin": "WRONGVALUE"}):
            with self.subTest(changes=changes), self.assertRaisesRegex(AcquisitionError, "none had usable"):
                normalize_reviews([{**base, **changes}], self.amazon, 20)

    def test_rate_limit_redirect_billing_timeout_failed_and_empty(self):
        cases = [
            ({"start_code": 429}, 429), ({"start_code": 402}, 503), ({"start_code": 307}, 502),
            ({"start_code": 403}, 502), ({"end": "poll-timeout"}, 504), ({"end": "TIMED-OUT"}, 504),
            ({"end": "FAILED"}, 502),
            ({"summary": {"status": "FAILED", "itemsStored": 0, "isPartial": False}}, 404),
            ({"summary": {"status": "SUCCEEDED", "itemsStored": 3, "isPartial": True}}, 502),
            ({"summary": {"status": "SUCCEEDED", "itemsStored": 3, "isPartial": False}}, 502),
        ]
        for parameters, status in cases:
            with self.subTest(parameters=parameters):
                transport = FakeTransport(**parameters)
                with self.assertRaises(AcquisitionError) as error:
                    self.collect(transport)
                self.assertEqual(error.exception.status, status)
                self.assertEqual(sum(req.url.path.endswith("/runs") for req in transport.requests), 1)
                self.assertEqual(sum(req.url.path.endswith("/abort") for req in transport.requests),
                                 int(parameters.get("end") == "poll-timeout"))
                self.assertFalse(any(req.url.host == "outside.invalid" for req in transport.requests))


@unittest.skipUnless(
    MONGO_URI and AMAZON_MODEL.is_file(),
    "Asset-dependent local test: install the Amazon model and set REVIEWTRUST_TEST_MONGO_URI.",
)
class LiveMarketplaceApiTests(unittest.TestCase):
    def setUp(self):
        db = "reviewtrust_test_" + uuid4().hex
        mongo = MongoClient(MONGO_URI, serverSelectionTimeoutMS=2000)
        self.addCleanup(mongo.close)
        self.addCleanup(mongo.drop_database, db)
        self.ledger = mongo[db]["marketplace_budget"]
        self.enterContext(patch.dict(os.environ, {
            **SETTINGS, "REVIEWTRUST_MONGO_URI": MONGO_URI, "REVIEWTRUST_MONGO_DB": db, "REVIEWTRUST_MODEL": "",
            "REVIEWTRUST_PUBLIC_ORIGIN": ORIGIN,
        }))
        self.client = self.enterContext(TestClient(app))
        _, self.owner = register(self.client, "Owner")
        _, self.other = register(self.client, "Other")

    def post(self, url, headers=None):
        return self.client.post("/api/analyze/url/live", headers=headers or self.owner, data={"url": url})

    def status(self, job_id, headers=None):
        return self.client.get(f"/api/marketplace/jobs/{job_id}", headers=headers or self.owner)

    def test_live_path_mongo_model_exports_cache_and_isolation(self):
        def completed(url):
            response = self.post(url)
            self.assertEqual(response.status_code, 202, response.text)
            self.assertEqual(response.json()["stage"], "queued")
            job = response.json()["id"]
            self.assertEqual(self.status(job, self.other).status_code, 404)
            self.assertEqual(self.status(job).json()["stage"], "complete")
            detail = self.client.get(f"/api/analyses/{job}", headers=self.owner)
            self.assertEqual(detail.status_code, 200, detail.text)
            self.assertNotIn(TOKEN, detail.text)
            return detail.json()

        fake = FakeTransport(running=False)
        with patch("backend.acquisition_jobs.ApifyClient", side_effect=lambda token, **options: ApifyClient(
            token, transport=httpx.MockTransport(fake), **options,
        )):
            amazon = completed(AMAZON)
            flipkart = completed(FLIPKART)
            cached = completed(AMAZON)
            blocked = self.post(AMAZON, self.other)
        self.assertEqual(blocked.status_code, 429)
        self.assertEqual(sum(req.url.path.endswith("/runs") for req in fake.requests), 2)
        self.assertTrue(cached["reviewAcquisition"]["cacheHit"])
        self.assertEqual(cached["reviewAcquisition"]["requestCostUsd"], 0)
        self.assertEqual(cached["reviewAcquisition"]["retrievedAt"], amazon["reviewAcquisition"]["retrievedAt"])
        for entry in (amazon, flipkart, cached):
            self.assertEqual(entry["totalReviews"], 2)
            self.assertEqual(entry["modelName"], "Logistic Regression")
            self.assertEqual(entry["screening"]["threshold"], 49)
            self.assertEqual(entry["reviewAcquisition"]["retrievedCount"], 2)
            self.assertEqual(entry["reviewAcquisition"]["providerRows"], 4)
            self.assertEqual(entry["provenance"].split(" · ")[0], "Apify")
            self.assertIn("heuristicCoverage", entry["analyzedReviews"][0])
        analysis = f"/api/analyses/{amazon['id']}"
        csv = self.client.get(f"{analysis}/report/csv", headers=self.owner)
        self.assertIn("codingfrontend/amazon-reviews-scraper", csv.text)
        self.assertTrue(self.client.get(f"{analysis}/report/pdf", headers=self.owner).content.startswith(b"%PDF-"))
        self.assertEqual(len(self.client.get("/api/analyses", headers=self.owner).json()["entries"]), 3)
        self.assertEqual(self.client.get("/api/analyses", headers=self.other).json()["entries"], [])
        self.assertEqual(self.client.delete(analysis, headers=self.owner).json(), {"deleted": 1})
        self.assertEqual(self.status(amazon["id"]).status_code, 404)

    def test_failure_saves_no_analysis_and_does_not_fall_back(self):
        invalid = self.post("https://example.org/dp/B08N5WRWNW")
        self.assertEqual(invalid.status_code, 422)
        with patch.dict(os.environ, {"APIFY_API_TOKEN": ""}):
            self.assertEqual(self.post(AMAZON).status_code, 503)
        with patch.dict(os.environ, {"APIFY_FLIPKART_TASK_ID": ""}):
            self.assertIn("APIFY_FLIPKART_TASK_ID", self.post(FLIPKART).json()["detail"])
        with patch("backend.acquisition_jobs.ApifyClient", side_effect=lambda token, **options: ApifyClient(
            token, transport=httpx.MockTransport(FakeTransport(start_code=429)), **options,
        )), patch("backend.main.load_snapshot") as snapshot:
            job = self.post(AMAZON).json()["id"]
            self.assertEqual(self.status(job).json()["errorStatus"], 429)
            snapshot.assert_not_called()
        self.assertEqual(self.status(job).json()["stage"], "failed")
        self.assertEqual(self.client.get(f"/api/analyses/{job}", headers=self.owner).status_code, 404)

    def test_loopback_pilot_checks_billing_before_start_and_reuses_private_screening(self):
        summary = {"status": "SUCCEEDED", "dataStatus": "COMPLETE", "successfulItems": 4,
                   "directTransport": True, "usedProxy": False, "requestErrorCount": 0, "blockedCount": 0}
        fake = FakeTransport(running=False, summary=summary)
        pricing_model = "PRICE_PER_DATASET_ITEM"

        def transport(request):
            if request.url.path.endswith("/w3crawler~amazon-reviews-scraper"):
                return httpx.Response(200, json={"data": {"pricingInfos": [{
                    "pricingModel": pricing_model, "isPPEPlatformUsagePaidByUser": True,
                }]}})
            response = fake(request)
            if request.url.path.endswith("/items"):
                rows = response.json()
                for row in rows:
                    row["productAsin"] = row.pop("productId")
                    row["productRating"] = "4.2 out of 5"
                    row["productRatingValue"] = 4.2
                    row["reviewerIdentityRedacted"] = True
                return httpx.Response(200, json=rows)
            return response

        loopback = TestClient(app, client=("127.0.0.1", 50000))
        self.addCleanup(loopback.close)
        with patch.dict(os.environ, {
            "APIFY_LOCAL_PILOT": "true",
        }), patch("backend.acquisition_jobs.ApifyClient", side_effect=lambda token, **options: ApifyClient(
            token, transport=httpx.MockTransport(transport), **options,
        )):
            self.assertEqual(loopback.post("/api/analyze/url/live", data={"url": AMAZON}).status_code, 403)

            def run():
                response = loopback.post("/api/analyze/url/live", headers=self.owner, data={"url": AMAZON})
                self.assertEqual(response.status_code, 202, response.text)
                token = response.json()["id"]
                self.assertEqual(self.status(token, self.other).status_code, 404)
                return token, self.status(token).json()

            _, denied = run()
            self.assertEqual((denied["stage"], denied["errorStatus"]), ("failed", 503))
            self.assertIn("pay-per-event pricing", denied["detail"])
            self.assertEqual(fake.requests, [])
            self.assertEqual(self.ledger.count_documents({}), 0)

            pricing_model = "PAY_PER_EVENT"
            _, missing_basis = run()
            self.assertIn("APIFY_LOCAL_PILOT_SOURCE_BASIS", missing_basis["detail"])
            self.assertEqual(fake.requests, [])
            self.assertEqual(self.ledger.count_documents({}), 0)
            basis = "Private test authorization reference"
            with patch.dict(os.environ, {"APIFY_LOCAL_PILOT_SOURCE_BASIS": basis}):
                token, complete = run()
                _, capped = run()
            self.assertEqual((complete["stage"], complete["providerRunId"]), ("complete", "TestRun0001"))
            self.assertNotIn(basis, json.dumps(complete))
            self.assertEqual(complete["providerCostUsd"], .0123)
            self.assertEqual(fake.requests[0].url.params["maxTotalChargeUsd"], "0.09")
            result = self.client.get(f"/api/analyses/{token}", headers=self.owner).json()
            self.assertEqual(result["screening"]["threshold"], 49)
            self.assertEqual(result["reviewAcquisition"]["retrievedCount"], 2)
            self.assertEqual(result["reviewAcquisition"]["listingRating"], 4.2)
            self.assertIn("Local Apify pilot", result["reviewAcquisition"]["sampleScope"])
            self.assertNotIn("cacheKey", result["reviewAcquisition"])
            self.assertEqual(capped["errorStatus"], 429)
            self.assertEqual(sum(req.url.path.endswith("/runs") for req in fake.requests), 1)

    def test_completed_pilot_is_read_only_matches_the_url_and_preserves_provenance(self):
        loopback = TestClient(app, client=("127.0.0.1", 50000))
        self.addCleanup(loopback.close)
        provider = CompletedRunTransport()
        with patch.dict(os.environ, {
            "APIFY_LOCAL_PILOT": "true",
            "APIFY_LOCAL_PILOT_COMPLETED_RUN_ID": "TestRun0001",
        }), patch("backend.acquisition_jobs.ApifyClient", side_effect=lambda token, **options: ApifyClient(
            token, transport=httpx.MockTransport(provider), **options,
        )):
            def run(url):
                response = loopback.post("/api/analyze/url/live", headers=self.owner, data={"url": url})
                self.assertEqual(response.status_code, 202, response.text)
                return response.json()["id"]

            denied = run(AMAZON)
            self.assertIn("APIFY_LOCAL_PILOT_SOURCE_BASIS", self.status(denied).json()["detail"])
            self.assertEqual(provider.paths, [])
            with patch.dict(os.environ, {"APIFY_LOCAL_PILOT_SOURCE_BASIS": "Private test basis"}):
                mismatch = run("https://www.amazon.in/dp/B0DG4WXBCF")
                self.assertEqual(self.status(mismatch).json()["errorStatus"], 422)
                self.assertEqual(len(provider.paths), 2)
                job = run(AMAZON)
                self.assertEqual(self.status(job).json()["stage"], "complete")
                provider_calls = len(provider.paths)
                reused = run("https://www.amazon.in/dp/B08N5WRWNW?th=1")
                self.assertEqual(len(provider.paths), provider_calls)
                cached = self.client.get(f"/api/analyses/{reused}", headers=self.owner).json()["reviewAcquisition"]
                self.assertTrue(cached["cacheHit"])
                self.assertEqual(cached["requestCostUsd"], 0)
        path = f"/api/analyses/{job}"
        self.assertEqual(self.client.get(path, headers=self.other).status_code, 404)
        response = self.client.get(path, headers=self.owner)
        result = response.json()
        self.assertEqual(result["screening"]["threshold"], 49)
        self.assertEqual(result["analyzedReviews"][0]["review_date"], "2025-01-10")
        self.assertNotIn("Private reviewer name", response.text)
        self.assertNotIn("amzn1.account", response.text)
        self.assertIsNone(result["analyzedReviews"][0].get("reviewer_id"))
        self.assertEqual(len(result["unassessedReviews"]), 1)
        self.assertIsNone(result["unassessedReviews"][0].get("review_date"))
        self.assertEqual(self.ledger.find_one()["reserved"], 20_000)
        acquisition = result["reviewAcquisition"]
        self.assertEqual(acquisition["acquisitionMode"], "completed-run")
        self.assertEqual(acquisition["providerFinishedAt"], "2026-02-12T11:10:04+00:00")
        self.assertFalse(acquisition["cacheHit"])
        csv = self.client.get(f"{path}/report/csv", headers=self.owner).text
        self.assertIn("original_collection_finished_at", csv)
        self.assertEqual(csv.count("completed-run"), 2)
        self.assertTrue(self.client.get(f"{path}/report/pdf", headers=self.owner).content.startswith(b"%PDF-"))

    def test_concurrent_variants_share_one_job_and_reservation(self):
        started, release = Event(), Event()
        fake = FakeTransport(running=False)

        def transport(request):
            if request.url.path.endswith("/runs"):
                started.set()
                if not release.wait(timeout=10):
                    raise AssertionError("Duplicate submission did not finish")
            return fake(request)

        with patch("backend.acquisition_jobs.ApifyClient", side_effect=lambda token, **opts: ApifyClient(
            token, transport=httpx.MockTransport(transport), **opts,
        )), ThreadPoolExecutor(max_workers=2) as pool:
            first = pool.submit(self.post, AMAZON)
            try:
                self.assertTrue(started.wait(timeout=10))
                other = self.post("https://amazon.in/gp/product/B08N5WRWNW?tag=test")
                self.assertEqual(other.status_code, 202)
            finally:
                release.set()
            original = first.result()
        self.assertEqual(original.json()["id"], other.json()["id"])
        self.assertEqual(self.ledger.find_one()["reserved"], 250_000)
        self.assertEqual(sum(request.url.path.endswith("/runs") for request in fake.requests), 1)

    def test_uncertain_paid_start_is_not_submitted_again(self):
        requests = []

        def transport(request):
            requests.append(request)
            if "B0DG4WXBCF" in request.content.decode():
                return httpx.Response(201, json={})
            raise httpx.ReadTimeout("Test interruption after submission", request=request)

        with patch.dict(os.environ, {"APIFY_DAILY_BUDGET_USD": ".50"}), patch(
            "backend.acquisition_jobs.ApifyClient", side_effect=lambda token, **opts: ApifyClient(
            token, transport=httpx.MockTransport(transport), **opts,
            )
        ):
            for url, error_status in ((AMAZON, 504), ("https://www.amazon.in/dp/B0DG4WXBCF", 502)):
                response = self.post(url)
                self.assertEqual(response.status_code, 202, response.text)
                first = response.json()["id"]
                self.assertEqual(self.status(first).json()["errorStatus"], error_status)
                self.assertEqual(first, self.post(url).json()["id"])
        self.assertEqual(self.ledger.find_one()["reserved"], 500_000)
        self.assertEqual(len(requests), 2)

    def test_budget_is_atomic_under_concurrent_requests(self):
        config = ApifySettings.from_env()

        def reserve(_):
            try:
                reserve_budget(self.ledger, config)
                return True
            except AcquisitionError:
                return False

        with ThreadPoolExecutor(max_workers=8) as pool:
            self.assertEqual(sum(pool.map(reserve, range(12))), 2)


if __name__ == "__main__":
    unittest.main()
