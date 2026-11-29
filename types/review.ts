export interface Review {
  review_id: string;
  review_text: string;
  rating: number;
  review_date?: string;
  reviewer_id?: string;
  product_id?: string;
  helpful_votes?: number;
  verified_purchase?: boolean;
}

export type ReviewClassification = "Likely Genuine" | "Uncertain" | "Suspicious";

export type SentimentType = "positive" | "neutral" | "negative";
