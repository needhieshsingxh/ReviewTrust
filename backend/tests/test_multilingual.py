import csv
import io
import json
import os
import resource
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import BoundedSemaphore, Event
from time import monotonic, sleep
from unittest.mock import MagicMock, patch

import joblib

from backend import multilingual
from backend.languages import detect, roman_to_devanagari
from backend.reports import csv_report, pdf_report
from backend.screening import policy_for_artifact, load_study

FIXTURES = json.loads((Path(__file__).parent / "fixtures/multilingual_reviews.json").read_text(encoding="utf-8"))
BUNDLE_PATH = Path(__file__).resolve().parents[1] / "artifacts/amazon-model.joblib"
SOURCE = {"source": "Manual entry", "marketplace": "Manual Input", "product_name": "Purpose-written language fixture"}


def review(row, english=False):
    return {"review_id": row["id"], "rating": row["rating"], "review_text": row["english" if english else "review"]}


class LanguageRoutingTests(unittest.TestCase):
    def test_local_translation_timeout_retains_the_slot_until_work_exits(self):
        entered, release = Event(), Event()
        slot = BoundedSemaphore()

        def slow_load(_path):
            entered.set()
            release.wait(3)
            raise ValueError("Simulated slow initialization")

        with tempfile.TemporaryDirectory() as directory, ThreadPoolExecutor(max_workers=1) as caller:
            path = Path(directory)
            (path / "model.bin").touch()
            with patch.multiple(multilingual, LOCAL_TIMEOUT=0.2, _local_slot=slot), patch(
                "backend.multilingual.model_path", return_value=path,
            ), patch("backend.multilingual.load_model", side_effect=slow_load), patch(
                "backend.multilingual.read_cache", return_value=None,
            ):
                pending = caller.submit(multilingual.translate_reviews, [review(FIXTURES[5])],
                                        owner=None, source="Historical Amazon archive")
                try:
                    self.assertTrue(entered.wait(1))
                    assessed, unassessed, coverage = pending.result(2)
                    self.assertEqual(assessed, [])
                    self.assertEqual(coverage["unassessed"], 1)
                    self.assertNotIn("mlScore", unassessed[0])
                    self.assertFalse(slot.acquire(blocking=False))
                finally:
                    release.set()
                self.assertTrue(slot.acquire(timeout=2))
                slot.release()

    def test_warmup_primes_model_and_concurrent_callers_wait_beyond_one_second(self):
        slot = BoundedSemaphore()
        queue = BoundedSemaphore(4)
        fake_model = MagicMock()
        loads = 0

        def slow_warm_load(_path):
            nonlocal loads
            loads += 1
            sleep(0.15)
            return fake_model

        def slow_translate(batch):
            sleep(1.15)
            return {key: "The battery lasted 2 hours, but the cable does not work." for key in batch}

        fake_model.translate.side_effect = slow_translate

        with tempfile.TemporaryDirectory() as directory, ThreadPoolExecutor(max_workers=2) as pool:
            path = Path(directory)
            (path / "model.bin").touch()
            with patch.multiple(multilingual, LOCAL_TIMEOUT=5.0, _local_slot=slot, _local_queue=queue), patch(
                "backend.multilingual.model_path", return_value=path,
            ), patch("backend.multilingual.load_model", side_effect=slow_warm_load), patch(
                "backend.multilingual.read_cache", return_value=None,
            ):
                self.assertTrue(multilingual.warmup_local_translator(timeout=5.0))
                self.assertEqual(loads, 1)
                first = pool.submit(multilingual.translate_reviews, [review(FIXTURES[5])],
                                    owner=None, source="Manual entry")
                second = pool.submit(multilingual.translate_reviews, [review(FIXTURES[5])],
                                     owner=None, source="Manual entry")
                assessed_first, unassessed_first, _ = first.result(5)
                assessed_second, unassessed_second, _ = second.result(5)
                self.assertEqual(len(assessed_first), 1)
                self.assertEqual(len(assessed_second), 1)
                self.assertEqual((unassessed_first, unassessed_second), ([], []))

    def test_bounded_queue_and_translation_crash_preserve_explicit_unassessed(self):
        slot = BoundedSemaphore()
        full_queue = BoundedSemaphore(1)
        full_queue.acquire()
        fake_model = MagicMock()
        fake_model.translate.side_effect = RuntimeError("Simulated inference error")

        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            (path / "model.bin").touch()
            with patch.multiple(multilingual, _local_slot=slot, _local_queue=full_queue), patch(
                "backend.multilingual.model_path", return_value=path,
            ), patch("backend.multilingual.read_cache", return_value=None):
                assessed, unassessed, coverage = multilingual.translate_reviews(
                    [review(FIXTURES[5])], owner=None, source="Manual entry",
                )
                self.assertEqual(assessed, [])
                self.assertEqual(coverage["unassessed"], 1)
                self.assertEqual(unassessed[0]["languageProcessing"]["status"], "unassessed")

            with patch.multiple(multilingual, _local_slot=slot, _local_queue=BoundedSemaphore(2)), patch(
                "backend.multilingual.model_path", return_value=path,
            ), patch("backend.multilingual.load_model", return_value=fake_model), patch(
                "backend.multilingual.read_cache", return_value=None,
            ):
                assessed, unassessed, coverage = multilingual.translate_reviews(
                    [review(FIXTURES[5])], owner=None, source="Manual entry",
                )
                self.assertEqual(assessed, [])
                self.assertEqual(coverage["unassessed"], 1)
                self.assertEqual(unassessed[0]["languageProcessing"]["status"], "unassessed")
                self.assertNotIn("mlScore", unassessed[0])

    def test_purpose_written_language_labels(self):
        for row in FIXTURES:
            with self.subTest(row["id"]):
                self.assertEqual(detect(row["review"]), row["language"])

    def test_hinglish_keeps_technical_terms_numbers_and_negation(self):
        source = "ANC achha hai, lekin USB-C cable kaam nahi karti, 2 ghante."
        transliterated = roman_to_devanagari(source)
        self.assertIn("ANC", transliterated)
        self.assertIn("USB-C cable", transliterated)
        self.assertIn("2 घंटे", transliterated)
        self.assertIn("नहीं", transliterated)
        self.assertTrue(multilingual.valid_translation("hi-Latn", source, "ANC is good, but the USB-C cable did not work for 2 hours."))
        for invalid in (
            "ANC is good and the USB-C cable works for 2 hours.",
            "ANC is good, but the cable did not work for 2 hours.",
            "ANC is good, but the USB-C cable did not work for 3 hours.",
            "ANC अच्छा है लेकिन USB-C केबल 2 घंटे नहीं चली।",
        ):
            self.assertFalse(multilingual.valid_translation("hi-Latn", source, invalid))

    def test_fallback_requires_source_permission_and_scopes_cache(self):
        raw = [review(FIXTURES[5])]
        candidate = "The battery lasted 2 hours, but the cable does not work."
        with patch.dict(os.environ, {"GEMINI_ALLOW_TRANSLATION": "true", "GEMINI_API_KEY": "sample"}), patch(
            "backend.multilingual.local_translate", return_value={}
        ), patch("backend.multilingual.remote_translate", return_value={0: candidate}) as provider:
            multilingual.translate_reviews(raw, owner="first", source="Manual entry")
            for source in ("Marketplace URL", "Marketplace URL (Apify)", "Historical Amazon archive"):
                _, unassessed, _ = multilingual.translate_reviews(raw, owner="first", source=source, allow_external=True)
                self.assertEqual(len(unassessed), 1)
            self.assertEqual(provider.call_count, 0)
            for owner in ("first", "first", "second"):
                rows, _, _ = multilingual.translate_reviews(raw, owner=owner, source="Manual entry", allow_external=True)
                self.assertEqual(rows[0]["languageProcessing"]["provider"], "Gemini")
            self.assertEqual(provider.call_count, 2)
            multilingual.clear_translation_cache("first")
            multilingual.translate_reviews(raw, owner="first", source="Manual entry", allow_external=True)
            self.assertEqual(provider.call_count, 3)

    @unittest.skipUnless(BUNDLE_PATH.is_file(), "Asset-dependent local test: install the existing Amazon screening artifact.")
    def test_unassessed_rows_excluded_and_exported(self):
        english, unknown = (review(FIXTURES[index]) for index in (0, -1))
        bundle = joblib.load(BUNDLE_PATH)
        policy = policy_for_artifact(load_study(), BUNDLE_PATH)
        result = multilingual.analyze_multilingual([english, unknown], bundle, screening=policy, **SOURCE)
        self.assertEqual(result["screening"]["threshold"], 49)
        self.assertEqual(result["totalReviews"], 1)
        self.assertEqual(result["originalRating"], 5)
        self.assertEqual(result["languageCoverage"]["unassessed"], 1)
        self.assertNotIn("mlScore", result["unassessedReviews"][0])
        rows = list(csv.DictReader(io.StringIO(csv_report(result).decode("utf-8-sig"))))
        self.assertEqual(rows[1]["translation_status"], "unassessed")
        self.assertEqual(rows[1]["ml_score"], "")
        self.assertEqual(rows[1]["review_text"], unknown["review_text"])
        self.assertTrue(pdf_report(result).startswith(b"%PDF"))
        empty = multilingual.analyze_multilingual([unknown], bundle, screening=policy, **SOURCE)
        self.assertIsNone(empty["trustScore"])
        self.assertIsNone(empty["originalRating"])
        self.assertIsNone(empty["adjustedRating"])


def measure():
    bundle = joblib.load(BUNDLE_PATH)
    policy = policy_for_artifact(load_study(), BUNDLE_PATH)
    batch = [review(row) for row in FIXTURES]
    start = monotonic()
    actual = multilingual.analyze_multilingual(batch, bundle, owner="benchmark", screening=policy, **SOURCE)
    cold_seconds = monotonic() - start
    start = monotonic()
    repeated = multilingual.analyze_multilingual(batch, bundle, owner="benchmark", screening=policy, **SOURCE)
    cached_seconds = monotonic() - start
    reference = multilingual.analyze([review(row, True) for row in FIXTURES if row["english"]], bundle,
                                     screening=policy, **SOURCE)
    reference_by_id = {item["review_id"]: item for item in reference["analyzedReviews"]}
    rows = []
    for item in actual["analyzedReviews"]:
        standard = reference_by_id[item["review_id"]]
        rows.append({"id": item["review_id"], "language": item["languageProcessing"]["language"],
                     "translation": item.get("translatedText"), "mlScore": round(item["mlScore"], 3),
                     "englishReferenceScore": round(standard["mlScore"], 3),
                     "decisionAgrees": item["classification"] == standard["classification"]})
    return {"coverage": actual["languageCoverage"], "cold_seconds": round(cold_seconds, 3),
            "cached_seconds": round(cached_seconds, 3), "peak_rss_mib": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024),
            "unchanged_on_repeat": actual["analyzedReviews"] == repeated["analyzedReviews"], "results": rows,
            "unassessed": [item["review_id"] for item in actual["unassessedReviews"]]}


@unittest.skipUnless(os.environ.get("REVIEWTRUST_TEST_INDIC") == "1", "Asset-dependent local test: enable the pinned IndicTrans2 runtime for offline integration.")
class OfflineTranslationTests(unittest.TestCase):
    def test_real_cpu_translation_and_screening(self):
        data = measure()
        self.assertTrue(data["unchanged_on_repeat"])
        self.assertEqual(data["coverage"]["direct"], 3)
        self.assertGreaterEqual(data["coverage"]["translated"], 10, data)
        self.assertIn("unknown", data["unassessed"])
        exercised = {item["language"] for item in data["results"]}
        self.assertTrue({"hi", "hi-Latn", "bn", "ta", "te", "mr", "gu", "pa", "ml", "kn"} <= exercised, data)


if __name__ == "__main__":
    print(json.dumps(measure(), ensure_ascii=False, indent=2))
