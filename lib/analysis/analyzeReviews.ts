import { Review } from "@/types/review";
import {
  AnalysisResult,
  AnalyzedReview,
  RatingDistribution,
  ReviewSignals,
  SentimentDistribution,
  SuspiciousPatternMetrics,
} from "@/types/analysis";
import { analyzeSentiment } from "./sentiment";
import { analyzeBatchSimilarity } from "./similarity";
import { checkRatingMismatch } from "./mismatch";
import { analyzeLengthAndRepetition } from "./lengthRepetition";
import { analyzeTemporalPatterns } from "./temporal";
import { analyzeReviewerActivity } from "./reviewer";
import { extractTopics } from "./topics";
import {
  calculateAdjustedRating,
  calculateProductTrustScore,
  calculateReviewSuspicion,
} from "./trustScore";

/**
 * Main Orchestrator for the Deceptive Product Review Analysis Pipeline.
 * Accepts a raw array of reviews and produces a comprehensive, strongly-typed AnalysisResult.
 *
 * @param reviews Array of Review objects to analyze
 * @param datasetName Optional descriptive name of the dataset
 * @returns AnalysisResult containing all individual and aggregate metrics
 */
export function analyzeReviews(
  reviews: Review[],
  datasetName: string = "Product Review Dataset"
): AnalysisResult {
  const totalReviews = reviews.length;

  if (totalReviews === 0) {
    return {
      productName: datasetName,
      totalReviews: 0,
      analysisDate: new Date().toISOString().split("T")[0],
      trustScore: 100,
      trustStatus: "High Review Reliability",
      reliabilityStatus: "High Review Reliability",
      originalRating: 5.0,
      adjustedRating: 5.0,
      classificationCounts: {
        likelyGenuine: 0,
        uncertain: 0,
        suspicious: 0,
        likelyGenuinePct: 100,
        uncertainPct: 0,
        suspiciousPct: 0,
      },
      sentimentCounts: {
        positive: 0,
        neutral: 0,
        negative: 0,
        positivePct: 0,
        neutralPct: 0,
        negativePct: 0,
      },
      suspiciousPatternCounts: {
        duplicateCount: 0,
        ratingMismatchCount: 0,
        burstCount: 0,
        unusualReviewerCount: 0,
        extremeSentimentCount: 0,
        promotionalLanguageCount: 0,
      },
      ratingDistribution: [1, 2, 3, 4, 5].map((star) => ({
        star,
        count: 0,
        percentage: 0,
        adjustedCount: 0,
      })),
      timeline: [],
      positiveTopics: [],
      negativeTopics: [],
      topPositiveTopics: [],
      topNegativeTopics: [],
      analyzedReviews: [],
      topSuspiciousReviews: [],
      likelyGenuineCount: 0,
      likelyGenuinePct: 100,
      uncertainCount: 0,
      uncertainPct: 0,
      suspiciousCount: 0,
      suspiciousPct: 0,
      sentimentDistribution: {
        positive: 0,
        neutral: 0,
        negative: 0,
        positivePct: 0,
        neutralPct: 0,
        negativePct: 0,
      },
      patterns: {
        duplicateCount: 0,
        ratingMismatchCount: 0,
        burstCount: 0,
        unusualReviewerCount: 0,
        extremeSentimentCount: 0,
        promotionalLanguageCount: 0,
      },
      reviews: [],
    };
  }

  // 1. Run batch analyses across the dataset
  const similarityMap = analyzeBatchSimilarity(reviews);
  const { summary: temporalSummary, reviewResults: temporalMap } =
    analyzeTemporalPatterns(reviews);
  const reviewerMap = analyzeReviewerActivity(reviews);
  const { positiveTopics, negativeTopics } = extractTopics(reviews);

  // 2. Analyze individual reviews & compile signals
  const analyzedReviews: AnalyzedReview[] = [];

  let duplicateCount = 0;
  let ratingMismatchCount = 0;
  let burstCount = 0;
  let unusualReviewerCount = 0;
  let extremeSentimentCount = 0;
  let promotionalLanguageCount = 0;

  let positiveSentimentCount = 0;
  let neutralSentimentCount = 0;
  let negativeSentimentCount = 0;

  for (const rev of reviews) {
    // Individual signal evaluations
    const sentimentResult = analyzeSentiment(rev.review_text);
    const simResult = similarityMap.get(rev.review_id) || {
      review_id: rev.review_id,
      similarityScore: 0,
      level: "Low" as const,
      similarReviewIds: [],
      clusterSize: 1,
      duplicateFlag: false,
    };
    const mismatchResult = checkRatingMismatch(rev.rating, sentimentResult);
    const lengthResult = analyzeLengthAndRepetition(rev.review_text);
    const tempResult = temporalMap.get(rev.review_id) || {
      review_id: rev.review_id,
      status: "Normal" as const,
      isAnomaly: false,
      dateReviewCount: 1,
      dailyBaseline: 1,
    };
    const reviewerResult = reviewerMap.get(rev.review_id) || {
      status: "Unavailable" as const,
    };

    // Update aggregate pattern tallies
    if (simResult.duplicateFlag) duplicateCount++;
    if (mismatchResult.isMismatch) ratingMismatchCount++;
    if (tempResult.isAnomaly) burstCount++;
    if (reviewerResult.status === "Unusual") unusualReviewerCount++;
    if (sentimentResult.isExtremelyPolar) extremeSentimentCount++;
    if (lengthResult.hasPromotionalLanguage || lengthResult.hasRepetitivePhrases)
      promotionalLanguageCount++;

    if (sentimentResult.sentiment === "positive") positiveSentimentCount++;
    else if (sentimentResult.sentiment === "neutral") neutralSentimentCount++;
    else negativeSentimentCount++;

    const signals: ReviewSignals = {
      textSimilarity: {
        level: simResult.level,
        score: simResult.similarityScore,
        similarReviewIds: simResult.similarReviewIds,
        clusterSize: simResult.clusterSize,
        duplicateFlag: simResult.duplicateFlag,
      },
      sentiment: {
        type: sentimentResult.sentiment,
        score: sentimentResult.sentimentScore,
        positiveWordCount: sentimentResult.positiveWordCount,
        negativeWordCount: sentimentResult.negativeWordCount,
        isExtremelyPolar: sentimentResult.isExtremelyPolar,
      },
      ratingMismatch: {
        isMismatch: mismatchResult.isMismatch,
        severity: mismatchResult.severity,
        reason: mismatchResult.reason,
      },
      reviewLength: {
        status: lengthResult.status,
        wordCount: lengthResult.wordCount,
        hasPromotionalLanguage: lengthResult.hasPromotionalLanguage,
        hasRepetitivePhrases: lengthResult.hasRepetitivePhrases,
        reason: lengthResult.reason,
      },
      temporalPattern: {
        status: tempResult.status,
        isAnomaly: tempResult.isAnomaly,
        dateReviewCount: tempResult.dateReviewCount,
        dailyBaseline: tempResult.dailyBaseline,
        reason: tempResult.reason,
      },
      reviewerActivity: {
        status: reviewerResult.status,
        totalReviewsByUser: reviewerResult.totalReviewsByUser,
        reviewsPerDay: reviewerResult.reviewsPerDay,
        avgUserRating: reviewerResult.avgUserRating,
        ratingConcentration: reviewerResult.ratingConcentration,
        reason: reviewerResult.reason,
      },
    };

    const suspicionCalc = calculateReviewSuspicion(signals);

    analyzedReviews.push({
      ...rev,
      suspicionScore: suspicionCalc.suspicionScore,
      classification: suspicionCalc.classification,
      sentiment: sentimentResult.sentiment,
      sentimentScore: sentimentResult.sentimentScore,
      mainReasons: suspicionCalc.mainReasons,
      signals,
    });
  }

  // 3. Aggregate Trust Score & Adjusted Ratings
  const trustMetrics = calculateProductTrustScore(analyzedReviews);
  const ratingMetrics = calculateAdjustedRating(analyzedReviews);

  // 4. Rating distribution (1-5 stars)
  const ratingDistribution: RatingDistribution[] = [5, 4, 3, 2, 1].map((star) => {
    const count = reviews.filter((r) => r.rating === star).length;
    const percentage = Math.round((count / totalReviews) * 100);
    const adjustedCount = analyzedReviews.filter(
      (r) => r.rating === star && r.classification === "Likely Genuine"
    ).length;
    return {
      star,
      count,
      percentage,
      adjustedCount,
    };
  });

  // 5. Sentiment Distribution
  const sentimentCounts: SentimentDistribution = {
    positive: positiveSentimentCount,
    neutral: neutralSentimentCount,
    negative: negativeSentimentCount,
    positivePct: Math.round((positiveSentimentCount / totalReviews) * 100),
    neutralPct: Math.round((neutralSentimentCount / totalReviews) * 100),
    negativePct: Math.round((negativeSentimentCount / totalReviews) * 100),
  };

  // 6. Suspicious Pattern Metrics
  const suspiciousPatternCounts: SuspiciousPatternMetrics = {
    duplicateCount,
    ratingMismatchCount,
    burstCount,
    unusualReviewerCount,
    extremeSentimentCount,
    promotionalLanguageCount,
  };

  // 7. Top Suspicious Reviews (Sorted by suspicionScore descending)
  const topSuspiciousReviews = [...analyzedReviews]
    .sort((a, b) => b.suspicionScore - a.suspicionScore)
    .slice(0, 5);

  const classificationCounts = {
    likelyGenuine: trustMetrics.likelyGenuineCount,
    uncertain: trustMetrics.uncertainCount,
    suspicious: trustMetrics.suspiciousCount,
    likelyGenuinePct: trustMetrics.likelyGenuinePct,
    uncertainPct: trustMetrics.uncertainPct,
    suspiciousPct: trustMetrics.suspiciousPct,
  };

  let resolvedProductName = datasetName;
  let resolvedMarketplace = "E-Commerce Dataset";
  let inputSource = datasetName;
  let isDemoDataset = false;

  if (datasetName === "Demo Product Analysis" || datasetName.includes("Demo") || datasetName.includes("169") || datasetName.includes("Synthetic")) {
    inputSource = "Demo Product Analysis";
    resolvedProductName = "Demo Wireless Headphones X1";
    resolvedMarketplace = "Demo E-Commerce Dataset";
    isDemoDataset = true;
  } else if (datasetName === "Custom Review Analysis" || datasetName.includes("Manual")) {
    inputSource = "Custom Review Analysis";
    resolvedProductName = "Custom Review Analysis";
    resolvedMarketplace = "Manual Input Dataset";
    isDemoDataset = false;
  } else if (datasetName === "CSV Review Analysis" || datasetName.includes(".csv") || datasetName.includes("CSV")) {
    inputSource = "CSV Review Analysis";
    resolvedProductName = "CSV Review Analysis";
    resolvedMarketplace = "Uploaded CSV Dataset";
    isDemoDataset = false;
  }

  return {
    productName: resolvedProductName,
    marketplace: resolvedMarketplace,
    inputSource,
    isDemoDataset,
    totalReviews,
    analysisDate: new Date().toISOString().split("T")[0],
    trustScore: trustMetrics.trustScore,
    trustStatus: trustMetrics.trustStatus,
    reliabilityStatus: trustMetrics.trustStatus,
    originalRating: ratingMetrics.originalRating,
    adjustedRating: ratingMetrics.adjustedRating,
    classificationCounts,
    sentimentCounts,
    suspiciousPatternCounts,
    ratingDistribution,
    timeline: temporalSummary.timeline,
    positiveTopics,
    negativeTopics,
    topPositiveTopics: positiveTopics,
    topNegativeTopics: negativeTopics,
    analyzedReviews,
    topSuspiciousReviews,
    // Backwards compatibility mappings
    likelyGenuineCount: trustMetrics.likelyGenuineCount,
    likelyGenuinePct: trustMetrics.likelyGenuinePct,
    uncertainCount: trustMetrics.uncertainCount,
    uncertainPct: trustMetrics.uncertainPct,
    suspiciousCount: trustMetrics.suspiciousCount,
    suspiciousPct: trustMetrics.suspiciousPct,
    sentimentDistribution: sentimentCounts,
    patterns: suspiciousPatternCounts,
    reviews: analyzedReviews,
  };
}
