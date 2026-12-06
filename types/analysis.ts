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
    dateReviewCount: number | null;
    dailyBaseline: number | null;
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

export interface ModelEvidence {
  term: string;
  direction: "raises" | "lowers";
}

export interface ScreeningPolicy {
  method: "ml-only";
  threshold: number;
  source: string;
}

export interface HeuristicCoverage {
  similarity: boolean;
  temporal: boolean;
  reviewerRatings: boolean;
  reviewerVelocity: boolean;
}

export interface AnalyzedReview extends Review {
  languageProcessing?: LanguageProcessing;
  translatedText?: string;
  heuristicCoverage?: HeuristicCoverage;
  mlScore?: number;
  heuristicScore?: number;
  modelEvidence?: ModelEvidence[];
  suspicionScore: number; // 0 to 100
  classification: ReviewClassification;
  sentiment: SentimentType;
  sentimentScore: number;
  mainReasons: string[];
  signals: ReviewSignals;
}

export type LanguageProcessing = {
  language: string;
  detector: string;
} & (
  | { status: "direct" }
  | { status: "translated"; provider: string; modelVersion: string }
  | { status: "unassessed"; reason: string }
);

export type UnassessedReview = Review & {
  languageProcessing: Extract<LanguageProcessing, { status: "unassessed" }>;
};

export interface LanguageCoverage {
  received: number;
  direct: number;
  translated: number;
  unassessed: number;
  languages: Record<string, number>;
  translators: Record<string, number>;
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
  | "Low Review Reliability"
  | "Experimental indicator"
  | "Unavailable";

export interface ReviewAcquisition {
  provider: string;
  sourceName: string;
  productUrl: string;
  retrievedAt: string;
  acquisitionMode?: "completed-run";
  providerFinishedAt?: string;
  reviewLimit: number;
  providerRows: number;
  retrievedCount: number;
  cacheHit: boolean;
  requestCostUsd: number | null;
  providerReviewRows?: number;
  providerStatus?: string;
  providerReason?: string;
  providerUnits?: number;
  partial?: boolean;
  sampleScope?: string;
  listingRating?: number;
  listingRatingCount?: number;
  listingReviewCount?: number;
  listingPrice?: string;
  listingImageUrl?: string;
}

export interface ReviewArchive {
  sourceName: string;
  sourceUrl: string;
  licenseUrl?: string;
  release: string;
  collectionPeriod: string;
  datasetChecksum: string;
  productUrl: string;
  archivedReviewCount: number;
  reviewDateFrom: string;
  reviewDateThrough: string;
}

export interface AnalysisResult {
  id?: string;
  modelName?: string;
  modelDataset?: string;
  modelPositiveLabel?: string;
  datasetDigest?: string;
  scoringVersion?: string;
  screening?: ScreeningPolicy;
  provenance?: string;
  reviewArchive?: ReviewArchive;
  reviewAcquisition?: ReviewAcquisition;
  productName?: string;
  productId?: string;
  marketplace?: string;
  inputSource?: string;
  analysisSource?: "website" | "browser_extension";
  isDemoDataset?: boolean;
  totalReviews: number;
  languageCoverage?: LanguageCoverage;
  unassessedReviews?: UnassessedReview[];
  analysisDate: string;
  trustScore: number | null; // 0 - 100
  trustStatus: TrustStatus;
  reliabilityStatus: TrustStatus;
  originalRating: number | null;
  adjustedRating: number | null;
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
