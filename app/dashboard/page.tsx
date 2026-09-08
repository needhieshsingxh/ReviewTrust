"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAnalysis } from "@/context/AnalysisContext";
import { Review } from "@/types/review";
import demoReviewsData from "@/data/demoReviews.json";
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  FileCheck,
  Users,
  Copy,
  Scale,
  Calendar,
  Sparkles,
  BarChart3,
  TrendingDown,
  Info,
  ArrowUpRight,
  Filter,
  Search,
  RotateCcw,
  Inbox,
  ArrowRight,
} from "lucide-react";

export default function DashboardPage() {
  const router = useRouter();
  const { analysisResult, startAnalysis } = useAnalysis();
  const [filterClass, setFilterClass] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const handleLaunchDemoAnalysis = () => {
    router.push("/analyze?demo=1");
  };

  // Empty State if no analysis result is present
  if (!analysisResult || analysisResult.totalReviews === 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-20 text-center space-y-6">
        <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
          <Inbox className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-foreground">No Analysis Available</h2>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Run an analysis to generate a report.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
          <button
            type="button"
            onClick={handleLaunchDemoAnalysis}
            className="px-6 py-2.5 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover transition-colors shadow-sm inline-flex items-center gap-2"
          >
            Analyze Demo Product
            <ArrowRight className="w-4 h-4" />
          </button>
          <Link
            href="/analyze"
            className="px-5 py-2.5 rounded-md border border-border bg-card text-foreground hover:bg-muted text-xs font-medium transition-colors"
          >
            Input Custom Reviews
          </Link>
        </div>
      </div>
    );
  }

  // Extract all calculated values directly from the analysis engine result
  const {
    productName,
    marketplace,
    inputSource,
    isDemoDataset,
    totalReviews,
    analysisDate,
    trustScore,
    trustStatus,
    originalRating,
    adjustedRating,
    classificationCounts,
    sentimentCounts,
    suspiciousPatternCounts,
    ratingDistribution,
    positiveTopics,
    negativeTopics,
    analyzedReviews,
    topSuspiciousReviews,
  } = analysisResult;

  // Filter reviews for the table
  const filteredReviews = analyzedReviews.filter((r) => {
    const matchesFilter =
      filterClass === "all" ||
      r.classification.toLowerCase().replace(" ", "-") === filterClass;
    const matchesSearch =
      r.review_text.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.review_id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (r.reviewer_id && r.reviewer_id.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesFilter && matchesSearch;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Banner / Dataset Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-6 border-b border-border">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
              {inputSource || "Demo Product Analysis"}
            </span>
            {isDemoDataset && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                Demonstration Dataset
              </span>
            )}
            <span className="text-xs text-muted-foreground">
              Marketplace: {marketplace || "Demo E-Commerce Dataset"}
            </span>
            {totalReviews <= 5 && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                Small Dataset ({totalReviews} Reviews)
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground mt-1.5">
            {productName || "Demo Wireless Headphones X1"}
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Analyzed {totalReviews} reviews • Execution Date: {analysisDate}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/analyze"
            className="px-4 py-2 rounded-md border border-border bg-card text-foreground hover:bg-muted text-xs font-medium transition-colors shadow-sm"
          >
            Analyze Another Dataset
          </Link>
        </div>
      </div>

      {/* Small Dataset Warning Banner */}
      {totalReviews <= 5 && (
        <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            <strong>Limited Review Volume:</strong> You are evaluating {totalReviews} review(s). Interpret results cautiously as robust temporal and reviewer baselines require larger datasets.
          </span>
        </div>
      )}

      {/* TOP SUMMARY CARDS */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Main Trust Score Card */}
        <div className="md:col-span-5 bg-card border border-border rounded-lg p-6 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-primary" />
              <span className="text-sm font-semibold text-foreground">Product Trust Score</span>
            </div>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded border ${
                trustScore >= 80
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                  : trustScore >= 65
                  ? "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20"
                  : trustScore >= 45
                  ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                  : "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20"
              }`}
            >
              {trustStatus}
            </span>
          </div>

          <div className="py-6 flex items-baseline justify-between">
            <div>
              <div className="text-5xl font-extrabold text-foreground tracking-tight">
                {trustScore} <span className="text-lg font-normal text-muted-foreground">/ 100</span>
              </div>
              <p className="text-xs text-muted-foreground mt-2 max-w-xs leading-relaxed">
                Composite trust indicator based on detected review patterns across {totalReviews} reviews.
              </p>
            </div>
          </div>

          {/* Breakdown progress bar */}
          <div className="space-y-2 pt-3 border-t border-border">
            <div className="flex justify-between text-xs text-muted-foreground font-medium">
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                Likely Genuine ({classificationCounts.likelyGenuinePct}%)
              </span>
              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                Uncertain ({classificationCounts.uncertainPct}%)
              </span>
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                Suspicious ({classificationCounts.suspiciousPct}%)
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-muted flex overflow-hidden">
              <div
                className="bg-emerald-500 h-full transition-all duration-500"
                style={{ width: `${classificationCounts.likelyGenuinePct}%` }}
                title={`Likely Genuine: ${classificationCounts.likelyGenuine} (${classificationCounts.likelyGenuinePct}%)`}
              />
              <div
                className="bg-amber-500 h-full transition-all duration-500"
                style={{ width: `${classificationCounts.uncertainPct}%` }}
                title={`Uncertain: ${classificationCounts.uncertain} (${classificationCounts.uncertainPct}%)`}
              />
              <div
                className="bg-rose-500 h-full transition-all duration-500"
                style={{ width: `${classificationCounts.suspiciousPct}%` }}
                title={`Suspicious: ${classificationCounts.suspicious} (${classificationCounts.suspiciousPct}%)`}
              />
            </div>
          </div>
        </div>

        {/* Supporting Metric Cards */}
        <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Estimated Adjusted Rating */}
          <div className="bg-card border border-border rounded-lg p-5 shadow-sm space-y-2">
            <div className="text-xs font-semibold text-muted-foreground flex items-center justify-between">
              <span>Rating Comparison</span>
              <Scale className="w-4 h-4 text-primary" />
            </div>
            <div className="flex items-baseline gap-3 pt-1">
              <div className="text-3xl font-bold text-foreground">
                {adjustedRating} <span className="text-xs text-muted-foreground">/ 5.0</span>
              </div>
              <div className="text-xs text-muted-foreground line-through">
                Orig: {originalRating} / 5.0
              </div>
            </div>
            <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
              Estimated Adjusted Rating
            </div>
            <p className="text-[11px] text-muted-foreground pt-1 border-t border-border">
              Estimated rating after discounting reviews with higher anomaly/suspicion scores.
            </p>
          </div>

          {/* Classification Counts */}
          <div className="bg-card border border-border rounded-lg p-5 shadow-sm space-y-2">
            <div className="text-xs font-semibold text-muted-foreground flex items-center justify-between">
              <span>Review Classification</span>
              <FileCheck className="w-4 h-4 text-primary" />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2 text-center">
              <div className="p-2 rounded bg-emerald-500/10 border border-emerald-500/20">
                <div className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                  {classificationCounts.likelyGenuine}
                </div>
                <div className="text-[10px] text-muted-foreground font-medium">Genuine</div>
              </div>
              <div className="p-2 rounded bg-amber-500/10 border border-amber-500/20">
                <div className="text-base font-bold text-amber-600 dark:text-amber-400">
                  {classificationCounts.uncertain}
                </div>
                <div className="text-[10px] text-muted-foreground font-medium">Uncertain</div>
              </div>
              <div className="p-2 rounded bg-rose-500/10 border border-rose-500/20">
                <div className="text-base font-bold text-rose-600 dark:text-rose-400">
                  {classificationCounts.suspicious}
                </div>
                <div className="text-[10px] text-muted-foreground font-medium">Suspicious</div>
              </div>
            </div>
          </div>

          {/* Sentiment Summary */}
          <div className="bg-card border border-border rounded-lg p-5 shadow-sm space-y-2">
            <div className="text-xs font-semibold text-muted-foreground flex items-center justify-between">
              <span>Sentiment Breakdown</span>
              <BarChart3 className="w-4 h-4 text-primary" />
            </div>
            <div className="space-y-1.5 pt-1 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Positive ({sentimentCounts.positivePct}%)</span>
                <span className="font-semibold text-foreground">{sentimentCounts.positive}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Neutral ({sentimentCounts.neutralPct}%)</span>
                <span className="font-semibold text-foreground">{sentimentCounts.neutral}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Negative ({sentimentCounts.negativePct}%)</span>
                <span className="font-semibold text-foreground">{sentimentCounts.negative}</span>
              </div>
            </div>
          </div>

          {/* Total Sample Size */}
          <div className="bg-card border border-border rounded-lg p-5 shadow-sm space-y-2">
            <div className="text-xs font-semibold text-muted-foreground flex items-center justify-between">
              <span>Dataset Coverage</span>
              <Users className="w-4 h-4 text-primary" />
            </div>
            <div className="text-3xl font-bold text-foreground pt-1">
              {totalReviews} <span className="text-xs text-muted-foreground">Total Reviews</span>
            </div>
            <div className="text-[11px] text-muted-foreground pt-1 border-t border-border flex items-center justify-between">
              <span>Verified Purchases:</span>
              <span className="font-semibold text-foreground">
                {Math.round(
                  (analyzedReviews.filter((r) => r.verified_purchase !== false).length /
                    (totalReviews || 1)) *
                    100
                )}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* SUSPICIOUS PATTERN KPI CARDS */}
      <div>
        <div className="mb-4">
          <h2 className="text-base font-semibold text-foreground">Suspicious Pattern Summary</h2>
          <p className="text-xs text-muted-foreground">
            Real calculated metric counts across all 6 heuristic detection dimensions.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-4 rounded-lg bg-card border border-border shadow-sm space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <Copy className="w-4 h-4 text-primary" />
              <span className="text-[10px] uppercase font-mono">Similarity</span>
            </div>
            <div className="text-xl font-bold text-foreground">
              {suspiciousPatternCounts.duplicateCount}
            </div>
            <div className="text-[11px] text-muted-foreground">Similar / Duplicates</div>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border shadow-sm space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <Scale className="w-4 h-4 text-amber-500" />
              <span className="text-[10px] uppercase font-mono">Mismatch</span>
            </div>
            <div className="text-xl font-bold text-foreground">
              {suspiciousPatternCounts.ratingMismatchCount}
            </div>
            <div className="text-[11px] text-muted-foreground">Rating-Text Mismatch</div>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border shadow-sm space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <Calendar className="w-4 h-4 text-sky-500" />
              <span className="text-[10px] uppercase font-mono">Timeline</span>
            </div>
            <div className="text-xl font-bold text-foreground">
              {suspiciousPatternCounts.burstCount}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {totalReviews < 6 ? "Temporal Baseline Limited" : "Temporal Anomalies"}
            </div>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border shadow-sm space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <Users className="w-4 h-4 text-indigo-500" />
              <span className="text-[10px] uppercase font-mono">Reviewer</span>
            </div>
            <div className="text-xl font-bold text-foreground">
              {suspiciousPatternCounts.unusualReviewerCount}
            </div>
            <div className="text-[11px] text-muted-foreground">Unusual User Activity</div>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border shadow-sm space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              <span className="text-[10px] uppercase font-mono">Sentiment</span>
            </div>
            <div className="text-xl font-bold text-foreground">
              {suspiciousPatternCounts.extremeSentimentCount}
            </div>
            <div className="text-[11px] text-muted-foreground">Extreme Polarity</div>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border shadow-sm space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span className="text-[10px] uppercase font-mono">Language</span>
            </div>
            <div className="text-xl font-bold text-foreground">
              {suspiciousPatternCounts.promotionalLanguageCount}
            </div>
            <div className="text-[11px] text-muted-foreground">Promotional Phrasing</div>
          </div>
        </div>
      </div>

      {/* RATING DISTRIBUTION & TOPIC KEYWORDS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Star Rating Distribution */}
        <div className="lg:col-span-6 bg-card border border-border rounded-lg p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">Rating Distribution</h3>
            <span className="text-xs text-muted-foreground">5-Star Breakdown</span>
          </div>

          <div className="space-y-2.5">
            {ratingDistribution.map((r) => (
              <div key={r.star} className="flex items-center gap-3 text-xs">
                <span className="w-12 font-medium text-foreground">{r.star} Star</span>
                <div className="flex-1 h-3 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-500"
                    style={{ width: `${r.percentage}%` }}
                  />
                </div>
                <span className="w-14 text-right text-muted-foreground font-mono">
                  {r.count} ({r.percentage}%)
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Extracted Topic Keywords */}
        <div className="lg:col-span-6 bg-card border border-border rounded-lg p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">Extracted Review Topics</h3>
            <span className="text-xs text-muted-foreground">Calculated Keyword Frequency</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Positive Keywords */}
            <div className="p-3 rounded-md bg-muted/40 border border-border space-y-2">
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                Common Positive Topics
              </span>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {positiveTopics.length === 0 ? (
                  <span className="text-xs text-muted-foreground italic">No positive topics found</span>
                ) : (
                  positiveTopics.map((t) => (
                    <span
                      key={t.word}
                      className="text-[11px] px-2 py-0.5 rounded bg-background border border-border text-foreground font-medium"
                    >
                      {t.word} ({t.count})
                    </span>
                  ))
                )}
              </div>
            </div>

            {/* Negative Keywords */}
            <div className="p-3 rounded-md bg-muted/40 border border-border space-y-2">
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                Common Negative Topics
              </span>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {negativeTopics.length === 0 ? (
                  <span className="text-xs text-muted-foreground italic">No negative topics found</span>
                ) : (
                  negativeTopics.map((t) => (
                    <span
                      key={t.word}
                      className="text-[11px] px-2 py-0.5 rounded bg-background border border-border text-foreground font-medium"
                    >
                      {t.word} ({t.count})
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* REVIEWS REQUIRING ATTENTION (UPDATED SECTION HEADER) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-foreground">Reviews Requiring Attention</h2>
            <p className="text-xs text-muted-foreground">
              Reviews with the highest detected anomaly or suspicion signals.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {topSuspiciousReviews.length === 0 ? (
            <div className="col-span-full p-6 text-center text-xs text-muted-foreground bg-card border border-border rounded-lg">
              No elevated anomaly signals detected in this review batch.
            </div>
          ) : (
            topSuspiciousReviews.map((item) => (
              <div
                key={item.review_id}
                onClick={() => router.push(`/review/${item.review_id}`)}
                className="bg-card border border-border hover:border-primary/60 rounded-lg p-4 shadow-sm cursor-pointer transition-all hover:-translate-y-0.5 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-muted-foreground">{item.review_id}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                        item.classification === "Suspicious"
                          ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20"
                          : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                      }`}
                    >
                      Suspicion: {item.suspicionScore}/100 ({item.classification})
                    </span>
                  </div>
                  <p className="text-xs text-foreground line-clamp-3 font-normal leading-relaxed">
                    "{item.review_text}"
                  </p>
                </div>

                <div className="pt-3 border-t border-border space-y-2">
                  <div className="text-[11px] text-muted-foreground flex items-center justify-between">
                    <span>Rating: {"⭐".repeat(item.rating)} ({item.rating}/5)</span>
                    <span>Date: {item.review_date}</span>
                  </div>
                  <div className="text-[11px] text-rose-600 dark:text-rose-400 font-medium line-clamp-1">
                    • {item.mainReasons[0] || "Anomaly indicator detected"}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* REVIEW CLASSIFICATION TABLE */}
      <div className="bg-card border border-border rounded-lg shadow-sm space-y-4 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2">
          <div>
            <h3 className="text-base font-semibold text-foreground">Review Classification Dataset</h3>
            <p className="text-xs text-muted-foreground">
              Showing {filteredReviews.length} of {totalReviews} analyzed review records.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Filter buttons */}
            <div className="flex items-center rounded-md border border-border bg-muted/40 p-0.5 text-xs">
              <button
                onClick={() => setFilterClass("all")}
                className={`px-2.5 py-1 rounded transition-colors ${
                  filterClass === "all"
                    ? "bg-card text-foreground font-semibold shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                All ({analyzedReviews.length})
              </button>
              <button
                onClick={() => setFilterClass("likely-genuine")}
                className={`px-2.5 py-1 rounded transition-colors ${
                  filterClass === "likely-genuine"
                    ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Likely Genuine ({classificationCounts.likelyGenuine})
              </button>
              <button
                onClick={() => setFilterClass("uncertain")}
                className={`px-2.5 py-1 rounded transition-colors ${
                  filterClass === "uncertain"
                    ? "bg-amber-500/20 text-amber-600 dark:text-amber-400 font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Uncertain ({classificationCounts.uncertain})
              </button>
              <button
                onClick={() => setFilterClass("suspicious")}
                className={`px-2.5 py-1 rounded transition-colors ${
                  filterClass === "suspicious"
                    ? "bg-rose-500/20 text-rose-600 dark:text-rose-400 font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Suspicious ({classificationCounts.suspicious})
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search reviews..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary w-40 sm:w-56"
              />
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto border border-border rounded-md max-h-[520px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-muted text-muted-foreground uppercase text-[10px] tracking-wider border-b border-border z-10">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Review Text</th>
                <th className="px-4 py-3">Rating</th>
                <th className="px-4 py-3">Sentiment</th>
                <th className="px-4 py-3">Suspicion Score</th>
                <th className="px-4 py-3">Classification</th>
                <th className="px-4 py-3">Main Heuristic Trigger</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredReviews.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                    No reviews match the selected filter criteria.
                  </td>
                </tr>
              ) : (
                filteredReviews.map((rev) => (
                  <tr
                    key={rev.review_id}
                    onClick={() => router.push(`/review/${rev.review_id}`)}
                    className="hover:bg-muted/40 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3 font-mono text-muted-foreground">{rev.review_id}</td>
                    <td className="px-4 py-3 max-w-xs truncate text-foreground font-medium">
                      {rev.review_text}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {"⭐".repeat(rev.rating)} ({rev.rating})
                    </td>
                    <td className="px-4 py-3 capitalize">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                          rev.sentiment === "positive"
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : rev.sentiment === "neutral"
                            ? "bg-slate-500/10 text-slate-600 dark:text-slate-400"
                            : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {rev.sentiment} ({rev.sentimentScore > 0 ? `+${rev.sentimentScore}` : rev.sentimentScore})
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold">
                      {rev.suspicionScore} / 100
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                          rev.classification === "Likely Genuine"
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                            : rev.classification === "Uncertain"
                            ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                            : "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20"
                        }`}
                      >
                        {rev.classification}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-xs truncate text-muted-foreground">
                      {rev.mainReasons[0] || "Authentic customer feedback"}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <span className="text-primary hover:underline font-medium inline-flex items-center gap-0.5">
                        Inspect
                        <ArrowUpRight className="w-3 h-3" />
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* EXPLANATION PANEL */}
      <div className="p-6 rounded-lg bg-card border border-border shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">How this score is calculated</h3>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          The prototype heuristic score evaluates multi-signal criteria including textual similarity (n-gram Jaccard index), sentiment polarity vs star rating consistency, review temporal burstiness, and reviewer posting frequency.
        </p>
        <p className="text-[11px] text-muted-foreground italic">
          Note: This prototype heuristic score serves as a deterministic decision-support indicator. Research machine learning models (TF-IDF + Scikit-Learn classifiers) will be evaluated and trained in Phase 2 of the project.
        </p>
      </div>
    </div>
  );
}
