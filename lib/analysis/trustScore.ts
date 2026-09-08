import { ReviewClassification } from "@/types/review";
import { AnalyzedReview, ReviewSignals, TrustStatus } from "@/types/analysis";

/**
 * Modular heuristic weights calibrated for explainable multi-signal review veracity evaluation.
 * - Exact duplicate / strong rating-text contradiction are strong primary signals (70+ = Suspicious).
 * - Moderate signals (similarity, reviewer velocity, temporal bursts, promotional keywords) produce Uncertain (40-69)
 *   when isolated, but combine into Suspicious (70+) when multiple signals co-occur.
 * - Negative sentiment alone NEVER increases suspicion on genuine aligned reviews.
 */
export interface HeuristicWeightConfig {
  exactDuplicateWeight: number;       // 72 (Directly flags as Suspicious >= 70)
  highSimilarityWeight: number;       // 45 (Uncertain alone, combines into Suspicious)
  moderateSimilarityWeight: number;   // 25
  ratingMismatchHighWeight: number;   // 72 (Directly flags as Suspicious >= 70)
  ratingMismatchMediumWeight: number; // 38 (Uncertain)
  unusualReviewerWeight: number;      // 40 (Uncertain alone)
  temporalAnomalyWeight: number;      // 20 (Moderate burst signal)
  promotionalSpamWeight: number;      // 25
  repetitivePhraseWeight: number;     // 20
  extremeSentimentWeight: number;     // 8 (Modifier when other signals present)
  unusuallyShortWeight: number;       // 5 (Modifier when other signals present)
}

export const DEFAULT_HEURISTIC_WEIGHTS: HeuristicWeightConfig = {
  exactDuplicateWeight: 72,
  highSimilarityWeight: 45,
  moderateSimilarityWeight: 25,
  ratingMismatchHighWeight: 72,
  ratingMismatchMediumWeight: 38,
  unusualReviewerWeight: 40,
  temporalAnomalyWeight: 20,
  promotionalSpamWeight: 25,
  repetitivePhraseWeight: 20,
  extremeSentimentWeight: 8,
  unusuallyShortWeight: 5,
};

export interface ReviewSuspicionCalculation {
  suspicionScore: number;
  classification: ReviewClassification;
  mainReasons: string[];
}

/**
 * Calculates a calibrated, explainable suspicion score (0-100) and human-readable trigger reasons.
 */
export function calculateReviewSuspicion(
  signals: ReviewSignals,
  weights: HeuristicWeightConfig = DEFAULT_HEURISTIC_WEIGHTS
): ReviewSuspicionCalculation {
  let score = 0;
  const reasons: string[] = [];

  // 1. Text Similarity & Duplicate Signals
  if (signals.textSimilarity.duplicateFlag || signals.textSimilarity.score >= 0.95) {
    score += weights.exactDuplicateWeight;
    const matchCount = Math.max(1, signals.textSimilarity.similarReviewIds.length);
    reasons.push(
      `This review is nearly identical to ${matchCount} other review${matchCount > 1 ? "s" : ""} in the dataset.`
    );
  } else if (signals.textSimilarity.level === "High" && signals.textSimilarity.score >= 0.80) {
    score += weights.highSimilarityWeight;
    reasons.push(
      `High textual similarity detected (${(signals.textSimilarity.score * 100).toFixed(0)}% token overlap with other reviews).`
    );
  } else if (signals.textSimilarity.level === "Medium" && signals.textSimilarity.score >= 0.60) {
    score += weights.moderateSimilarityWeight;
    reasons.push(
      `Moderate phrasing similarity (${(signals.textSimilarity.score * 100).toFixed(0)}% overlap with similar cluster).`
    );
  }

  // 2. Rating-Text Polarity Contradiction
  if (signals.ratingMismatch.isMismatch) {
    if (signals.ratingMismatch.severity === "High") {
      score += weights.ratingMismatchHighWeight;
    } else {
      score += weights.ratingMismatchMediumWeight;
    }
    reasons.push(
      signals.ratingMismatch.reason || "Star rating contradicts the sentiment expressed in review text."
    );
  }

  // 3. Reviewer Activity Patterns
  if (signals.reviewerActivity.status === "Unusual") {
    score += weights.unusualReviewerWeight;
    reasons.push(
      signals.reviewerActivity.reason ||
        `This reviewer posted ${signals.reviewerActivity.totalReviewsByUser || "multiple"} reviews with high rating uniformity.`
    );
  }

  // 4. Temporal Volume Bursts
  if (signals.temporalPattern.isAnomaly) {
    score += weights.temporalAnomalyWeight;
    reasons.push(
      signals.temporalPattern.reason ||
        `Submitted during a review burst (${signals.temporalPattern.dateReviewCount} reviews on date vs baseline of ${signals.temporalPattern.dailyBaseline}).`
    );
  }

  // 5. Promotional Solicitations & Repetition Spam
  if (signals.reviewLength.hasPromotionalLanguage) {
    score += weights.promotionalSpamWeight;
    reasons.push("Contains promotional coupon solicitations or external referral language.");
  }
  if (signals.reviewLength.hasRepetitivePhrases) {
    score += weights.repetitivePhraseWeight;
    reasons.push("Excessive token or phrase repetition detected in review body.");
  }

  // 6. Multi-Signal Amplifiers (applied only if primary anomaly signals fired)
  if (score > 0) {
    if (signals.sentiment.isExtremelyPolar) {
      score += weights.extremeSentimentWeight;
    }
    if (signals.reviewLength.status === "Unusually Short") {
      score += weights.unusuallyShortWeight;
    }
  }

  // Natural genuine fallback if no triggers fired
  if (reasons.length === 0) {
    reasons.push("Review text, star rating, and submission patterns align with authentic customer feedback.");
  }

  // Clamp score strictly between 0 and 100
  const finalScore = Math.max(0, Math.min(100, Math.round(score)));

  // Strict classification ranges:
  // 0-39: Likely Genuine, 40-69: Uncertain, 70-100: Suspicious
  let classification: ReviewClassification = "Likely Genuine";
  if (finalScore >= 70) {
    classification = "Suspicious";
  } else if (finalScore >= 40) {
    classification = "Uncertain";
  }

  return {
    suspicionScore: finalScore,
    classification,
    mainReasons: reasons,
  };
}

/**
 * Calculates aggregate Product Trust Score (0-100) and Reliability Status from individual review scores.
 */
export function calculateProductTrustScore(analyzedReviews: AnalyzedReview[]): {
  trustScore: number;
  trustStatus: TrustStatus;
  likelyGenuinePct: number;
  uncertainPct: number;
  suspiciousPct: number;
  likelyGenuineCount: number;
  uncertainCount: number;
  suspiciousCount: number;
} {
  const total = analyzedReviews.length;
  if (total === 0) {
    return {
      trustScore: 100,
      trustStatus: "High Review Reliability",
      likelyGenuinePct: 100,
      uncertainPct: 0,
      suspiciousPct: 0,
      likelyGenuineCount: 0,
      uncertainCount: 0,
      suspiciousCount: 0,
    };
  }

  let likelyGenuineCount = 0;
  let uncertainCount = 0;
  let suspiciousCount = 0;
  let totalSuspicionSum = 0;

  for (const rev of analyzedReviews) {
    totalSuspicionSum += rev.suspicionScore;
    if (rev.classification === "Likely Genuine") {
      likelyGenuineCount++;
    } else if (rev.classification === "Uncertain") {
      uncertainCount++;
    } else {
      suspiciousCount++;
    }
  }

  const likelyGenuinePct = Math.round((likelyGenuineCount / total) * 100);
  const suspiciousPct = Math.round((suspiciousCount / total) * 100);
  const uncertainPct = Math.max(0, 100 - likelyGenuinePct - suspiciousPct);

  const avgSuspicion = totalSuspicionSum / total;
  // Composite trust indicator derived from genuine proportion and average suspicion
  const rawTrust = 100 - (avgSuspicion * 0.60 + (suspiciousCount / total) * 40);
  const trustScore = Math.max(0, Math.min(100, Math.round(rawTrust)));

  let trustStatus: TrustStatus = "High Review Reliability";
  if (trustScore < 45) {
    trustStatus = "Low Review Reliability";
  } else if (trustScore < 65) {
    trustStatus = "Mixed Review Reliability";
  } else if (trustScore < 80) {
    trustStatus = "Moderate Review Reliability";
  }

  return {
    trustScore,
    trustStatus,
    likelyGenuinePct,
    uncertainPct,
    suspiciousPct,
    likelyGenuineCount,
    uncertainCount,
    suspiciousCount,
  };
}

/**
 * Calculates original star rating vs the Estimated Adjusted Rating (computed after discounting anomalous reviews).
 */
export function calculateAdjustedRating(analyzedReviews: AnalyzedReview[]): {
  originalRating: number;
  adjustedRating: number;
} {
  const total = analyzedReviews.length;
  if (total === 0) return { originalRating: 5.0, adjustedRating: 5.0 };

  const rawSum = analyzedReviews.reduce((sum, r) => sum + r.rating, 0);
  const originalRating = Number((rawSum / total).toFixed(1));

  // Calculate adjusted rating based on Likely Genuine reviews
  const genuineReviews = analyzedReviews.filter((r) => r.classification === "Likely Genuine");

  let adjustedRating = originalRating;
  if (genuineReviews.length > 0) {
    const genuineSum = genuineReviews.reduce((sum, r) => sum + r.rating, 0);
    adjustedRating = Number((genuineSum / genuineReviews.length).toFixed(1));
  } else {
    // If all are flagged, compute inverse-suspicion weighted rating
    let weightSum = 0;
    let weightedRatingSum = 0;
    for (const r of analyzedReviews) {
      const weight = Math.max(0.05, 1 - r.suspicionScore / 100);
      weightedRatingSum += r.rating * weight;
      weightSum += weight;
    }
    adjustedRating = Number((weightedRatingSum / (weightSum || 1)).toFixed(1));
  }

  return {
    originalRating,
    adjustedRating,
  };
}
