"use client";

import React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { screeningLabel } from "@/lib/screening";
import { useAnalysis } from "@/context/AnalysisContext";
import { ReviewText } from "@/components/ReviewLanguage";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Copy,
  FileText,
  HelpCircle,
  Info,
  Scale,
  ThumbsUp,
  Users,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PanelSkeleton } from "@/components/ui/Skeleton";
import { buttonStyles } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

export default function ReviewDetailPage() {
  const params = useParams();
  const router = useRouter();
  const reviewId = (params?.id as string) || "";
  const { analysisResult, status, error } = useAnalysis();

  const review = analysisResult?.analyzedReviews.find((item) => item.review_id === reviewId);
  const unassessed = analysisResult?.unassessedReviews?.find((item) => item.review_id === reviewId);

  if (status === "restoring") {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <PanelSkeleton label="Opening the active analysis…" lines={4} />
      </div>
    );
  }

  if (!review && unassessed) {
    return (
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6">
        <Link href="/dashboard" className={buttonStyles({ variant: "ghost", size: "sm" })}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Dashboard</span>
        </Link>
        <Card className="p-6 space-y-4">
          <div className="space-y-1">
            <Badge tone="warning">Not assessed by screening model</Badge>
            <h1 className="text-xl font-semibold text-foreground">Unassessed review</h1>
            <p className="text-sm text-muted-foreground">
              {unassessed.languageProcessing.reason} This review has no screening score.
            </p>
          </div>
          <p className="font-mono text-xs tabular-nums text-foreground">
            {unassessed.review_id} · Original rating {unassessed.rating}/5
          </p>
          <ReviewText original={unassessed.review_text} processing={unassessed.languageProcessing} />
        </Card>
      </div>
    );
  }

  if (!review) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          icon={<HelpCircle className="h-6 w-6" aria-hidden="true" />}
          title="Review Record Not Found"
          description={error || `Review ${reviewId} is unavailable in the active analysis.`}
          actions={
            <Link href="/dashboard" className={buttonStyles({ variant: "primary", size: "md" })}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to Dashboard</span>
            </Link>
          }
        />
      </div>
    );
  }

  const { signals, suspicionScore, classification, sentiment, sentimentScore, mainReasons } = review;
  const screening = analysisResult?.screening;
  const coverage = review.heuristicCoverage;
  const coverageChecks = coverage
    ? ([
        ["Text similarity", coverage.similarity],
        ["Temporal cadence", coverage.temporal],
        ["Reviewer rating concentration", coverage.reviewerRatings],
        ["Reviewer posting velocity", coverage.reviewerVelocity],
      ] as const)
    : [];

  const assessmentTone =
    classification === "Likely Genuine" ? "positive" : classification === "Uncertain" ? "warning" : "negative";

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <Link href="/dashboard" className={buttonStyles({ variant: "ghost", size: "sm" })}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Dashboard</span>
        </Link>
        <span className="font-mono text-xs text-muted-foreground">
          Review Identifier: {review.review_id}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="p-5 sm:p-6 lg:col-span-8 space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Review Content</span>
              <span className="tabular-nums">
                {signals.reviewLength.wordCount} words{review.translatedText ? " in screened English text" : ""}
              </span>
            </div>
            <ReviewText
              key={review.review_id}
              original={review.review_text}
              translated={review.translatedText}
              processing={review.languageProcessing}
            />
          </div>

          <div className="space-y-3 border-t border-border pt-5">
            <h2 className="text-xs font-semibold text-foreground">Review Metadata</h2>
            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-background/60 p-3">
                <span className="block text-[11px] text-muted-foreground">Assigned Rating</span>
                <span className="mt-1 block font-semibold tabular-nums text-foreground">
                  {review.rating} / 5
                </span>
              </div>

              <div className="rounded-lg border border-border bg-background/60 p-3">
                <span className="block text-[11px] text-muted-foreground">Review Date</span>
                <span className="mt-1 flex items-center gap-1.5 font-semibold tabular-nums text-foreground">
                  <Calendar className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>{review.review_date || "N/A"}</span>
                </span>
              </div>

              <div className="rounded-lg border border-border bg-background/60 p-3">
                <span className="block text-[11px] text-muted-foreground">Verified Purchase</span>
                <span
                  className={cn(
                    "mt-1 flex items-center gap-1.5 font-semibold",
                    review.verified_purchase === true
                      ? "text-positive-text"
                      : review.verified_purchase === false
                        ? "text-warning-text"
                        : "text-muted-foreground",
                  )}
                >
                  {review.verified_purchase === true ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Verified</span>
                    </>
                  ) : review.verified_purchase === false ? (
                    <>
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Unverified</span>
                    </>
                  ) : (
                    "Unavailable"
                  )}
                </span>
              </div>

              <div className="rounded-lg border border-border bg-background/60 p-3">
                <span className="block text-[11px] text-muted-foreground">Reviewer ID</span>
                <span className="mt-1 block truncate font-mono font-medium text-foreground">
                  {review.reviewer_id || "Unavailable"}
                </span>
              </div>

              <div className="rounded-lg border border-border bg-background/60 p-3">
                <span className="block text-[11px] text-muted-foreground">Product ID</span>
                <span className="mt-1 block truncate font-mono font-medium text-foreground">
                  {review.product_id || analysisResult?.productId || "Unavailable"}
                </span>
              </div>

              <div className="rounded-lg border border-border bg-background/60 p-3">
                <span className="block text-[11px] text-muted-foreground">Helpful Votes</span>
                <span className="mt-1 flex items-center gap-1.5 font-semibold tabular-nums text-foreground">
                  <ThumbsUp className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>{review.helpful_votes ?? "Unavailable"}</span>
                </span>
              </div>
            </div>
          </div>
        </Card>

        <Card className="flex flex-col justify-between p-5 sm:p-6 lg:col-span-4 space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
              <span className="text-xs font-semibold text-foreground">System Assessment</span>
              <Badge tone={assessmentTone}>{screeningLabel(classification, screening)}</Badge>
            </div>

            <div className="py-5 text-center">
              <p className="text-xs text-muted-foreground">
                {screening ? "ML screening score" : "Historical suspicion score"}
              </p>
              <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums text-foreground">
                {suspicionScore.toFixed(1)}{" "}
                <span className="font-mono text-base font-normal text-muted-foreground">/ 100</span>
              </p>
              <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-elevated">
                <div
                  className={cn(
                    "h-full rounded-full transition-ui",
                    classification === "Likely Genuine"
                      ? "bg-positive"
                      : classification === "Uncertain"
                        ? "bg-warning"
                        : "bg-negative",
                  )}
                  style={{ width: `${suspicionScore}%` }}
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5 rounded-lg border border-border bg-background/60 p-3.5 text-xs text-muted-foreground">
            <p>
              {analysisResult?.modelName} {screening ? "score" : "component (65%)"}{" "}
              <strong className="font-mono tabular-nums text-foreground">
                {review.mlScore?.toFixed(2) ?? "Unavailable"}
              </strong>
            </p>
            <p>
              Heuristic {screening ? "points" : "component (35%)"}{" "}
              <strong className="font-mono tabular-nums text-foreground">
                {review.heuristicScore ?? "Unavailable"}
              </strong>
            </p>
            {analysisResult?.modelDataset && <p>Calibrated on {analysisResult.modelDataset}.</p>}
            <p className="pb-1">
              {analysisResult?.modelPositiveLabel && `Model positive label: ${analysisResult.modelPositiveLabel}. `}
              {screening ? "The model score is used for screening." : "The combined score is a historical research indicator."}
            </p>
            {screening ? (
              <p className="border-t border-border pt-2">
                Flagged at {screening.threshold}/100 or above using the unrounded score. {screening.source}.
              </p>
            ) : (
              <p className="border-t border-border pt-2">
                Historical bands: 0–39 Likely Genuine · 40–69 Uncertain · 70–100 Suspicious.
              </p>
            )}
          </div>
        </Card>
      </div>

      <section aria-labelledby="signals-heading" className="space-y-4">
        <div>
          <h2 id="signals-heading" className="text-base font-semibold text-foreground">
            Evaluated Review Signals
          </h2>
          <p className="text-xs text-muted-foreground">
            Heuristics describe available evidence. A check can have insufficient observations or run without finding a trigger.
          </p>
        </div>

        {coverage && (
          <dl className="grid grid-cols-1 gap-2 rounded-xl border border-border bg-surface p-3.5 text-xs min-[380px]:grid-cols-2 sm:grid-cols-4">
            {coverageChecks.map(([label, available]) => (
              <div key={label} className="rounded-lg bg-elevated/50 px-3 py-2">
                <dt className="font-medium text-foreground">{label}</dt>
                <dd className="text-muted-foreground">{available ? "Assessed" : "Insufficient observations"}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <Copy className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
                <span>Text Similarity</span>
              </span>
              <Badge
                tone={
                  coverage?.similarity === false
                    ? "neutral"
                    : signals.textSimilarity.duplicateFlag
                      ? "negative"
                      : signals.textSimilarity.level === "High"
                        ? "warning"
                        : "positive"
                }
              >
                {coverage?.similarity === false
                  ? "Unavailable"
                  : signals.textSimilarity.duplicateFlag
                    ? "Duplicate Detected"
                    : `${signals.textSimilarity.level} (${(signals.textSimilarity.score * 100).toFixed(0)}%)`}
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {coverage?.similarity === false
                ? "A comparable batch review is required to check wording overlap."
                : signals.textSimilarity.duplicateFlag
                  ? `Matched duplicate template with ${signals.textSimilarity.similarReviewIds.length} other review(s) in active dataset.`
                  : signals.textSimilarity.level === "High"
                    ? `High token overlap with cluster of ${signals.textSimilarity.clusterSize} reviews.`
                    : "No strong wording overlap was detected in this batch."}
            </p>
          </Card>

          <Card className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <Scale className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
                <span>Sentiment Polarity</span>
              </span>
              <Badge tone={sentiment === "positive" ? "positive" : sentiment === "neutral" ? "neutral" : "negative"}>
                <span className="capitalize tabular-nums">
                  {sentiment} ({sentimentScore > 0 ? `+${sentimentScore}` : sentimentScore})
                </span>
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Lexicon evaluation: {signals.sentiment.positiveWordCount} positive term(s),{" "}
              {signals.sentiment.negativeWordCount} negative term(s).
            </p>
          </Card>

          <Card className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <AlertTriangle className="h-3.5 w-3.5 text-warning-text" aria-hidden="true" />
                <span>Rating Consistency</span>
              </span>
              <Badge tone={signals.ratingMismatch.isMismatch ? "negative" : "positive"}>
                {signals.ratingMismatch.isMismatch ? "Contradiction Flagged" : "Consistent"}
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {signals.ratingMismatch.reason ||
                "Assigned numerical star rating aligns with sentiment expressed in review text."}
            </p>
          </Card>

          <Card className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <FileText className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
                <span>Length & Phrasing</span>
              </span>
              <Badge
                tone={
                  signals.reviewLength.hasPromotionalLanguage || signals.reviewLength.hasRepetitivePhrases
                    ? "negative"
                    : "neutral"
                }
              >
                <span className="tabular-nums">
                  {signals.reviewLength.wordCount} Words ({signals.reviewLength.status})
                </span>
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {signals.reviewLength.reason ||
                "Standard descriptive length without promotional keywords or token repetition."}
            </p>
          </Card>

          <Card className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <Calendar className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
                <span>Temporal Cadence</span>
              </span>
              <Badge tone={signals.temporalPattern.isAnomaly ? "negative" : "neutral"}>
                {signals.temporalPattern.status}
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {signals.temporalPattern.reason ||
                (signals.temporalPattern.status === "Insufficient temporal data"
                  ? "Insufficient timeline data in dataset to establish a daily volume baseline."
                  : `The date did not reach the burst threshold in this batch (${signals.temporalPattern.dateReviewCount} reviews).`)}
            </p>
          </Card>

          <Card className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <Users className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
                <span>Reviewer Behaviour</span>
              </span>
              <Badge tone={signals.reviewerActivity.status === "Unusual" ? "negative" : "neutral"}>
                {coverage && !coverage.reviewerRatings && !coverage.reviewerVelocity
                  ? "Insufficient observations"
                  : signals.reviewerActivity.status}
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {signals.reviewerActivity.reason ||
                (signals.reviewerActivity.status === "Unavailable"
                  ? "Reviewer identifier unavailable for this record."
                  : `This batch contains ${signals.reviewerActivity.totalReviewsByUser || 1} review(s) with average rating ${signals.reviewerActivity.avgUserRating || review.rating}/5.`)}
            </p>
          </Card>
        </div>
      </section>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-primary-text" aria-hidden="true" />
            <CardTitle>Heuristic evidence</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="space-y-2 text-xs">
            {mainReasons.map((reason, i) => (
              <li key={i} className="flex items-start gap-2.5 text-foreground">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <span>{reason}</span>
              </li>
            ))}
          </ul>

          <div className="space-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
            <h3 className="font-semibold text-foreground">Model evidence</h3>
            <p>Terms with the strongest directional influence on the base model for this review.</p>
            {review.modelEvidence?.length ? (
              <ul className="flex flex-wrap gap-2 pt-1">
                {review.modelEvidence.map((item) => (
                  <li key={item.term}>
                    <Badge tone={item.direction === "raises" ? "negative" : "positive"}>
                      <strong>{item.term}</strong> {item.direction} suspicion
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No informative terms were identified by the model.</p>
            )}
          </div>

          <div className="flex justify-end border-t border-border pt-4">
            <button
              type="button"
              onClick={() => router.push("/dashboard")}
              className={buttonStyles({ variant: "secondary", size: "sm" })}
            >
              Back to Dashboard
            </button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
