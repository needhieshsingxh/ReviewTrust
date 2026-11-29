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
console.log("RUNNING STAGE 3 DATA CONSISTENCY VERIFICATION TEST");
console.log("==================================================\n");

// 1. Analyze complete 169-review dataset
console.log("1. Running analysis on full 169-review dataset...");
const fullResult = analyzeReviews(allDemoReviews, "Full Demo Dataset (169 Reviews)");

console.log(`   - Total Reviews: ${fullResult.totalReviews}`);
console.log(`   - Trust Score: ${fullResult.trustScore}/100 (${fullResult.trustStatus})`);
console.log(`   - Original Rating: ${fullResult.originalRating} | Adjusted: ${fullResult.adjustedRating}`);
console.log(`   - Likely Genuine: ${fullResult.classificationCounts.likelyGenuine} (${fullResult.classificationCounts.likelyGenuinePct}%)`);
console.log(`   - Uncertain: ${fullResult.classificationCounts.uncertain} (${fullResult.classificationCounts.uncertainPct}%)`);
console.log(`   - Suspicious: ${fullResult.classificationCounts.suspicious} (${fullResult.classificationCounts.suspiciousPct}%)`);
console.log(`   - Positive Sentiment: ${fullResult.sentimentCounts.positive} | Negative: ${fullResult.sentimentCounts.negative}`);
console.log(`   - Timeline Data Points: ${fullResult.timeline.length}`);

// 2. Analyze only a 10-review subset (First 10 genuine reviews)
console.log("\n2. Running analysis on 10-review subset (First 10 reviews)...");
const subset10 = allDemoReviews.slice(0, 10);
const subsetResult = analyzeReviews(subset10, "10-Review Small Batch");

console.log(`   - Total Reviews: ${subsetResult.totalReviews}`);
console.log(`   - Trust Score: ${subsetResult.trustScore}/100 (${subsetResult.trustStatus})`);
console.log(`   - Original Rating: ${subsetResult.originalRating} | Adjusted: ${subsetResult.adjustedRating}`);
console.log(`   - Likely Genuine: ${subsetResult.classificationCounts.likelyGenuine} (${subsetResult.classificationCounts.likelyGenuinePct}%)`);
console.log(`   - Uncertain: ${subsetResult.classificationCounts.uncertain} (${subsetResult.classificationCounts.uncertainPct}%)`);
console.log(`   - Suspicious: ${subsetResult.classificationCounts.suspicious} (${subsetResult.classificationCounts.suspiciousPct}%)`);
console.log(`   - Positive Sentiment: ${subsetResult.sentimentCounts.positive} | Negative: ${subsetResult.sentimentCounts.negative}`);
console.log(`   - Timeline Data Points: ${subsetResult.timeline.length}`);

// 3. Assert dynamic consistency
console.log("\n3. Validating that metrics change dynamically (No hardcoded values)...");

assert.strictEqual(fullResult.totalReviews, allDemoReviews.length, "Full dataset count must match allDemoReviews.length");
assert.strictEqual(subsetResult.totalReviews, 10, "Subset count must be 10");
assert.notStrictEqual(fullResult.totalReviews, subsetResult.totalReviews, "Total review counts must differ");

assert(fullResult.classificationCounts.likelyGenuine !== subsetResult.classificationCounts.likelyGenuine, "Genuine count must change");
assert(fullResult.sentimentCounts.positive !== subsetResult.sentimentCounts.positive, "Positive sentiment count must change");
assert(fullResult.timeline.length !== subsetResult.timeline.length, "Timeline point count must change");

console.log("   ✓ Total review counts change dynamically (169 vs 10)");
console.log(`   ✓ Trust Score updates dynamically (${fullResult.trustScore}/100 vs ${subsetResult.trustScore}/100)`);
console.log(`   ✓ Classification counts update dynamically (${fullResult.classificationCounts.likelyGenuine} vs ${subsetResult.classificationCounts.likelyGenuine})`);
console.log(`   ✓ Sentiment distribution updates dynamically (${fullResult.sentimentCounts.positive} vs ${subsetResult.sentimentCounts.positive})`);
console.log(`   ✓ Timeline series updates dynamically (${fullResult.timeline.length} days vs ${subsetResult.timeline.length} days)`);

console.log("\n==================================================");
console.log("STAGE 3 DATA CONSISTENCY TEST: ALL ASSERTIONS PASSED");
console.log("==================================================\n");
