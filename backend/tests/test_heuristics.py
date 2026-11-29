import json
import subprocess
import unittest
from pathlib import Path

from backend.heuristics import batch_signals, heuristic_score, topics

ROOT = Path(__file__).resolve().parents[2]


class HeuristicTests(unittest.TestCase):
    def test_matches_typescript_prototype_on_demo(self):
        reviews = json.loads((ROOT / "data" / "demoReviews.json").read_text())
        reference = subprocess.run(
            ["node", "--import", "tsx", "scripts/heuristicReference.mjs"],
            cwd=ROOT, input=json.dumps(reviews), text=True, capture_output=True, check=True,
        )
        expected = json.loads(reference.stdout)
        signals, timeline = batch_signals(reviews)
        for review, actual, baseline in zip(reviews, signals, expected["reviews"], strict=True):
            with self.subTest(review=review["review_id"]):
                self.assertEqual(heuristic_score(actual)[0], baseline["suspicionScore"])
                for signal, fields in baseline["signals"].items():
                    for key, value in fields.items():
                        if key == "reason":
                            continue
                        if key == "similarReviewIds":
                            value = value[:20]
                        self.assertEqual(actual[signal][key], value, f"{signal}.{key}")
        self.assertEqual(timeline, expected["timeline"])
        self.assertEqual(topics(reviews), (expected["positive"], expected["negative"]))

    def test_missing_dates_do_not_create_a_burst_or_reviewer_velocity(self):
        reviews = [
            {"review_id": str(i), "review_text": f"Sample text {i} on this unit", "rating": i + 1,
             "reviewer_id": "one"}
            for i in range(4)
        ]
        signals, timeline = batch_signals(reviews)
        self.assertEqual(timeline, [])
        self.assertTrue(all(item["temporalPattern"]["dateReviewCount"] is None for item in signals))
        self.assertTrue(all("reviewsPerDay" not in item["reviewerActivity"] for item in signals))
        self.assertTrue(all(item["reviewerActivity"]["status"] == "Normal" for item in signals))

    def test_punctuation_only_reviews_do_not_match(self):
        reviews = [{"review_id": str(i), "review_text": "...", "rating": 4} for i in range(2)]
        signals, _ = batch_signals(reviews)
        self.assertTrue(all(not item["textSimilarity"]["duplicateFlag"] for item in signals))
