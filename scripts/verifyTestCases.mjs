import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import analyzeReviewsModule from "../lib/analysis/analyzeReviews.ts";

const { analyzeReviews } = analyzeReviewsModule;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const allDemoReviews = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../data/demoReviews.json"), "utf-8")
);

console.log("==================================================");
console.log("VERIFYING 10 CONTROLLED TEST CASES IN DEMO DATASET");
console.log("==================================================");

const result = analyzeReviews(allDemoReviews, "Demo Product Analysis");
const reviews = result.analyzedReviews;

// 1. Normal positive review
const normalPositive = reviews.find(r => r.rating === 5 && r.classification === "Likely Genuine" && r.suspicionScore === 0);
assert(normalPositive, "Case 1: Normal positive review must exist");
console.log(`  ✓ 1. Normal Positive Review: ID=${normalPositive.review_id}, Score=${normalPositive.suspicionScore}, Class=${normalPositive.classification}`);

// 2. Normal negative review
const normalNegative = reviews.find(r => (r.rating === 1 || r.rating === 2) && r.sentiment === "negative" && r.classification === "Likely Genuine" && r.suspicionScore === 0);
assert(normalNegative, "Case 2: Normal negative review must exist and be Likely Genuine");
console.log(`  ✓ 2. Normal Negative Review: ID=${normalNegative.review_id}, Rating=${normalNegative.rating}, Sentiment=${normalNegative.sentiment}, Score=${normalNegative.suspicionScore}, Class=${normalNegative.classification}`);

// 3. Neutral review
const neutralReview = reviews.find(r => r.rating === 3 && r.classification === "Likely Genuine" && r.suspicionScore === 0);
assert(neutralReview, "Case 3: Neutral review must exist and be Likely Genuine");
console.log(`  ✓ 3. Neutral Review: ID=${neutralReview.review_id}, Rating=${neutralReview.rating}, Score=${neutralReview.suspicionScore}, Class=${neutralReview.classification}`);

// 4. Exact duplicate reviews
const exactDuplicates = reviews.filter(r => r.signals.textSimilarity.duplicateFlag);
assert(exactDuplicates.length >= 3, "Case 4: Exact duplicate cluster must exist");
console.log(`  ✓ 4. Exact Duplicate Reviews: Found ${exactDuplicates.length} duplicates, Top Score=${exactDuplicates[0].suspicionScore}, Class=${exactDuplicates[0].classification}`);

// 5. Near-duplicate reviews
const nearDuplicates = reviews.filter(r => (r.signals.textSimilarity.level === "High" || r.signals.textSimilarity.score >= 0.70) && !r.signals.textSimilarity.duplicateFlag);
if (nearDuplicates.length === 0) {
  const allSim = reviews.filter(r => r.signals.textSimilarity.score >= 0.50);
  console.log("All elevated similarity reviews:", allSim.map(r => ({ id: r.review_id, score: r.signals.textSimilarity.score, level: r.signals.textSimilarity.level, dup: r.signals.textSimilarity.duplicateFlag })));
}
assert(nearDuplicates.length >= 2, "Case 5: Near-duplicate reviews must exist");
console.log(`  ✓ 5. Near-Duplicate Reviews: Found ${nearDuplicates.length} reviews with elevated similarity, Score=${nearDuplicates[0].signals.textSimilarity.score}, Class=${nearDuplicates[0].classification}`);

// 6. Strong rating-text mismatch
const mismatches = reviews.filter(r => r.signals.ratingMismatch.isMismatch);
assert(mismatches.length >= 3, "Case 6: Strong rating-text mismatches must exist");
console.log(`  ✓ 6. Strong Rating-Text Mismatch: Found ${mismatches.length} mismatches, Severity=${mismatches[0].signals.ratingMismatch.severity}, Class=${mismatches[0].classification}`);

// 7. Promotional language
const promoReviews = reviews.filter(r => r.signals.reviewLength.hasPromotionalLanguage);
assert(promoReviews.length >= 3, "Case 7: Promotional language reviews must exist");
console.log(`  ✓ 7. Promotional Language: Found ${promoReviews.length} promo reviews, Class=${promoReviews[0].classification}`);

// 8. Reviewer velocity anomaly
const velocityReviews = reviews.filter(r => r.reviewer_id === "USR_RAPID_BOT");
assert(velocityReviews.length >= 4, "Case 8: Reviewer velocity anomaly (USR_RAPID_BOT) must exist");
console.log(`  ✓ 8. Reviewer Velocity Anomaly: Found ${velocityReviews.length} reviews from USR_RAPID_BOT, Status=${velocityReviews[0].signals.reviewerActivity.status}`);

// 9. Temporal review burst
const burstReviews = reviews.filter(r => r.signals.temporalPattern.isAnomaly);
assert(burstReviews.length >= 10, "Case 9: Temporal review burst must trigger anomaly");
console.log(`  ✓ 9. Temporal Review Burst: Found ${burstReviews.length} reviews flagged on burst date, Baseline=${burstReviews[0].signals.temporalPattern.dailyBaseline}`);

// 10. Mixed-signal suspicious review
const mixedSignal = reviews.find(r => r.signals.reviewLength.hasPromotionalLanguage && r.signals.temporalPattern.isAnomaly && r.reviewer_id === "USR_RAPID_BOT");
assert(mixedSignal, "Case 10: Mixed-signal multi-anomaly review must exist");
console.log(`  ✓ 10. Mixed-Signal Suspicious Review: ID=${mixedSignal.review_id}, Score=${mixedSignal.suspicionScore}/100, Class=${mixedSignal.classification}, Reasons=${mixedSignal.mainReasons.length}`);

console.log("\n==================================================");
console.log(`OVERALL DATASET COMPOSITION (Total: ${result.totalReviews}):`);
console.log(`- Product Trust Score: ${result.trustScore}/100 (${result.trustStatus})`);
console.log(`- Original Rating: ${result.originalRating} | Estimated Adjusted: ${result.adjustedRating}`);
console.log(`- Likely Genuine: ${result.classificationCounts.likelyGenuine} (${result.classificationCounts.likelyGenuinePct}%)`);
console.log(`- Uncertain: ${result.classificationCounts.uncertain} (${result.classificationCounts.uncertainPct}%)`);
console.log(`- Suspicious: ${result.classificationCounts.suspicious} (${result.classificationCounts.suspiciousPct}%)`);
console.log("==================================================");
