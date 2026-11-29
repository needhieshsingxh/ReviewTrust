"use client";

import React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { screeningLabel } from "@/lib/screening";
import { useAnalysis } from "@/context/AnalysisContext";
import { ReviewText } from "@/components/ReviewLanguage";
import {
  ArrowLeft,
  AlertTriangle,
  Copy,
  Scale,
  Calendar,
  Users,
  FileText,
  CheckCircle2,
  XCircle,
  HelpCircle,
  ThumbsUp,
  Info,
} from "lucide-react";

export default function ReviewDetailPage() {
  const params = useParams();
  const router = useRouter();
  const reviewId = (params?.id as string) || "";
  const { analysisResult, status, error } = useAnalysis();

  const review = analysisResult?.analyzedReviews.find((item) => item.review_id === reviewId);
  const unassessed = analysisResult?.unassessedReviews?.find((item) => item.review_id === reviewId);
  if (status === "restoring") {
    return <p role="status" className="mx-auto max-w-4xl px-4 py-16 text-center">Opening the active analysis…</p>;
  }

  if (!review && unassessed) {
    return <div className="mx-auto max-w-4xl space-y-4 px-4 py-10">
      <Link href="/dashboard" className="text-sm font-semibold text-primary hover:underline">Back to Dashboard</Link>
      <section className="space-y-3 rounded-lg border border-border bg-card p-4 sm:p-6">
        <h1 className="text-xl font-semibold">Unassessed review</h1>
        <p className="text-sm text-muted-foreground">{unassessed.languageProcessing.reason} This review has no screening score.</p>
        <p className="text-sm">{unassessed.review_id} · Original rating {unassessed.rating}/5</p>
        <ReviewText original={unassessed.review_text} processing={unassessed.languageProcessing} />
      </section>
    </div>;
  }
  if (!review) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
          <HelpCircle className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-foreground">Review Record Not Found</h2>
        <p className="text-xs text-muted-foreground">
          {error || `Review ${reviewId} is unavailable in the active analysis.`}
        </p>
        <div className="pt-2">
          <Link
            href="/dashboard"
            className="px-4 py-2 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover transition-colors shadow-sm inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const { signals, suspicionScore, classification, sentiment, sentimentScore, mainReasons } = review;
  const screening = analysisResult?.screening;
  const coverage = review.heuristicCoverage;
  const coverageChecks = coverage ? [
    ["Text similarity", coverage.similarity],
    ["Temporal cadence", coverage.temporal],
    ["Reviewer rating concentration", coverage.reviewerRatings],
    ["Reviewer posting velocity", coverage.reviewerVelocity],
  ] as const : [];


  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Breadcrumb & Actions */}
      <div className="flex items-center justify-between pb-4 border-b border-border">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </Link>
        <span className="text-xs font-mono text-muted-foreground">
          Review Identifier: {review.review_id}
        </span>
      </div>

      {/* Main Review Card & System Assessment */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Review Evidence & Content */}
        <div className="lg:col-span-8 bg-card border border-border rounded-lg p-6 shadow-sm space-y-6">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2 flex items-center justify-between">
              <span>Review Content</span>
              <span className="text-[11px] font-normal text-muted-foreground">
                {signals.reviewLength.wordCount} words{review.translatedText ? " in screened English text" : ""}
              </span>
            </div>
            <ReviewText key={review.review_id} original={review.review_text} translated={review.translatedText} processing={review.languageProcessing} />
          </div>

          {/* Metadata Grid */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
              Review Metadata
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-md bg-muted/40 border border-border">
                <span className="text-muted-foreground block text-[10px]">Assigned Rating</span>
                <span className="font-semibold text-foreground text-sm">
                  {"⭐".repeat(review.rating)} ({review.rating}/5)
                </span>
              </div>

              <div className="p-3 rounded-md bg-muted/40 border border-border">
                <span className="text-muted-foreground block text-[10px]">Review Date</span>
                <span className="font-semibold text-foreground flex items-center gap-1 mt-0.5">
                  <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                  {review.review_date || "N/A"}
                </span>
              </div>

              <div className="p-3 rounded-md bg-muted/40 border border-border">
                <span className="text-muted-foreground block text-[10px]">Verified Purchase</span>
                <span
                  className={`font-semibold flex items-center gap-1 mt-0.5 ${
                    review.verified_purchase === true
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {review.verified_purchase === true ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                    </>
                  ) : review.verified_purchase === false ? (
                    <><XCircle className="w-3.5 h-3.5" /> Unverified</>
                  ) : "Unavailable"}
                </span>
              </div>

              <div className="p-3 rounded-md bg-muted/40 border border-border">
                <span className="text-muted-foreground block text-[10px]">Reviewer ID</span>
                <span className="font-mono text-foreground font-medium mt-0.5 block truncate">
                  {review.reviewer_id || "Unavailable"}
                </span>
              </div>

              <div className="p-3 rounded-md bg-muted/40 border border-border">
                <span className="text-muted-foreground block text-[10px]">Product ID</span>
                <span className="font-mono text-foreground font-medium mt-0.5 block truncate">
                  {review.product_id || analysisResult?.productId || "Unavailable"}
                </span>
              </div>

              <div className="p-3 rounded-md bg-muted/40 border border-border">
                <span className="text-muted-foreground block text-[10px]">Helpful Votes</span>
                <span className="font-semibold text-foreground flex items-center gap-1 mt-0.5">
                  <ThumbsUp className="w-3.5 h-3.5 text-muted-foreground" />
                  {review.helpful_votes ?? "Unavailable"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* SYSTEM ASSESSMENT PANEL */}
        <div className="lg:col-span-4 bg-card border border-border rounded-lg p-6 shadow-sm flex flex-col justify-between space-y-6">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                System Assessment
              </span>
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded border ${
                  classification === "Likely Genuine"
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                    : classification === "Uncertain"
                    ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                    : "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20"
                }`}
              >
                {screeningLabel(classification, screening)}
              </span>
            </div>

            <div className="py-6 text-center">
              <div className="text-xs text-muted-foreground">{screening ? "ML screening score" : "Historical suspicion score"}</div>
              <div className="text-5xl font-extrabold text-foreground tracking-tight mt-1">
                {suspicionScore.toFixed(1)} <span className="text-lg font-normal text-muted-foreground">/ 100</span>
              </div>
              <div className="w-full bg-muted h-2.5 rounded-full mt-4 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    classification === "Likely Genuine"
                      ? "bg-emerald-500"
                      : classification === "Uncertain"
                      ? "bg-amber-500"
                      : "bg-rose-500"
                  }`}
                  style={{ width: `${suspicionScore}%` }}
                />
              </div>
            </div>
          </div>

          <div className="text-xs text-muted-foreground p-3 rounded bg-muted/40 border border-border space-y-1">
            <p>{analysisResult?.modelName} {screening ? "score" : "component (65%)"} <strong className="text-foreground">{review.mlScore?.toFixed(2) ?? "Unavailable"}</strong></p>
            <p>Heuristic {screening ? "points" : "component (35%)"} <strong className="text-foreground">{review.heuristicScore ?? "Unavailable"}</strong></p>
            <p>{analysisResult?.modelDataset && `Calibrated on ${analysisResult.modelDataset}.`}</p>
            <p className="pb-2">
              {analysisResult?.modelPositiveLabel && `Model positive label: ${analysisResult.modelPositiveLabel}. `}
              {screening ? "The model score is used for screening." : "The combined score is a historical research indicator."}
            </p>
            {screening ? (
              <p>Flagged at {screening.threshold}/100 or above using the unrounded score. {screening.source}.</p>
            ) : (
              <>
                <div className="font-semibold text-foreground">Historical classification bands</div>
                <div>0–39 Likely Genuine · 40–69 Uncertain · 70–100 Suspicious</div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* EVALUATED EVIDENCE SIGNALS BREAKDOWN */}
      <div>
        <div className="mb-4">
          <h3 className="text-base font-semibold text-foreground">Evaluated Review Signals</h3>
          <p className="text-xs text-muted-foreground">
            Heuristics describe available evidence. A check can have insufficient observations or run without finding a trigger.
          </p>
        </div>

        {coverage && (
          <dl className="mb-4 grid grid-cols-1 min-[380px]:grid-cols-2 gap-2 rounded-md border border-border bg-muted/40 p-3 text-xs">
            {coverageChecks.map(([label, available]) => (
              <div key={label}>
                <dt className="font-medium">{label}</dt>
                <dd className="text-muted-foreground">{available ? "Assessed" : "Insufficient observations"}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Signal 1: Similarity */}
          <div className="p-4 rounded-lg bg-card border border-border shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <Copy className="w-3.5 h-3.5 text-primary" />
                Text Similarity
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                  signals.textSimilarity.duplicateFlag
                    ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                    : signals.textSimilarity.level === "High"
                    ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                    : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {coverage?.similarity === false ? "Unavailable" : signals.textSimilarity.duplicateFlag
                  ? "Duplicate Detected"
                  : `${signals.textSimilarity.level} Similarity (${(signals.textSimilarity.score * 100).toFixed(0)}%)`}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {coverage?.similarity === false ? "A comparable batch review is required to check wording overlap." : signals.textSimilarity.duplicateFlag
                ? `Matched duplicate template with ${signals.textSimilarity.similarReviewIds.length} other review(s) in active dataset.`
                : signals.textSimilarity.level === "High"
                ? `High token overlap with cluster of ${signals.textSimilarity.clusterSize} reviews.`
                : "No strong wording overlap was detected in this batch."}
            </p>
          </div>

          {/* Signal 2: Sentiment */}
          <div className="p-4 rounded-lg bg-card border border-border shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-primary" />
                Sentiment Polarity
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded capitalize ${
                  sentiment === "positive"
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : sentiment === "neutral"
                    ? "bg-slate-500/10 text-slate-600 dark:text-slate-400"
                    : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                }`}
              >
                {sentiment} (Score: {sentimentScore > 0 ? `+${sentimentScore}` : sentimentScore})
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Lexicon evaluation: {signals.sentiment.positiveWordCount} positive term(s), {signals.sentiment.negativeWordCount} negative term(s).
            </p>
          </div>

          {/* Signal 3: Rating Mismatch */}
          <div className="p-4 rounded-lg bg-card border border-border shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                Rating Consistency
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                  signals.ratingMismatch.isMismatch
                    ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                    : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {signals.ratingMismatch.isMismatch ? "Contradiction Flagged" : "Consistent"}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {signals.ratingMismatch.reason ||
                "Assigned numerical star rating aligns with sentiment expressed in review text."}
            </p>
          </div>

          {/* Signal 4: Review Length & Spam */}
          <div className="p-4 rounded-lg bg-card border border-border shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-primary" />
                Length & Phrasing
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                  signals.reviewLength.hasPromotionalLanguage || signals.reviewLength.hasRepetitivePhrases
                    ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                    : "bg-muted text-foreground"
                }`}
              >
                {signals.reviewLength.wordCount} Words ({signals.reviewLength.status})
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {signals.reviewLength.reason ||
                "Standard descriptive length without promotional keywords or token repetition."}
            </p>
          </div>

          {/* Signal 5: Temporal Pattern */}
          <div className="p-4 rounded-lg bg-card border border-border shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-sky-500" />
                Temporal Cadence
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                  signals.temporalPattern.isAnomaly
                    ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {signals.temporalPattern.status}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {signals.temporalPattern.reason ||
                (signals.temporalPattern.status === "Insufficient temporal data"
                  ? "Insufficient timeline data in dataset to establish a daily volume baseline."
                  : `The date did not reach the burst threshold in this batch (${signals.temporalPattern.dateReviewCount} reviews).`)}
            </p>
          </div>

          {/* Signal 6: Reviewer Activity */}
          <div className="p-4 rounded-lg bg-card border border-border shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-indigo-500" />
                Reviewer Behaviour
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                  signals.reviewerActivity.status === "Unusual"
                    ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                    : "bg-muted text-foreground"
                }`}
              >
                {coverage && !coverage.reviewerRatings && !coverage.reviewerVelocity
                  ? "Insufficient observations" : signals.reviewerActivity.status}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {signals.reviewerActivity.reason ||
                (signals.reviewerActivity.status === "Unavailable"
                  ? "Reviewer identifier unavailable for this record."
                  : `This batch contains ${signals.reviewerActivity.totalReviewsByUser || 1} review(s) with average rating ${signals.reviewerActivity.avgUserRating || review.rating}/5.`)}
            </p>
          </div>
        </div>
      </div>

      {/* WHY FLAGGED? EXPLANATION CARD */}
      <div className="p-6 rounded-lg bg-card border border-border shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">
            Heuristic evidence
          </h3>
        </div>

        <ul className="space-y-2 text-xs text-muted-foreground">
          {mainReasons.map((reason, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0 mt-1.5" />
              <span className="text-foreground">{reason}</span>
            </li>
          ))}
        </ul>

        <div className="pt-3 border-t border-border space-y-2 text-xs text-muted-foreground">
          <h4 className="font-semibold text-foreground">Model evidence</h4>
          <p>Terms with the strongest directional influence on the base model for this review.</p>
          {review.modelEvidence?.length ? (
            <ul className="flex flex-wrap gap-2">
              {review.modelEvidence.map((item) => (
                <li key={item.term} className="rounded border border-border px-2 py-1">
                  <strong className="text-foreground">{item.term}</strong> {item.direction} suspicion
                </li>
              ))}
            </ul>
          ) : <p>No informative terms were identified by the model.</p>}
        </div>

        <div className="pt-3 border-t border-border flex justify-end text-xs">
          <button
            onClick={() => router.push("/dashboard")}
            className="px-4 py-1.5 rounded bg-muted hover:bg-border text-foreground font-medium transition-colors"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
