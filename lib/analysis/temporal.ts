import { Review } from "@/types/review";
import { TemporalDataPoint } from "@/types/analysis";

export interface TemporalAnalysisSummary {
  dailyCounts: Map<string, number>;
  anomalyDates: Set<string>;
  timeline: TemporalDataPoint[];
  baselineMean: number;
  stdDev: number;
  anomalyThreshold: number;
  isSufficientData: boolean;
}

export interface ReviewTemporalResult {
  review_id: string;
  status: "Normal" | "Burst-associated" | "Insufficient temporal data";
  isAnomaly: boolean;
  dateReviewCount: number;
  dailyBaseline: number;
  reason?: string;
}

/**
 * Groups reviews by date, establishes a statistical baseline, and identifies temporal volume anomalies.
 * Note: Spikes are strictly labeled as "Temporal Anomaly" (e.g., promo launches, marketing spikes, or coordinated bursts).
 */
export function analyzeTemporalPatterns(reviews: Review[]): {
  summary: TemporalAnalysisSummary;
  reviewResults: Map<string, ReviewTemporalResult>;
} {
  const dailyCounts = new Map<string, number>();

  // 1. Calculate count per date
  for (const rev of reviews) {
    const rawDate = rev.review_date || "Unknown Date";
    const count = dailyCounts.get(rawDate) || 0;
    dailyCounts.set(rawDate, count + 1);
  }

  const sortedDates = Array.from(dailyCounts.keys()).sort();
  const countsArray = Array.from(dailyCounts.values());
  const activeDays = countsArray.length || 1;
  const totalReviews = countsArray.reduce((sum, val) => sum + val, 0);
  const baselineMean = totalReviews / activeDays;

  const reviewResults = new Map<string, ReviewTemporalResult>();

  // Edge Case: If only 1 date exists or dataset has < 6 reviews, baseline is insufficient
  if (activeDays <= 1 || reviews.length < 6) {
    const timeline: TemporalDataPoint[] = sortedDates.map((date) => ({
      date,
      count: dailyCounts.get(date)!,
      isAnomaly: false,
    }));

    for (const rev of reviews) {
      reviewResults.set(rev.review_id, {
        review_id: rev.review_id,
        status: "Insufficient temporal data",
        isAnomaly: false,
        dateReviewCount: dailyCounts.get(rev.review_date || "Unknown Date") || 1,
        dailyBaseline: Number(baselineMean.toFixed(1)),
        reason: undefined,
      });
    }

    return {
      summary: {
        dailyCounts,
        anomalyDates: new Set(),
        timeline,
        baselineMean: Number(baselineMean.toFixed(2)),
        stdDev: 0,
        anomalyThreshold: 999,
        isSufficientData: false,
      },
      reviewResults,
    };
  }

  // Calculate standard deviation across multiple days
  const variance =
    countsArray.reduce((acc, val) => acc + Math.pow(val - baselineMean, 2), 0) / activeDays;
  const stdDev = Math.sqrt(variance);

  // Anomaly threshold: Mean + 1.8 * Standard Deviation (minimum floor of 4 reviews on that date)
  const anomalyThreshold = Math.max(4, Math.round(baselineMean + 1.8 * stdDev));

  const anomalyDates = new Set<string>();
  const timeline: TemporalDataPoint[] = [];

  for (const date of sortedDates) {
    const count = dailyCounts.get(date)!;
    const isAnomaly = count >= anomalyThreshold && count >= 5;
    if (isAnomaly) {
      anomalyDates.add(date);
    }
    timeline.push({
      date,
      count,
      isAnomaly,
    });
  }

  // 3. Map results back to individual reviews
  for (const rev of reviews) {
    const date = rev.review_date || "Unknown Date";
    const dateCount = dailyCounts.get(date) || 1;
    const isAnomaly = anomalyDates.has(date);

    reviewResults.set(rev.review_id, {
      review_id: rev.review_id,
      status: isAnomaly ? "Burst-associated" : "Normal",
      isAnomaly,
      dateReviewCount: dateCount,
      dailyBaseline: Number(baselineMean.toFixed(1)),
      reason: isAnomaly
        ? `Temporal Anomaly: Submitted during a review burst (${dateCount} reviews on ${date} vs daily baseline of ${baselineMean.toFixed(1)}).`
        : undefined,
    });
  }

  return {
    summary: {
      dailyCounts,
      anomalyDates,
      timeline,
      baselineMean: Number(baselineMean.toFixed(2)),
      stdDev: Number(stdDev.toFixed(2)),
      anomalyThreshold,
      isSufficientData: true,
    },
    reviewResults,
  };
}
