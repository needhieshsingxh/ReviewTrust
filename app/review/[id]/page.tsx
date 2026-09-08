"use client";

import React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAnalysis } from "@/context/AnalysisContext";
import {
  ArrowLeft,
  ShieldAlert,
  ShieldCheck,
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
  Sparkles,
} from "lucide-react";

export default function ReviewDetailPage() {
  const params = useParams();
  const router = useRouter();
  const reviewId = (params?.id as string) || "";
  const { getAnalyzedReview } = useAnalysis();

  const review = getAnalyzedReview(reviewId);

  if (!review) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
          <HelpCircle className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-foreground">Review Record Not Found</h2>
        <p className="text-xs text-muted-foreground">
          Identifier "{reviewId}" does not exist in the active dataset.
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
                {signals.reviewLength.wordCount} words
              </span>
            </div>
            <p className="text-base text-foreground leading-relaxed italic bg-muted/30 p-4 rounded-md border border-border">
              "{review.review_text}"
            </p>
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
                    review.verified_purchase !== false
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {review.verified_purchase !== false ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                    </>
                  ) : (
                    <>
                      <XCircle className="w-3.5 h-3.5" /> Unverified
                    </>
                  )}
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
                  {review.product_id || "PROD_DEFAULT"}
                </span>
              </div>

              <div className="p-3 rounded-md bg-muted/40 border border-border">
                <span className="text-muted-foreground block text-[10px]">Helpful Votes</span>
                <span className="font-semibold text-foreground flex items-center gap-1 mt-0.5">
                  <ThumbsUp className="w-3.5 h-3.5 text-muted-foreground" />
                  {review.helpful_votes ?? 0}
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
                {classification}
              </span>
            </div>

            <div className="py-6 text-center">
              <div className="text-xs text-muted-foreground">Review Suspicion Score</div>
              <div className="text-5xl font-extrabold text-foreground tracking-tight mt-1">
                {suspicionScore} <span className="text-lg font-normal text-muted-foreground">/ 100</span>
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
            <div className="font-semibold text-foreground">Classification Scale:</div>
            <div>• 0–39: Likely Genuine</div>
            <div>• 40–69: Uncertain</div>
            <div>• 70–100: Suspicious</div>
          </div>
        </div>
      </div>

      {/* EVALUATED EVIDENCE SIGNALS BREAKDOWN */}
      <div>
        <div className="mb-4">
          <h3 className="text-base font-semibold text-foreground">Evaluated Review Signals</h3>
          <p className="text-xs text-muted-foreground">
            Granular breakdown across the 6 analytical dimensions evaluated by the deterministic engine.
          </p>
        </div>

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
                {signals.textSimilarity.duplicateFlag
                  ? "Duplicate Detected"
                  : `${signals.textSimilarity.level} Similarity (${(signals.textSimilarity.score * 100).toFixed(0)}%)`}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {signals.textSimilarity.duplicateFlag
                ? `Matched duplicate template with ${signals.textSimilarity.similarReviewIds.length} other review(s) in active dataset.`
                : signals.textSimilarity.level === "High"
                ? `High token overlap with cluster of ${signals.textSimilarity.clusterSize} reviews.`
                : "Phrasing and vocabulary exhibit unique, non-templated text structure."}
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
                    : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {signals.temporalPattern.status}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {signals.temporalPattern.reason ||
                (signals.temporalPattern.status === "Insufficient temporal data"
                  ? "Insufficient timeline data in dataset to establish a daily volume baseline."
                  : `Submission date falls within standard historical posting cadence (${signals.temporalPattern.dateReviewCount} reviews).`)}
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
                {signals.reviewerActivity.status === "Unavailable"
                  ? "Unavailable"
                  : signals.reviewerActivity.status}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {signals.reviewerActivity.reason ||
                (signals.reviewerActivity.status === "Unavailable"
                  ? "Reviewer behaviour unavailable for this record."
                  : `User posted ${signals.reviewerActivity.totalReviewsByUser || 1} review(s) with average rating ${signals.reviewerActivity.avgUserRating || review.rating}/5.`)}
            </p>
          </div>
        </div>
      </div>

      {/* WHY FLAGGED? EXPLANATION CARD */}
      <div className="p-6 rounded-lg bg-card border border-border shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">
            Assessment Explanation: Why this review was classified as {classification}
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

        <div className="pt-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
          <span>Engine: Explainable Deterministic Heuristics</span>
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
