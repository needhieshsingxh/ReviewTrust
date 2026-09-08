const PROMOTIONAL_KEYWORDS = [
  "discount", "promo", "code", "coupon", "offer", "voucher", "click here",
  "click my profile", "buy now", "cashback", "affiliate", "whatsapp",
  "telegram", "dm for", "vibe100"
];

export interface LengthRepetitionResult {
  status: "Normal" | "Unusually Short" | "Unusually Long";
  wordCount: number;
  hasPromotionalLanguage: boolean;
  hasRepetitivePhrases: boolean;
  reason?: string;
}

/**
 * Analyzes review length, extreme brevity, phrase repetition, and promotional spam signals.
 */
export function analyzeLengthAndRepetition(text: string): LengthRepetitionResult {
  if (!text || typeof text !== "string") {
    return {
      status: "Unusually Short",
      wordCount: 0,
      hasPromotionalLanguage: false,
      hasRepetitivePhrases: false,
      reason: "Empty review text provided.",
    };
  }

  const rawWords = text.trim().split(/\s+/).filter((w) => w.length > 0);
  const wordCount = rawWords.length;
  const lowerText = text.toLowerCase();

  // Check promotional keywords
  let hasPromotionalLanguage = false;
  for (const promo of PROMOTIONAL_KEYWORDS) {
    if (lowerText.includes(promo)) {
      hasPromotionalLanguage = true;
      break;
    }
  }

  // Check repetitive words (e.g. "nice nice nice nice" or "best ever best ever")
  let hasRepetitivePhrases = false;
  const wordFrequencies = new Map<string, number>();
  for (const w of rawWords) {
    const cleanWord = w.toLowerCase().replace(/[^\w]/g, "");
    if (cleanWord.length > 1) {
      const count = (wordFrequencies.get(cleanWord) || 0) + 1;
      wordFrequencies.set(cleanWord, count);
      // If a single word makes up more than 35% of a review with >= 4 words
      if (wordCount >= 4 && count / wordCount > 0.35) {
        hasRepetitivePhrases = true;
      }
    }
  }

  let status: "Normal" | "Unusually Short" | "Unusually Long" = "Normal";
  if (wordCount <= 4) {
    status = "Unusually Short";
  } else if (wordCount > 220) {
    status = "Unusually Long";
  }

  const reasons: string[] = [];
  if (status === "Unusually Short") {
    reasons.push(`Unusually brief review (${wordCount} words) providing minimal descriptive detail.`);
  }
  if (hasRepetitivePhrases) {
    reasons.push("Excessive token repetition detected in review copy.");
  }
  if (hasPromotionalLanguage) {
    reasons.push("Contains promotional vocabulary or discount coupon solicitations.");
  }

  return {
    status,
    wordCount,
    hasPromotionalLanguage,
    hasRepetitivePhrases,
    reason: reasons.length > 0 ? reasons.join(" ") : undefined,
  };
}
