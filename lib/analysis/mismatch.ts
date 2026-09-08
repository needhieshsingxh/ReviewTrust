import { SentimentAnalysisResult } from "./sentiment";

export interface RatingMismatchResult {
  isMismatch: boolean;
  severity: "High" | "Medium" | "None";
  reason?: string;
}

/**
 * Evaluates potential contradictions between assigned numerical star rating and expressed sentiment.
 */
export function checkRatingMismatch(
  rating: number,
  sentimentResult: SentimentAnalysisResult
): RatingMismatchResult {
  const { sentiment, sentimentScore, positiveWordCount, negativeWordCount } = sentimentResult;

  // Case 1: 5-Star Rating paired with Negative Sentiment (Severe Contradiction)
  if (rating === 5 && (sentiment === "negative" || sentimentScore <= -0.25 || negativeWordCount >= 2)) {
    return {
      isMismatch: true,
      severity: "High",
      reason: "5-star rating conflicts strongly with negative review language.",
    };
  }

  // Case 2: 4-Star Rating paired with Predominantly Negative Sentiment (Moderate Mismatch)
  if (rating === 4 && sentimentScore <= -0.40 && negativeWordCount >= 2) {
    return {
      isMismatch: true,
      severity: "Medium",
      reason: "4-star rating conflicts with critical review language.",
    };
  }

  // Case 3: 1-Star Rating paired with Positive Sentiment (Severe Contradiction)
  if (rating === 1 && (sentiment === "positive" || sentimentScore >= 0.25 || positiveWordCount >= 2)) {
    return {
      isMismatch: true,
      severity: "High",
      reason: "1-star rating conflicts strongly with glowing positive review language.",
    };
  }

  // Case 4: 2-Star Rating paired with Predominantly Positive Sentiment (Moderate Mismatch)
  if (rating === 2 && sentimentScore >= 0.40 && positiveWordCount >= 2) {
    return {
      isMismatch: true,
      severity: "Medium",
      reason: "2-star rating conflicts with predominantly positive review language.",
    };
  }

  // Case 5: Normal aligned ratings (e.g. 1 star + negative sentiment, or 5 stars + positive sentiment)
  return {
    isMismatch: false,
    severity: "None",
  };
}
