import { Review } from "@/types/review";
import { TopicKeyword } from "@/types/analysis";
import { normalizeText } from "./similarity";

const STOPWORDS = new Set([
  "the", "and", "a", "an", "in", "on", "at", "to", "for", "of", "with", "as",
  "by", "that", "this", "it", "is", "was", "are", "were", "be", "been", "have",
  "has", "had", "do", "does", "did", "but", "if", "or", "because", "so", "my",
  "i", "me", "we", "our", "you", "your", "they", "them", "their", "he", "she",
  "from", "about", "into", "through", "after", "over", "between", "out", "very",
  "more", "some", "such", "no", "not", "only", "own", "same", "than", "too",
  "can", "will", "just", "should", "now", "also", "all", "any", "these", "item",
  "product", "reviews", "review", "verified", "purchase"
]);

/**
 * Extracts frequent topic keywords and bi-grams from positive (rating >= 4) and negative (rating <= 2) reviews.
 */
export function extractTopics(reviews: Review[]): {
  positiveTopics: TopicKeyword[];
  negativeTopics: TopicKeyword[];
} {
  const posCounts = new Map<string, number>();
  const negCounts = new Map<string, number>();

  for (const rev of reviews) {
    const isPos = rev.rating >= 4;
    const isNeg = rev.rating <= 2;
    if (!isPos && !isNeg) continue;

    const words = normalizeText(rev.review_text)
      .split(" ")
      .filter((w) => w.length > 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w));

    const targetMap = isPos ? posCounts : negCounts;

    // Single words
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      targetMap.set(word, (targetMap.get(word) || 0) + 1);

      // Bi-grams (2-word phrases like "battery life", "noise cancellation")
      if (i < words.length - 1) {
        const nextWord = words[i + 1];
        if (!STOPWORDS.has(nextWord)) {
          const phrase = `${word} ${nextWord}`;
          targetMap.set(phrase, (targetMap.get(phrase) || 0) + 1);
        }
      }
    }
  }

  const formatTop = (map: Map<string, number>, limit: number = 8): TopicKeyword[] => {
    return Array.from(map.entries())
      .map(([word, count]) => ({ word, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  };

  return {
    positiveTopics: formatTop(posCounts),
    negativeTopics: formatTop(negCounts),
  };
}
