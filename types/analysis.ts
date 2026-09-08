import { Review, ReviewClassification, SentimentType } from "./review";

export interface ReviewSignals {
  textSimilarity: {
    level: "High" | "Medium" | "Low";
    score: number; // 0 to 1
    similarReviewIds: string[];
    clusterSize: number;
    duplicateFlag: boolean;
  };
  sentiment: {
    type: SentimentType;
    score: number; // -1 to +1
    positiveWordCount: number;
    negativeWordCount: number;
    isExtremelyPolar: boolean;
  };
  ratingMismatch: {
    isMismatch: boolean;
    severity?: "High" | "Medium" | "None";
    reason?: string;
  };
  reviewLength: {
    status: "Normal" | "Unusually Short" | "Unusually Long";
    wordCount: number;
    hasPromotionalLanguage: boolean;
    hasRepetitivePhrases: boolean;
    reason?: string;
  };
  temporalPattern: {
    status: "Normal" | "Burst-associated" | "Insufficient temporal data";
    isAnomaly: boolean;
    dateReviewCount: number;
    dailyBaseline: number;
    reason?: string;
    isSufficientData?: boolean;
  };
  reviewerActivity: {
    status: "Normal" | "Unusual" | "Unavailable";
    totalReviewsByUser?: number;
    reviewsPerDay?: number;
    avgUserRating?: number;
    ratingConcentration?: number;
    reason?: string;
  };
}

export interface AnalyzedReview extends Review {
  suspicionScore: number; // 0 to 100
  classification: ReviewClassification;
  sentiment: SentimentType;
  sentimentScore: number;
  mainReasons: string[];
  signals: ReviewSignals;
}

export interface SuspiciousPatternMetrics {
  duplicateCount: number;
  ratingMismatchCount: number;
  burstCount: number;
  unusualReviewerCount: number;
  extremeSentimentCount: number;
  promotionalLanguageCount: number;
}

export interface RatingDistribution {
  star: number;
  count: number;
  percentage: number;
  adjustedCount: number;
}

export interface SentimentDistribution {
  positive: number;
  neutral: number;
  negative: number;
  positivePct: number;
  neutralPct: number;
  negativePct: number;
}

export interface TemporalDataPoint {
  date: string;
  count: number;
  isAnomaly: boolean;
}

export interface TopicKeyword {
  word: string;
  count: number;
}

export interface ClassificationCounts {
  likelyGenuine: number;
  uncertain: number;
  suspicious: number;
  likelyGenuinePct: number;
  uncertainPct: number;
  suspiciousPct: number;
}

export type TrustStatus =
  | "High Review Reliability"
  | "Moderate Review Reliability"
  | "Mixed Review Reliability"
  | "Low Review Reliability";

export interface AnalysisResult {
  productName?: string;
  productId?: string;
  marketplace?: string;
  inputSource?: string;
  isDemoDataset?: boolean;
  totalReviews: number;
  analysisDate: string;
  trustScore: number; // 0 - 100
  trustStatus: TrustStatus;
  reliabilityStatus: TrustStatus;
  originalRating: number;
  adjustedRating: number;
  classificationCounts: ClassificationCounts;
  sentimentCounts: SentimentDistribution;
  suspiciousPatternCounts: SuspiciousPatternMetrics;
  ratingDistribution: RatingDistribution[];
  timeline: TemporalDataPoint[];
  positiveTopics: TopicKeyword[];
  negativeTopics: TopicKeyword[];
  topPositiveTopics: TopicKeyword[];
  topNegativeTopics: TopicKeyword[];
  analyzedReviews: AnalyzedReview[];
  topSuspiciousReviews: AnalyzedReview[];
  // Backwards compatibility fields
  likelyGenuineCount: number;
  likelyGenuinePct: number;
  uncertainCount: number;
  uncertainPct: number;
  suspiciousCount: number;
  suspiciousPct: number;
  sentimentDistribution: SentimentDistribution;
  patterns: SuspiciousPatternMetrics;
  reviews: AnalyzedReview[];
}

export type ProductAnalysisSummary = AnalysisResult;
