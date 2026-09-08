import { Review } from "@/types/review";

export interface ReviewerMetrics {
  reviewer_id: string;
  totalReviews: number;
  distinctProducts: number;
  avgRating: number;
  fiveStarCount: number;
  distinctDates: number;
  isHighVelocity: boolean;
}

export interface ReviewerActivityResult {
  status: "Normal" | "Unusual" | "Unavailable";
  totalReviewsByUser?: number;
  reviewsPerDay?: number;
  avgUserRating?: number;
  ratingConcentration?: number; // e.g. 1.0 = 100% identical ratings
  reason?: string;
}

/**
 * Analyzes reviewer behavioral patterns and multi-review velocity across the dataset.
 */
export function analyzeReviewerActivity(
  reviews: Review[]
): Map<string, ReviewerActivityResult> {
  const reviewerProfiles = new Map<string, {
    reviews: Review[];
    ratings: number[];
    products: Set<string>;
    dates: Set<string>;
  }>();

  // 1. Group records by reviewer_id
  for (const rev of reviews) {
    if (!rev.reviewer_id || rev.reviewer_id.trim().length === 0) continue;
    const profile = reviewerProfiles.get(rev.reviewer_id) || {
      reviews: [],
      ratings: [],
      products: new Set<string>(),
      dates: new Set<string>(),
    };
    profile.reviews.push(rev);
    profile.ratings.push(rev.rating);
    if (rev.product_id) profile.products.add(rev.product_id);
    if (rev.review_date) profile.dates.add(rev.review_date);
    reviewerProfiles.set(rev.reviewer_id, profile);
  }

  // 2. Compute metrics per review
  const results = new Map<string, ReviewerActivityResult>();

  for (const rev of reviews) {
    if (!rev.reviewer_id || rev.reviewer_id.trim().length === 0) {
      results.set(rev.review_id, {
        status: "Unavailable",
        reason: "Reviewer profile metadata unavailable for this record.",
      });
      continue;
    }

    const profile = reviewerProfiles.get(rev.reviewer_id);
    if (!profile) {
      results.set(rev.review_id, {
        status: "Normal",
        totalReviewsByUser: 1,
        avgUserRating: rev.rating,
      });
      continue;
    }

    const totalUserReviews = profile.reviews.length;
    const avgRating = Number(
      (profile.ratings.reduce((sum, r) => sum + r, 0) / totalUserReviews).toFixed(2)
    );
    const dateCount = Math.max(1, profile.dates.size);
    const reviewsPerDay = Number((totalUserReviews / dateCount).toFixed(2));

    // Calculate rating concentration (e.g. all 5-star)
    const countSameRating = profile.ratings.filter((r) => r === rev.rating).length;
    const ratingConcentration = Number((countSameRating / totalUserReviews).toFixed(2));

    // Flag as unusual if a single reviewer submitted >= 5 reviews in this batch or has extreme velocity
    const isUnusual =
      (totalUserReviews >= 5 && ratingConcentration >= 0.85) ||
      (totalUserReviews >= 4 && reviewsPerDay >= 3.0);

    let reason: string | undefined = undefined;
    if (isUnusual) {
      reason = `This reviewer posted ${totalUserReviews} reviews within a short time window with high rating uniformity (${(ratingConcentration * 100).toFixed(0)}% identical ratings).`;
    }

    results.set(rev.review_id, {
      status: isUnusual ? "Unusual" : "Normal",
      totalReviewsByUser: totalUserReviews,
      reviewsPerDay,
      avgUserRating: avgRating,
      ratingConcentration,
      reason,
    });
  }

  return results;
}
