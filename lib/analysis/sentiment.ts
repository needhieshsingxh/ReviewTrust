import { SentimentType } from "@/types/review";

// Curated sentiment lexicons for deterministic product review evaluation
const POSITIVE_WORDS = new Set([
  "great", "excellent", "good", "amazing", "outstanding", "superb", "flawless",
  "perfect", "love", "awesome", "solid", "reliable", "satisfied", "satisfying",
  "recommend", "recommended", "comfortable", "crisp", "clear", "pristine",
  "fast", "phenomenal", "pleased", "fantastic", "effective", "handy", "durable",
  "best", "top", "worth", "sturdy", "enjoyable", "seamless", "exceptional",
  "exceeded", "impressive", "brilliant", "fabulous", "unmatched", "superior"
]);

const NEGATIVE_WORDS = new Set([
  "bad", "terrible", "horrible", "awful", "poor", "worst", "broken", "failed",
  "useless", "junk", "waste", "disappointed", "disappointing", "died", "drops",
  "defective", "crashes", "uncomfortable", "squeaks", "hiss", "flimsy", "cheap",
  "avoid", "fake", "refused", "slow", "annoying", "cracked", "faulty", "scam",
  "damaged", "stopped", "garbage", "pathetic", "issue", "problems", "regret"
]);

const NEGATION_WORDS = new Set([
  "not", "never", "no", "hardly", "barely", "scarcely", "neither", "nor", "cannot", "cant", "without"
]);

const INTENSIFIER_WORDS = new Set([
  "very", "extremely", "super", "highly", "absolutely", "truly", "really", "so", "ultra", "100%"
]);

export interface SentimentAnalysisResult {
  sentiment: SentimentType;
  sentimentScore: number; // -1.0 to +1.0
  positiveWordCount: number;
  negativeWordCount: number;
  isExtremelyPolar: boolean;
}

/**
 * Deterministic lexicon-based sentiment analysis for e-commerce reviews.
 * Evaluates positive/negative tokens, negation prefixes, and intensifiers.
 */
export function analyzeSentiment(text: string): SentimentAnalysisResult {
  if (!text || typeof text !== "string" || text.trim().length === 0) {
    return {
      sentiment: "neutral",
      sentimentScore: 0,
      positiveWordCount: 0,
      negativeWordCount: 0,
      isExtremelyPolar: false,
    };
  }

  // Clean and tokenize into lowercase words
  const tokens = text
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 0);

  let positiveScore = 0;
  let negativeScore = 0;
  let positiveWordCount = 0;
  let negativeWordCount = 0;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const prevToken = i > 0 ? tokens[i - 1] : "";
    const isNegated = NEGATION_WORDS.has(prevToken);
    const isIntensified = i > 0 && INTENSIFIER_WORDS.has(prevToken);
    const multiplier = isIntensified ? 1.5 : 1.0;

    if (POSITIVE_WORDS.has(token)) {
      if (isNegated) {
        negativeScore += 1.0 * multiplier;
        negativeWordCount++;
      } else {
        positiveScore += 1.0 * multiplier;
        positiveWordCount++;
      }
    } else if (NEGATIVE_WORDS.has(token)) {
      if (isNegated) {
        positiveScore += 0.8 * multiplier;
        positiveWordCount++;
      } else {
        negativeScore += 1.0 * multiplier;
        negativeWordCount++;
      }
    }
  }

  const totalHits = positiveScore + negativeScore;
  let sentimentScore = 0;

  if (totalHits > 0) {
    const rawDiff = positiveScore - negativeScore;
    sentimentScore = Number((rawDiff / totalHits).toFixed(2));
  }

  let sentiment: SentimentType = "neutral";
  if (sentimentScore >= 0.15) {
    sentiment = "positive";
  } else if (sentimentScore <= -0.15) {
    sentiment = "negative";
  }

  const isExtremelyPolar =
    (sentimentScore >= 0.75 && positiveWordCount >= 3) ||
    (sentimentScore <= -0.75 && negativeWordCount >= 3);

  return {
    sentiment,
    sentimentScore,
    positiveWordCount,
    negativeWordCount,
    isExtremelyPolar,
  };
}
