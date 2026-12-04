"""Regression tests for acquisition job exception safety, reconciliation, and cancellation."""

import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from unittest.mock import patch
from uuid import uuid4

import httpx
from fastapi.testclient import TestClient
from pymongo import MongoClient

from backend.apify_reviews import ApifyClient
from backend.enrichednow_reviews import EnrichedClient
from backend.main import app
from backend.tests.auth_support import ORIGIN, ensure_test_bundle, register
from backend.tests.test_enrichednow_reviews import ID as ENRICHED_RUN_ID, SETTINGS as ENRICHED_SETTINGS, Transport as EnrichedTransport
from backend.tests.test_live_marketplace import AMAZON, FLIPKART, SETTINGS as APIFY_SETTINGS, FakeTransport

MONGO_URI = os.environ.get("REVIEWTRUST_TEST_MONGO_URI")


@unittest.skipUnless(MONGO_URI, "Set REVIEWTRUST_TEST_MONGO_URI for MongoDB job safety regressions.")
class AcquisitionJobSafetyTests(unittest.TestCase):
    def setUp(self):
        name = "reviewtrust_jobs_" + uuid4().hex
        mongo = MongoClient(MONGO_URI, serverSelectionTimeoutMS=2000)
        mongo.admin.command("ping")
        self.addCleanup(mongo.close)
        self.addCleanup(mongo.drop_database, name)
        self.db = mongo[name]
        self.enterContext(patch.dict(os.environ, {
            **APIFY_SETTINGS,
            "REVIEWTRUST_MONGO_URI": MONGO_URI,
            "REVIEWTRUST_MONGO_DB": name,
            "REVIEWTRUST_PUBLIC_ORIGIN": ORIGIN,
        }))
        self.client = self.enterContext(TestClient(app))
        self.enterContext(ensure_test_bundle(app, amazon_cutoff=True))
        user, self.owner = register(self.client, "JobOwner")
        self.operator_id = user["id"]

    def start(self, url=AMAZON):
        return self.client.post("/api/analyze/url/live", headers=self.owner, data={"url": url})

    def status(self, job_id):
        return self.client.get(f"/api/marketplace/jobs/{job_id}", headers=self.owner)

    def test_apify_unexpected_exception_after_paid_start_preserves_reconciliation_and_lock(self):
        fake = FakeTransport(running=False)
        with patch("backend.acquisition_jobs.ApifyClient", side_effect=lambda token, **opts: ApifyClient(
            token, transport=httpx.MockTransport(fake), **opts,
        )), patch("backend.acquisition_jobs.analyze_multilingual", side_effect=RuntimeError("Simulated pipeline crash")):
            first = self.start(AMAZON)
            self.assertEqual(first.status_code, 202, first.text)
            job_id = first.json()["id"]
            status = self.status(job_id).json()
            self.assertEqual(status["stage"], "failed")
            self.assertEqual(status["errorStatus"], 503)
            self.assertTrue(status["reconciliationRequired"])
            self.assertEqual(status["providerRunId"], "TestRun0001")
            self.assertEqual(status["providerStatus"], "SUCCEEDED")
            self.assertAlmostEqual(status["providerCostUsd"], 0.0123)
            self.assertIn("provider run history", status["detail"])

            job_doc = self.db.marketplace_jobs.find_one({"_id": job_id})
            self.assertTrue(job_doc["active"])
            self.assertTrue(job_doc["paidStarted"])
            self.assertEqual(self.db.analyses.count_documents({}), 0)

            retry = self.start(AMAZON)
            self.assertEqual(retry.status_code, 202)
            self.assertEqual(retry.json()["id"], job_id)
            self.assertEqual(sum(req.url.path.endswith("/runs") for req in fake.requests), 1)

    def test_enrichednow_preflight_vs_paid_exception_and_ambiguous_start(self):
        with patch.dict(os.environ, {
            **ENRICHED_SETTINGS, "ENRICHEDNOW_DAILY_UNITS": "10",
            "ENRICHEDNOW_PILOT_ACCOUNT_IDS": self.operator_id,
            "ENRICHEDNOW_PILOT_PRODUCT_URLS": f"{AMAZON},{FLIPKART}",
        }):
            # Non-billable preflight failure releases active lock so operator can retry after fix.
            preflight_fail = EnrichedTransport(price_change=True)
            with patch("backend.acquisition_jobs.EnrichedClient", side_effect=lambda token: EnrichedClient(
                token, transport=httpx.MockTransport(preflight_fail),
            )):
                first = self.start(FLIPKART)
                self.assertEqual(first.status_code, 202)
                first_id = first.json()["id"]
                status = self.status(first_id).json()
                self.assertEqual((status["stage"], status["errorStatus"]), ("failed", 503))
                self.assertIsNone(self.db.marketplace_jobs.find_one({"_id": first_id}).get("active"))
                self.assertFalse(self.db.marketplace_jobs.find_one({"_id": first_id})["paidStarted"])

            # Unexpected exception after paid EnrichedNow run preserves reconciliation and blocks duplicate charge.
            paid_transport = EnrichedTransport(status="ok")
            with patch("backend.acquisition_jobs.EnrichedClient", side_effect=lambda token: EnrichedClient(
                token, transport=httpx.MockTransport(paid_transport),
            )), patch("backend.acquisition_jobs.normalize_records", side_effect=RuntimeError("Unexpected parse crash")):
                second = self.start(FLIPKART)
                self.assertEqual(second.status_code, 202)
                second_id = second.json()["id"]
                self.assertNotEqual(second_id, first_id)
                status = self.status(second_id).json()
                self.assertEqual(status["stage"], "failed")
                self.assertEqual(status["errorStatus"], 503)
                self.assertTrue(status["reconciliationRequired"])
                self.assertEqual(status["providerRunId"], ENRICHED_RUN_ID)
                self.assertEqual(status["providerUnits"], 1)
                self.assertTrue(self.db.marketplace_jobs.find_one({"_id": second_id})["active"])

                duplicate = self.start(FLIPKART)
                self.assertEqual(duplicate.json()["id"], second_id)
                self.assertEqual(sum(req.method == "POST" for req in paid_transport.recorder), 1)

            # Ambiguous HTTP 502 on POST /runs retains lock without creating a duplicate run.
            ambiguous = EnrichedTransport(start_code=502)
            with patch("backend.acquisition_jobs.EnrichedClient", side_effect=lambda token: EnrichedClient(
                token, transport=httpx.MockTransport(ambiguous),
            )):
                third = self.start(AMAZON)
                third_id = third.json()["id"]
                status = self.status(third_id).json()
                self.assertEqual((status["stage"], status["errorStatus"]), ("failed", 502))
                self.assertTrue(status["reconciliationRequired"])
                self.assertEqual(self.start(AMAZON).json()["id"], third_id)
                self.assertEqual(sum(req.method == "POST" for req in ambiguous.recorder), 1)

    def test_clear_history_while_marketplace_job_is_running_cancels_and_prevents_reappearance(self):
        polling_entered, release_poll = Event(), Event()
        fake = FakeTransport(running=True)

        def transport(request):
            if request.url.path.endswith("/TestRun0001") and request.method == "GET":
                polling_entered.set()
                release_poll.wait(5)
                return fake.run("RUNNING")
            return fake(request)

        with patch("backend.acquisition_jobs.ApifyClient", side_effect=lambda token, **opts: ApifyClient(
            token, transport=httpx.MockTransport(transport), **opts,
        )), patch("backend.apify_reviews.time.sleep"), ThreadPoolExecutor(max_workers=1) as pool:
            pending = pool.submit(self.start, AMAZON)
            try:
                self.assertTrue(polling_entered.wait(5))
                job_doc = self.db.marketplace_jobs.find_one({"productKey": "amazon.in:B08N5WRWNW"})
                job_id = job_doc["_id"]
                cleared = self.client.delete("/api/analyses", headers=self.owner)
                self.assertEqual(cleared.status_code, 200)
                live = self.status(job_id).json()
                self.assertEqual(live["stage"], "cancelled")
                self.assertTrue(live["reconciliationRequired"])
            finally:
                release_poll.set()
            response = pending.result(5)

        self.assertEqual(response.status_code, 202)
        job_id = response.json()["id"]
        # After background worker completes unwind, result must never reappear in analyses.
        self.assertEqual(self.db.analyses.count_documents({}), 0)
        self.assertEqual(self.client.get("/api/analyses", headers=self.owner).json()["entries"], [])
        self.assertEqual(self.client.get(f"/api/analyses/{job_id}", headers=self.owner).status_code, 404)
        final_status = self.status(job_id).json()
        self.assertEqual(final_status["stage"], "cancelled")
        self.assertTrue(final_status["reconciliationRequired"])
        self.assertEqual(final_status["providerRunId"], "TestRun0001")
        self.assertTrue(any(req.url.path.endswith("/abort") for req in fake.requests))
        # Active lock remains retained because a paid provider request had started before cancellation.
        self.assertEqual(self.start(AMAZON).json()["id"], job_id)
        self.assertEqual(sum(req.url.path.endswith("/runs") for req in fake.requests), 1)

    def test_delete_or_cancel_before_paid_start_skips_provider_and_releases_lock(self):
        fake = FakeTransport(running=False)
        entered, release = Event(), Event()
        with patch("backend.acquisition_jobs.ApifyClient", side_effect=lambda token, **opts: ApifyClient(
            token, transport=httpx.MockTransport(fake), **opts,
        )):
            with patch("backend.apify_reviews.ApifyClient.preflight_pilot") as preflight:
                with patch.dict(os.environ, {
                    "APIFY_LOCAL_PILOT": "true", "APIFY_AUTHORIZED_MARKETPLACES": "",
                    "APIFY_LOCAL_PILOT_SOURCE_BASIS": "Private test basis",
                }):
                    def block_preflight(*_args, **_kwargs):
                        entered.set()
                        release.wait(5)

                    preflight.side_effect = block_preflight
                    loopback = TestClient(app, client=("127.0.0.1", 50000))
                    self.addCleanup(loopback.close)
                    with ThreadPoolExecutor(max_workers=1) as pool:
                        pending = pool.submit(loopback.post, "/api/analyze/url/live", headers=self.owner, data={"url": AMAZON})
                        try:
                            self.assertTrue(entered.wait(5))
                            job_id = self.db.marketplace_jobs.find_one({"productKey": "amazon.in:B08N5WRWNW"})["_id"]
                            deleted = self.client.delete(f"/api/analyses/{job_id}", headers=self.owner)
                            self.assertEqual(deleted.status_code, 200)
                            self.assertEqual(deleted.json(), {"deleted": 0})
                        finally:
                            release.set()
                        resp = pending.result(5)
            self.assertEqual(resp.status_code, 202)
            self.assertEqual(fake.requests, [])
            self.assertEqual(self.db.analyses.count_documents({}), 0)
            status = self.status(job_id).json()
            self.assertEqual(status["stage"], "cancelled")
            self.assertFalse(status.get("reconciliationRequired", False))
            self.assertIsNone(self.db.marketplace_jobs.find_one({"_id": job_id}).get("active"))
            # Deleting unknown/already-cancelled ID returns 404.
            self.assertEqual(self.client.delete(f"/api/analyses/{job_id}", headers=self.owner).status_code, 404)
            # Subsequent request can start cleanly because no paid request had occurred.
            second = self.start(AMAZON)
            self.assertNotEqual(second.json()["id"], job_id)
            self.assertEqual(self.status(second.json()["id"]).json()["stage"], "complete")

    def test_cancel_endpoint_and_save_race_prevent_reappearance(self):
        fake = FakeTransport(running=False)
        screening_entered, release_screening = Event(), Event()

        def slow_screening(*args, **kwargs):
            screening_entered.set()
            release_screening.wait(5)
            from backend.multilingual import analyze_multilingual as real_analyze
            return real_analyze(*args, **kwargs)

        with patch("backend.acquisition_jobs.ApifyClient", side_effect=lambda token, **opts: ApifyClient(
            token, transport=httpx.MockTransport(fake), **opts,
        )), patch("backend.acquisition_jobs.analyze_multilingual", side_effect=slow_screening), ThreadPoolExecutor(
            max_workers=1,
        ) as pool:
            pending = pool.submit(self.start, AMAZON)
            try:
                self.assertTrue(screening_entered.wait(5))
                job_id = self.db.marketplace_jobs.find_one({"productKey": "amazon.in:B08N5WRWNW"})["_id"]
                cancelled = self.client.post(f"/api/marketplace/jobs/{job_id}/cancel", headers=self.owner)
                self.assertEqual(cancelled.status_code, 200)
                self.assertEqual(cancelled.json()["stage"], "cancelled")
            finally:
                release_screening.set()
            pending.result(5)
        self.assertEqual(self.db.analyses.count_documents({}), 0)
        self.assertEqual(self.status(job_id).json()["stage"], "cancelled")


if __name__ == "__main__":
    unittest.main()
