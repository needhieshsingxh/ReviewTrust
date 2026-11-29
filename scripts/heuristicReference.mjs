import { readFileSync } from "node:fs";
import analyzeReviewsModule from "../lib/analysis/analyzeReviews.ts";

const { analyzeReviews } = analyzeReviewsModule;

const reviews = JSON.parse(readFileSync(0, "utf8"));
const result = analyzeReviews(reviews);
console.log(JSON.stringify({
  reviews: result.analyzedReviews.map(({ signals, suspicionScore }) => ({ signals, suspicionScore })),
  timeline: result.timeline,
  positive: result.positiveTopics,
  negative: result.negativeTopics,
}));
