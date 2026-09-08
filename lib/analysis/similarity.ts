import { Review } from "@/types/review";

export interface SimilarityConfig {
  exactDuplicateThreshold: number; // 0.95
  highSimilarityThreshold: number;  // 0.75
  mediumSimilarityThreshold: number;// 0.50
}

export const DEFAULT_SIMILARITY_CONFIG: SimilarityConfig = {
  exactDuplicateThreshold: 0.92,
  highSimilarityThreshold: 0.85,
  mediumSimilarityThreshold: 0.55,
};

export interface ReviewSimilarityResult {
  review_id: string;
  similarityScore: number; // 0 to 1
  level: "High" | "Medium" | "Low";
  similarReviewIds: string[];
  clusterSize: number;
  duplicateFlag: boolean;
}

/**
 * Normalizes text for similarity comparison (strips punctuation, trims whitespace, lowercases).
 */
export function normalizeText(text: string): string {
  return (text || "")
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Tokenizes text into a set of unique word tokens and word 2-grams for rich structural comparison.
 */
function getTokensAndBiGrams(text: string): Set<string> {
  const normalized = normalizeText(text);
  const words = normalized.split(" ").filter((w) => w.length > 0);
  const tokenSet = new Set<string>();

  for (let i = 0; i < words.length; i++) {
    tokenSet.add(words[i]);
    if (i < words.length - 1) {
      tokenSet.add(`${words[i]}_${words[i + 1]}`);
    }
  }

  return tokenSet;
}

/**
 * Calculates Jaccard similarity index between two token sets.
 * J(A, B) = |A ∩ B| / |A ∪ B|
 */
export function calculateJaccardSimilarity(tokensA: Set<string>, tokensB: Set<string>): number {
  if (tokensA.size === 0 && tokensB.size === 0) return 1.0;
  if (tokensA.size === 0 || tokensB.size === 0) return 0.0;

  let intersectionCount = 0;
  tokensA.forEach((token) => {
    if (tokensB.has(token)) {
      intersectionCount++;
    }
  });

  const unionCount = tokensA.size + tokensB.size - intersectionCount;
  if (unionCount === 0) return 0;

  return Number((intersectionCount / unionCount).toFixed(3));
}

/**
 * Analyzes textual similarity and duplicate patterns across an entire list of reviews.
 */
export function analyzeBatchSimilarity(
  reviews: Review[],
  config: SimilarityConfig = DEFAULT_SIMILARITY_CONFIG
): Map<string, ReviewSimilarityResult> {
  const results = new Map<string, ReviewSimilarityResult>();
  const tokenCache = new Map<string, { normalized: string; tokens: Set<string> }>();

  // Precompute tokens and normalized forms
  for (const rev of reviews) {
    const norm = normalizeText(rev.review_text);
    const tokens = getTokensAndBiGrams(rev.review_text);
    tokenCache.set(rev.review_id, { normalized: norm, tokens });
  }

  // Compare every pair of reviews
  for (let i = 0; i < reviews.length; i++) {
    const current = reviews[i];
    const currentData = tokenCache.get(current.review_id)!;
    const similarIds: string[] = [];
    let maxSimilarity = 0;

    for (let j = 0; j < reviews.length; j++) {
      if (i === j) continue;
      const other = reviews[j];
      const otherData = tokenCache.get(other.review_id)!;

      // Check exact duplicate string match
      if (
        currentData.normalized.length > 10 &&
        currentData.normalized === otherData.normalized
      ) {
        similarIds.push(other.review_id);
        maxSimilarity = Math.max(maxSimilarity, 1.0);
        continue;
      }

      // Check n-gram / token Jaccard similarity
      const similarity = calculateJaccardSimilarity(currentData.tokens, otherData.tokens);
      if (similarity >= config.highSimilarityThreshold) {
        similarIds.push(other.review_id);
        maxSimilarity = Math.max(maxSimilarity, similarity);
      } else if (similarity > maxSimilarity) {
        maxSimilarity = similarity;
      }
    }

    let level: "High" | "Medium" | "Low" = "Low";
    if (maxSimilarity >= config.highSimilarityThreshold) {
      level = "High";
    } else if (maxSimilarity >= config.mediumSimilarityThreshold) {
      level = "Medium";
    }

    const duplicateFlag = maxSimilarity >= config.exactDuplicateThreshold && similarIds.length > 0;

    results.set(current.review_id, {
      review_id: current.review_id,
      similarityScore: maxSimilarity,
      level,
      similarReviewIds: similarIds,
      clusterSize: similarIds.length + 1,
      duplicateFlag,
    });
  }

  return results;
}
