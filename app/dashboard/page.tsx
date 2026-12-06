"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAnalysis } from "@/context/AnalysisContext";
import { screeningLabel } from "@/lib/screening";
import { downloadReport, errorMessage } from "@/lib/api";
import { AISummary } from "@/components/AISummary";
import { LanguageBadge, LanguageCoveragePanel } from "@/components/ReviewLanguage";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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
  Info,
  ArrowUpRight,
  Search,
  Inbox,
  ArrowRight,
} from "lucide-react";

export default function DashboardPage() {
  return <Suspense fallback={<p role="status" className="px-4 py-16 text-center">Opening analysis…</p>}>
    <DashboardSelection />
  </Suspense>;
}

function DashboardSelection() {
  const requestedId = useSearchParams().get("analysis");
  return <DashboardContent key={requestedId ?? "active"} requestedId={requestedId} />;
}

function DashboardContent({ requestedId }: { requestedId: string | null }) {
  const router = useRouter();
  const { analysisResult, status, error, openAnalysis } = useAnalysis();
  const [filterClass, setFilterClass] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [reportError, setReportError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [selectionError, setSelectionError] = useState("");
  const activeId = analysisResult?.id;

  useEffect(() => {
    if (requestedId === null || requestedId === activeId) return;
    const controller = new AbortController();
    void openAnalysis(requestedId, controller.signal).catch((failure) => {
      if (!controller.signal.aborted) setSelectionError(errorMessage(failure));
    });
    return () => controller.abort();
  }, [activeId, openAnalysis, requestedId]);

  const download = async (id: string, format: "csv" | "pdf") => {
    setDownloading(true);
    setReportError(null);
    try {
      await downloadReport(id, format);
    } catch (failure) {
      setReportError(errorMessage(failure));
    } finally {
      setDownloading(false);
    }
  };

  if (requestedId !== null && requestedId !== activeId) {
    if (selectionError) return <section className="mx-auto max-w-4xl space-y-3 px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">Analysis unavailable</h1>
      <p role="alert" className="text-sm text-muted-foreground">{selectionError}</p>
      <Link href="/history" className="font-semibold text-primary">Open analysis history</Link>
    </section>;
    return <p role="status" className="mx-auto max-w-4xl px-4 py-16 text-center">Opening the selected analysis…</p>;
  }
  if (status === "restoring") {
    return <p role="status" className="mx-auto max-w-4xl px-4 py-16 text-center">Opening the active analysis…</p>;
  }

  const handleLaunchDemoAnalysis = () => {
    router.push("/analyze?demo=1");
  };

  // Empty State if no analysis result is present
  if (!analysisResult) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-20 text-center space-y-6">
        <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
          <Inbox className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-foreground">No Analysis Available</h2>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            {error || "Run an analysis or open a saved report from history."}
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
    id,
    modelName,
    modelDataset,
    modelPositiveLabel,
    provenance,
    reviewAcquisition,
    reviewArchive,
    timeline,
    productName,
    marketplace,
    inputSource,
    analysisSource,
    isDemoDataset,
    totalReviews,
    analysisDate,
    trustScore,
    screening,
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
  const belowLabel = screeningLabel("Likely Genuine", screening);
  const flaggedLabel = screeningLabel("Suspicious", screening);
  const activeFilter = screening && filterClass === "uncertain" ? "all" : filterClass;
  const verified = analyzedReviews.filter((review) => review.verified_purchase === true).length;
  const knownPurchase = analyzedReviews.filter((review) => typeof review.verified_purchase === "boolean").length;
  const timelineData = timeline.map((point) => ({
    date: point.date, reviews: point.isAnomaly ? 0 : point.count, burst: point.isAnomaly ? point.count : 0,
  }));
  const filteredReviews = analyzedReviews.filter((r) => {
    const matchesFilter =
      activeFilter === "all" ||
      r.classification.toLowerCase().replace(" ", "-") === activeFilter;
    const matchesSearch =
      r.review_text.toLowerCase().includes(searchQuery.toLowerCase()) ||
      Boolean(r.translatedText?.toLowerCase().includes(searchQuery.toLowerCase())) ||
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
              {inputSource}
            </span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded border border-border">
              {analysisSource === "browser_extension" ? "Browser Extension" : "Website"}
            </span>
            {isDemoDataset && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                Demonstration Dataset
              </span>
            )}
            <span className="text-xs text-muted-foreground">
              Marketplace: {marketplace}
            </span>
            {totalReviews <= 5 && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                Small Dataset ({totalReviews} Reviews)
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground mt-1.5">
            {productName}
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Analyzed {totalReviews} reviews • {new Date(analysisDate).toLocaleString()}
          </p>
          {provenance && <p className="text-xs text-muted-foreground mt-1">{provenance}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {id && <Link href={{ pathname: "/compare", query: { left: id } }}
            className="px-4 py-2 rounded-md border border-border bg-card hover:bg-muted text-xs font-medium">
            Compare product
          </Link>}
          {id && (["pdf", "csv"] as const).map((format) => (
            <button key={format} type="button" disabled={downloading} onClick={() => void download(id, format)}
              className="px-4 py-2 rounded-md border border-border bg-card hover:bg-muted text-xs font-medium disabled:opacity-50">
              Download {format.toUpperCase()}
            </button>
          ))}
          <Link
            href="/analyze"
            className="px-4 py-2 rounded-md border border-border bg-card text-foreground hover:bg-muted text-xs font-medium transition-colors shadow-sm"
          >
            Analyze Another Dataset
          </Link>
        </div>
      </div>

      {reviewArchive && (
        <section className="rounded-lg border border-border bg-card p-4 space-y-1 text-sm">
          <h2 className="font-semibold">{reviewArchive.licenseUrl ? "Historical review analysis" : "Historical Amazon.com review analysis"}</h2>
          <p className="text-muted-foreground">
            {analysisResult.languageCoverage?.received ?? totalReviews} reviews sampled from {reviewArchive.archivedReviewCount.toLocaleString()} usable archived reviews.
            {" "}Sample review dates {reviewArchive.reviewDateFrom} to {reviewArchive.reviewDateThrough}.
          </p>
          <p className="text-muted-foreground">
            Collection {reviewArchive.collectionPeriod} · Published {reviewArchive.release}
          </p>
          <p className="text-muted-foreground">{reviewArchive.licenseUrl
            ? "Aggregate results for a dated sample."
            : "Aggregate research results. Some reviews may overlap model training data."}</p>
          <div className="flex flex-wrap gap-3">
            <a className="font-medium text-primary underline" href={reviewArchive.sourceUrl} target="_blank" rel="noreferrer">
              {reviewArchive.sourceName}
            </a>
            {reviewArchive.licenseUrl && (
              <a className="font-medium text-primary underline" href={reviewArchive.licenseUrl} target="_blank" rel="noreferrer">
                Source license
              </a>
            )}
            <a className="font-medium text-primary underline" href={reviewArchive.productUrl} target="_blank" rel="noreferrer">
              Open product URL
            </a>
          </div>
        </section>
      )}

      {reviewAcquisition && (
        <section className="rounded-lg border border-border bg-card p-4 space-y-1 text-sm">
          <h2 className="font-semibold">{reviewAcquisition.acquisitionMode === "completed-run" || reviewAcquisition.cacheHit
            ? "Previous marketplace retrieval" : "Live marketplace retrieval"}</h2>
          <p className="text-muted-foreground">
            {reviewAcquisition.retrievedCount} usable reviews from {reviewAcquisition.providerReviewRows ?? reviewAcquisition.providerRows} review rows ·
            {" "}{reviewAcquisition.provider} · {reviewAcquisition.acquisitionMode === "completed-run" && "Read from completed run on "}
            {new Date(reviewAcquisition.retrievedAt).toLocaleString()}
            {reviewAcquisition.providerUnits !== undefined && ` · ${reviewAcquisition.providerUnits} provider units`}
            {reviewAcquisition.cacheHit && " · Reused authorized retrieval"}
          </p>
          {reviewAcquisition.acquisitionMode === "completed-run" && reviewAcquisition.providerFinishedAt && (
            <p>Collected on {new Date(reviewAcquisition.providerFinishedAt).toLocaleString()}</p>
          )}
          {reviewAcquisition.sampleScope && <p className="font-medium">{reviewAcquisition.sampleScope}</p>}
          {reviewAcquisition.partial && (
            <p role="status" className="font-medium">
              {reviewAcquisition.providerReason === "layout_not_recognised"
                ? "Partial retrieval. The provider could only read part of the review section. Scores reflect the usable reviews shown here."
                : "Partial retrieval. Scores reflect the usable reviews shown here."}
            </p>
          )}
          {(reviewAcquisition.listingRating !== undefined || reviewAcquisition.listingRatingCount !== undefined || reviewAcquisition.listingReviewCount !== undefined || reviewAcquisition.listingPrice) && (
            <p className="text-muted-foreground">
              Marketplace listing
              {reviewAcquisition.listingRating !== undefined && ` · ${reviewAcquisition.listingRating}/5`}
              {reviewAcquisition.listingRatingCount !== undefined && ` · ${reviewAcquisition.listingRatingCount.toLocaleString()} listed ratings`}
              {reviewAcquisition.listingReviewCount !== undefined && ` · ${reviewAcquisition.listingReviewCount.toLocaleString()} listed reviews`}
              {reviewAcquisition.listingPrice && ` · ${reviewAcquisition.listingPrice}`}
            </p>
          )}
          <a href={reviewAcquisition.productUrl} target="_blank" rel="noreferrer"
            className="font-medium text-primary underline">Open source product</a>
        </section>
      )}

      {reportError && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{reportError}</p>}
      <p className="text-xs text-muted-foreground">
        {modelName}{modelDataset ? ` · ${modelDataset}` : ""}
        {modelPositiveLabel ? ` · Positive label: ${modelPositiveLabel}` : ""}.
        {screening
          ? ` ML-only screening flags scores at or above ${screening.threshold}/100. Heuristics provide supplementary evidence.`
          : " Historical result from the provisional 65/35 hybrid."}
      </p>

      {/* Small Dataset Warning Banner */}
      {totalReviews === 0 && <p className="rounded-lg border border-border bg-card p-4 text-sm">No reviews could be assessed. Check language coverage and review source details below.</p>}
      {totalReviews > 0 && totalReviews <= 5 && (
        <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            <strong>Small assessed sample.</strong> Temporal and reviewer patterns require more observations.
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
              <span className="text-sm font-semibold text-foreground">Experimental Product Trust Score</span>
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded border bg-muted text-muted-foreground">
              {trustScore === null ? "Unavailable" : screening ? "ML indicator" : "Historical indicator"}
            </span>
          </div>

          <div className="py-6 flex items-baseline justify-between">
            <div>
              <div className="text-5xl font-extrabold text-foreground tracking-tight">
                {trustScore?.toFixed(1) ?? "Unavailable"} {trustScore !== null && <span className="text-lg font-normal text-muted-foreground">/ 100</span>}
              </div>
              <p className="text-xs text-muted-foreground mt-2 max-w-xs leading-relaxed">
                {screening
                  ? `100 minus the mean ML screening score across ${totalReviews} reviews.`
                  : `Historical batch indicator based on ${totalReviews} reviews.`}
              </p>
            </div>
          </div>

          {/* Breakdown progress bar */}
          <div className="space-y-2 pt-3 border-t border-border">
            <div className="flex flex-wrap gap-2 justify-between text-xs text-muted-foreground font-medium">
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                {belowLabel} ({classificationCounts.likelyGenuinePct}%)
              </span>
              {!screening && <span className="text-amber-600 dark:text-amber-400 font-semibold">
                Uncertain ({classificationCounts.uncertainPct}%)
              </span>}
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {flaggedLabel} ({classificationCounts.suspiciousPct}%)
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-muted flex overflow-hidden">
              <div
                className="bg-emerald-500 h-full transition-all duration-500"
                style={{ width: `${classificationCounts.likelyGenuinePct}%` }}
                title={`${belowLabel}: ${classificationCounts.likelyGenuine} (${classificationCounts.likelyGenuinePct}%)`}
              />
              <div
                className="bg-amber-500 h-full transition-all duration-500"
                style={{ width: `${classificationCounts.uncertainPct}%` }}
                title={`Uncertain: ${classificationCounts.uncertain} (${classificationCounts.uncertainPct}%)`}
              />
              <div
                className="bg-rose-500 h-full transition-all duration-500"
                style={{ width: `${classificationCounts.suspiciousPct}%` }}
                title={`${flaggedLabel}: ${classificationCounts.suspicious} (${classificationCounts.suspiciousPct}%)`}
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
                {adjustedRating === null ? "Unavailable" : `${adjustedRating.toFixed(2)} / 5`}
              </div>
              <div className="text-xs text-muted-foreground">
                Original {originalRating === null ? "unavailable" : `${originalRating.toFixed(2)} / 5`}
              </div>
            </div>
            <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
              Experimental Adjusted Rating
            </div>
            <p className="text-[11px] text-muted-foreground pt-1 border-t border-border">
              {screening
                ? `Mean rating of the ${classificationCounts.likelyGenuine} reviews below the screening cutoff.`
                : "Mean rating within the historical Likely Genuine band."}
            </p>
          </div>

          {/* Classification Counts */}
          <div className="bg-card border border-border rounded-lg p-5 shadow-sm space-y-2">
            <div className="text-xs font-semibold text-muted-foreground flex items-center justify-between">
              <span>Review Classification</span>
              <FileCheck className="w-4 h-4 text-primary" />
            </div>
            <div className={`grid ${screening ? "grid-cols-2" : "grid-cols-3"} gap-2 pt-2 text-center`}>
              <div className="p-2 rounded bg-emerald-500/10 border border-emerald-500/20">
                <div className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                  {classificationCounts.likelyGenuine}
                </div>
                <div className="text-[10px] text-muted-foreground font-medium">{belowLabel}</div>
              </div>
              {!screening && <div className="p-2 rounded bg-amber-500/10 border border-amber-500/20">
                <div className="text-base font-bold text-amber-600 dark:text-amber-400">
                  {classificationCounts.uncertain}
                </div>
                <div className="text-[10px] text-muted-foreground font-medium">Uncertain</div>
              </div>}
              <div className="p-2 rounded bg-rose-500/10 border border-rose-500/20">
                <div className="text-base font-bold text-rose-600 dark:text-rose-400">
                  {classificationCounts.suspicious}
                </div>
                <div className="text-[10px] text-muted-foreground font-medium">{flaggedLabel}</div>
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
              {totalReviews} <span className="text-xs text-muted-foreground">Assessed reviews</span>
            </div>
            <div className="text-[11px] text-muted-foreground pt-1 border-t border-border flex items-center justify-between">
              <span>Reported verified purchases</span>
              <span className="font-semibold text-foreground">
                {knownPurchase ? `${verified} of ${knownPurchase} known` : "Unavailable"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {id && <AISummary key={id} path={`analyses/${encodeURIComponent(id)}/ai-summary`} />}
      {analysisResult.languageCoverage && <LanguageCoveragePanel coverage={analysisResult.languageCoverage} />}
      {!!analysisResult.unassessedReviews?.length && (
        <details className="space-y-3 rounded-lg border border-border bg-card p-4">
          <summary className="cursor-pointer font-semibold">Unassessed reviews ({analysisResult.unassessedReviews.length})</summary>
          <ul className="divide-y divide-border">
            {analysisResult.unassessedReviews.map((review) => (
              <li key={review.review_id} className="space-y-1 py-2">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Link className="font-semibold text-primary hover:underline" href={`/review/${encodeURIComponent(review.review_id)}`}>{review.review_id}</Link>
                  <LanguageBadge processing={review.languageProcessing} />
                </div>
                <p className="truncate text-sm" lang={review.languageProcessing.language}>{review.review_text}</p>
                <p className="text-xs text-muted-foreground">{review.languageProcessing.reason}</p>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* SUSPICIOUS PATTERN KPI CARDS */}
      <div>
        <div className="mb-4">
          <h2 className="text-base font-semibold text-foreground">Suspicious Pattern Summary</h2>
          <p className="text-xs text-muted-foreground">
            Counts show observed supplementary signals. Coverage depends on the review data.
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
        <div className={`${reviewArchive ? "lg:col-span-12" : "lg:col-span-6"} bg-card border border-border rounded-lg p-5 shadow-sm space-y-4`}>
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
        {!reviewArchive && <div className="lg:col-span-6 bg-card border border-border rounded-lg p-5 shadow-sm space-y-4">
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
        </div>}
      </div>

      <section className="bg-card border border-border rounded-lg p-5 space-y-3 min-w-0">
        <div>
          <h2 className="text-base font-semibold">Review timeline</h2>
          <p className="text-xs text-muted-foreground">
            {timeline.length
              ? "Counts use supplied dates. Amber marks days flagged by the burst heuristic."
              : "No review dates were supplied."}
          </p>
        </div>
        {timeline.length > 0 && (
          <div className="h-56 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timelineData} margin={{ left: -20, right: 8 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="date" minTickGap={30} tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                <Tooltip contentStyle={{ background: "var(--card)", color: "var(--foreground)" }} />
                <Bar name="Dated reviews" dataKey="reviews" stackId="volume" fill="#2563eb" />
                <Bar name="Burst-associated" dataKey="burst" stackId="volume" fill="#d97706" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* REVIEWS REQUIRING ATTENTION */}
      {!reviewArchive && <>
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
              No reviews reached the screening cutoff.
            </div>
          ) : (
            topSuspiciousReviews.map((item) => (
              <Link
                key={item.review_id}
                href={`/review/${encodeURIComponent(item.review_id)}`}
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
                      {item.suspicionScore.toFixed(1)}/100 · {screeningLabel(item.classification, screening)}
                    </span>
                  </div>
                  <p className="text-xs text-foreground line-clamp-3 font-normal leading-relaxed">
                    "{item.review_text}"
                  </p>
                </div>

                <div className="pt-3 border-t border-border space-y-2">
                  <div className="text-[11px] text-muted-foreground flex items-center justify-between">
                    <span>Rating: {"⭐".repeat(item.rating)} ({item.rating}/5)</span>
                    <span>Date: {item.review_date || "Unavailable"}</span>
                  </div>
                  <div className="text-[11px] text-rose-600 dark:text-rose-400 font-medium line-clamp-1">
                    • {item.mainReasons[0] || "Anomaly indicator detected"}
                  </div>
                </div>
              </Link>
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
                  activeFilter === "all"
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
                {belowLabel} ({classificationCounts.likelyGenuine})
              </button>
              {!screening && <button
                onClick={() => setFilterClass("uncertain")}
                className={`px-2.5 py-1 rounded transition-colors ${
                  filterClass === "uncertain"
                    ? "bg-amber-500/20 text-amber-600 dark:text-amber-400 font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Uncertain ({classificationCounts.uncertain})
              </button>}
              <button
                onClick={() => setFilterClass("suspicious")}
                className={`px-2.5 py-1 rounded transition-colors ${
                  filterClass === "suspicious"
                    ? "bg-rose-500/20 text-rose-600 dark:text-rose-400 font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {flaggedLabel} ({classificationCounts.suspicious})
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
                    className="hover:bg-muted/40 transition-colors"
                  >
                    <td className="space-y-1 px-4 py-3 text-muted-foreground">
                      <div className="font-mono">{rev.review_id}</div>
                      <LanguageBadge processing={rev.languageProcessing} />
                    </td>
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
                      {rev.suspicionScore.toFixed(1)} / 100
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
                        {screeningLabel(rev.classification, screening)}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-xs truncate text-muted-foreground">
                      {rev.mainReasons[0] || "No heuristic explanation available"}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Link href={`/review/${encodeURIComponent(rev.review_id)}`}
                        className="text-primary hover:underline font-medium inline-flex items-center gap-0.5">
                        Inspect
                        <ArrowUpRight className="w-3 h-3" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      </>}
      {/* EXPLANATION PANEL */}
      <div className="p-6 rounded-lg bg-card border border-border shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">How this score is calculated</h3>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {screening
            ? "The trust score and adjusted rating summarize the submitted reviews. They are experimental indicators. A review below the cutoff can still be deceptive."
            : "The historical trust score subtracts 60% of mean hybrid suspicion and 40 times the fraction classified as Suspicious from 100."}
        </p>
        <p className="text-[11px] text-muted-foreground italic">
          {screening
            ? "Decisions use the unrounded ML score. Missing metadata can limit heuristic evidence."
            : "The historical bands are 0–39 Likely Genuine, 40–69 Uncertain and 70–100 Suspicious."}
        </p>
      </div>
    </div>
  );
}
