"""Lexicons ported from the TypeScript prototype."""

POSITIVE_WORDS = frozenset(("great", "excellent", "good", "amazing", "outstanding", "superb", "flawless",
  "perfect", "love", "awesome", "solid", "reliable", "satisfied", "satisfying",
  "recommend", "recommended", "comfortable", "crisp", "clear", "pristine",
  "fast", "phenomenal", "pleased", "fantastic", "effective", "handy", "durable",
  "best", "top", "worth", "sturdy", "enjoyable", "seamless", "exceptional",
  "exceeded", "impressive", "brilliant", "fabulous", "unmatched", "superior"))

NEGATIVE_WORDS = frozenset(("bad", "terrible", "horrible", "awful", "poor", "worst", "broken", "failed",
  "useless", "junk", "waste", "disappointed", "disappointing", "died", "drops",
  "defective", "crashes", "uncomfortable", "squeaks", "hiss", "flimsy", "cheap",
  "avoid", "fake", "refused", "slow", "annoying", "cracked", "faulty", "scam",
  "damaged", "stopped", "garbage", "pathetic", "issue", "problems", "regret"))

NEGATION_WORDS = frozenset(("not", "never", "no", "hardly", "barely", "scarcely", "neither", "nor", "cannot", "cant", "without"))

INTENSIFIER_WORDS = frozenset(("very", "extremely", "super", "highly", "absolutely", "truly", "really", "so", "ultra", "100%"))

PROMOTIONAL_KEYWORDS = frozenset(("discount", "promo", "code", "coupon", "offer", "voucher", "click here",
  "click my profile", "buy now", "cashback", "affiliate", "whatsapp",
  "telegram", "dm for", "vibe100"))

STOPWORDS = frozenset(("the", "and", "a", "an", "in", "on", "at", "to", "for", "of", "with", "as",
  "by", "that", "this", "it", "is", "was", "are", "were", "be", "been", "have",
  "has", "had", "do", "does", "did", "but", "if", "or", "because", "so", "my",
  "i", "me", "we", "our", "you", "your", "they", "them", "their", "he", "she",
  "from", "about", "into", "through", "after", "over", "between", "out", "very",
  "more", "some", "such", "no", "not", "only", "own", "same", "than", "too",
  "can", "will", "just", "should", "now", "also", "all", "any", "these", "item",
  "product", "reviews", "review", "verified", "purchase"))
