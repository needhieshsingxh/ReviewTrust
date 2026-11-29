import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import sentimentModule from "../lib/analysis/sentiment.ts";
import similarityModule from "../lib/analysis/similarity.ts";
import mismatchModule from "../lib/analysis/mismatch.ts";
import temporalModule from "../lib/analysis/temporal.ts";
import reviewerModule from "../lib/analysis/reviewer.ts";
import lengthRepetitionModule from "../lib/analysis/lengthRepetition.ts";
import trustScoreModule from "../lib/analysis/trustScore.ts";
import analyzeReviewsModule from "../lib/analysis/analyzeReviews.ts";

const { analyzeSentiment } = sentimentModule;
const { analyzeBatchSimilarity } = similarityModule;
const { checkRatingMismatch } = mismatchModule;
const { analyzeTemporalPatterns } = temporalModule;
const { analyzeReviewerActivity } = reviewerModule;
const { analyzeLengthAndRepetition } = lengthRepetitionModule;
const { calculateReviewSuspicion, calculateProductTrustScore, calculateAdjustedRating } = trustScoreModule;
const { analyzeReviews } = analyzeReviewsModule;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const allDemoReviews = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../data/demoReviews.json"), "utf-8")
);

console.log("==================================================");
console.log("RUNNING STAGE 3.1 CALIBRATED ANALYSIS ENGINE TESTS");
console.log("==================================================\n");

// TEST A: Normal Genuine Positive Review
{
  const text = "Excellent sound quality and comfortable for long listening sessions.";
  const sentiment = analyzeSentiment(text);
  const mismatch = checkRatingMismatch(5, sentiment);
  const len = analyzeLengthAndRepetition(text);

  const signals = {
    textSimilarity: { level: "Low", score: 0.1, clusterSize: 1, duplicateFlag: false, similarReviewIds: [] },
    sentiment,
    ratingMismatch: mismatch,
    reviewLength: len,
    temporalPattern: { status: "Normal", isAnomaly: false, dateReviewCount: 1, dailyBaseline: 2 },
    reviewerActivity: { status: "Normal", totalReviewsByUser: 1, reviewsPerDay: 1, avgUserRating: 5 },
  };

  const calc = calculateReviewSuspicion(signals);
  assert.strictEqual(calc.classification, "Likely Genuine", "Normal positive review must be Likely Genuine");
  assert(calc.suspicionScore <= 39, `Suspicion score must be <= 39, got ${calc.suspicionScore}`);
  console.log(`  ✓ PASSED: 1. Normal Positive Review (Score: ${calc.suspicionScore}/100 -> ${calc.classification})`);
}

// TEST B: Exact Duplicate Reviews
{
  const duplicateReviews = [
    { review_id: "DUP_1", review_text: "Excellent battery life and great sound quality. Highly recommended.", rating: 5 },
    { review_id: "DUP_2", review_text: "Excellent battery life and great sound quality. Highly recommended.", rating: 5 },
    { review_id: "GEN_3", review_text: "The microphone quality is mediocre for calls.", rating: 3 },
  ];

  const simMap = analyzeBatchSimilarity(duplicateReviews);
  const dup1Sim = simMap.get("DUP_1");
  assert(dup1Sim.duplicateFlag === true, "Exact duplicate flag must be true");

  const sentiment = analyzeSentiment(duplicateReviews[0].review_text);
  const mismatch = checkRatingMismatch(5, sentiment);
  const len = analyzeLengthAndRepetition(duplicateReviews[0].review_text);

  const signals = {
    textSimilarity: dup1Sim,
    sentiment,
    ratingMismatch: mismatch,
    reviewLength: len,
    temporalPattern: { status: "Normal", isAnomaly: false, dateReviewCount: 1, dailyBaseline: 1 },
    reviewerActivity: { status: "Normal", totalReviewsByUser: 1 },
  };

  const calc = calculateReviewSuspicion(signals);
  assert.strictEqual(calc.classification, "Suspicious", "Exact duplicate must be classified as Suspicious");
  assert(calc.suspicionScore >= 70, `Duplicate score must be >= 70, got ${calc.suspicionScore}`);
  assert(calc.mainReasons[0].includes("nearly identical"), "Must generate clear duplicate explanation");
  console.log(`  ✓ PASSED: 2. Exact Duplicate Reviews (Score: ${calc.suspicionScore}/100 -> ${calc.classification})`);
}

// TEST C: Rating/Text Polarity Contradiction
{
  const text = "Terrible product. Stopped working after two days. Total waste of money.";
  const sentiment = analyzeSentiment(text);
  const mismatch = checkRatingMismatch(5, sentiment); // 5 stars with terrible product
  assert(mismatch.isMismatch === true, "Mismatch must be detected for 5-star with negative text");
  assert.strictEqual(mismatch.severity, "High", "Severity must be High");

  const len = analyzeLengthAndRepetition(text);
  const signals = {
    textSimilarity: { level: "Low", score: 0.05, clusterSize: 1, duplicateFlag: false, similarReviewIds: [] },
    sentiment,
    ratingMismatch: mismatch,
    reviewLength: len,
    temporalPattern: { status: "Normal", isAnomaly: false, dateReviewCount: 1, dailyBaseline: 1 },
    reviewerActivity: { status: "Normal", totalReviewsByUser: 1 },
  };

  const calc = calculateReviewSuspicion(signals);
  assert.strictEqual(calc.classification, "Suspicious", "Strong rating mismatch must be classified as Suspicious");
  assert(calc.suspicionScore >= 70, `Mismatch score must be >= 70, got ${calc.suspicionScore}`);
  assert(calc.mainReasons[0].includes("5-star rating conflicts strongly"), "Must generate clear mismatch reason");
  console.log(`  ✓ PASSED: 3. Rating-Text Contradiction (Score: ${calc.suspicionScore}/100 -> ${calc.classification})`);
}

// TEST D: Normal Genuine Negative Review
{
  const text = "The product stopped working after two days and customer support did not help.";
  const sentiment = analyzeSentiment(text);
  assert.strictEqual(sentiment.sentiment, "negative", "Sentiment must be negative");

  const mismatch = checkRatingMismatch(1, sentiment); // 1 star with negative text
  assert.strictEqual(mismatch.isMismatch, false, "1-star rating with negative text is consistent, isMismatch must be false");

  const len = analyzeLengthAndRepetition(text);
  const signals = {
    textSimilarity: { level: "Low", score: 0.1, clusterSize: 1, duplicateFlag: false, similarReviewIds: [] },
    sentiment,
    ratingMismatch: mismatch,
    reviewLength: len,
    temporalPattern: { status: "Normal", isAnomaly: false, dateReviewCount: 1, dailyBaseline: 2 },
    reviewerActivity: { status: "Normal", totalReviewsByUser: 1 },
  };

  const calc = calculateReviewSuspicion(signals);
  assert.strictEqual(calc.classification, "Likely Genuine", "Normal negative review must NOT be flagged as suspicious");
  assert(calc.suspicionScore <= 39, `Suspicion score must be <= 39, got ${calc.suspicionScore}`);
  console.log(`  ✓ PASSED: 4. Normal Negative Review (Score: ${calc.suspicionScore}/100 -> ${calc.classification})`);
}

// TEST E: Reviewer Activity Anomaly
{
  const reviewerBatch = [
    { review_id: "R1", reviewer_id: "BOT_USER", rating: 5, review_text: "Great item." },
    { review_id: "R2", reviewer_id: "BOT_USER", rating: 5, review_text: "Great quality." },
    { review_id: "R3", reviewer_id: "BOT_USER", rating: 5, review_text: "Great sound." },
    { review_id: "R4", reviewer_id: "BOT_USER", rating: 5, review_text: "Great battery." },
    { review_id: "R5", reviewer_id: "BOT_USER", rating: 5, review_text: "Great build." },
  ];

  const reviewerActivity = analyzeReviewerActivity(reviewerBatch);
  const userResult = reviewerActivity.get("R1");
  assert.strictEqual(userResult.status, "Unusual", "5 identical reviews from one user must be Unusual");
  console.log(`  ✓ PASSED: 5. Reviewer Velocity & Uniformity Anomaly (${userResult.status})`);
}

// TEST F: Temporal Burst Anomaly
{
  const temporalBatch = [];
  // 12 reviews on burst date
  for (let i = 0; i < 12; i++) {
    temporalBatch.push({ review_id: `BURST_${i}`, review_date: "2026-03-15", rating: 5, review_text: "Good product." });
  }
  // 1 review per day for 8 other days
  for (let i = 1; i <= 8; i++) {
    temporalBatch.push({ review_id: `CALM_${i}`, review_date: `2026-03-0${i}`, rating: 4, review_text: "Regular review." });
  }

  const { summary, reviewResults } = analyzeTemporalPatterns(temporalBatch);
  assert(summary.anomalyDates.has("2026-03-15"), "Burst date 2026-03-15 must be flagged");
  assert.strictEqual(reviewResults.get("BURST_0").status, "Burst-associated");
  console.log(`  ✓ PASSED: 6. Temporal Anomaly & Burst Detection (${summary.anomalyThreshold} threshold)`);
}

// TEST G: Missing Reviewer Metadata Handling
{
  const noMetaReviews = [
    { review_id: "NM_1", review_text: "No reviewer ID provided here.", rating: 4 },
  ];
  const activity = analyzeReviewerActivity(noMetaReviews);
  assert.strictEqual(activity.get("NM_1").status, "Unavailable");
  console.log("  ✓ PASSED: 7. Missing Reviewer Metadata Handling (Unavailable)");
}

// TEST H: Small Dataset Baseline Fallback
{
  const smallBatch = [
    { review_id: "S_1", review_text: "Good sound.", rating: 5, review_date: "2026-01-01" },
    { review_id: "S_2", review_text: "Decent build.", rating: 4, review_date: "2026-01-01" },
  ];
  const { summary } = analyzeTemporalPatterns(smallBatch);
  assert.strictEqual(summary.isSufficientData, false, "Small batch must report isSufficientData as false");
  console.log("  ✓ PASSED: 8. Small Dataset Insufficient Temporal Data Graceful Fallback");
}

// TEST I: Full Dataset Orchestration (169 demo reviews)
{
  const startTime = performance.now();
  const fullResult = analyzeReviews(allDemoReviews, "Synthetic Demo Dataset (169 Reviews)");
  const elapsed = Math.round(performance.now() - startTime);

  assert.strictEqual(fullResult.totalReviews, allDemoReviews.length);
  assert(fullResult.trustScore >= 50 && fullResult.trustScore <= 90);
  assert(fullResult.classificationCounts.likelyGenuine > 0);
  assert(fullResult.classificationCounts.suspicious > 0);

  console.log(`\n    Execution Time: ${elapsed}ms`);
  console.log(`    Calculated Product Trust Score: ${fullResult.trustScore}/100 (${fullResult.trustStatus})`);
  console.log(`    Original vs Adjusted Rating: ${fullResult.originalRating} -> ${fullResult.adjustedRating}`);
  console.log(`    Classification Breakdown: ${fullResult.classificationCounts.likelyGenuine} Genuine (${fullResult.classificationCounts.likelyGenuinePct}%), ${fullResult.classificationCounts.uncertain} Uncertain (${fullResult.classificationCounts.uncertainPct}%), ${fullResult.classificationCounts.suspicious} Suspicious (${fullResult.classificationCounts.suspiciousPct}%)`);
  console.log(`    Detected Duplicate Count: ${fullResult.suspiciousPatternCounts.duplicateCount}`);
  console.log(`    Detected Mismatch Count: ${fullResult.suspiciousPatternCounts.ratingMismatchCount}`);
  console.log(`    Detected Burst Anomalies: ${fullResult.suspiciousPatternCounts.burstCount}`);
  console.log(`  ✓ PASSED: 9. Full Dataset Orchestration (169 demo reviews)`);
}

console.log("\n==================================================");
console.log("TEST SUMMARY: 9 / 9 TESTS PASSED");
console.log("==================================================\n");
