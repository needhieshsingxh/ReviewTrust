"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAnalysis } from "@/context/AnalysisContext";
import { screeningLabel } from "@/lib/screening";
import { downloadReport, errorMessage } from "@/lib/api";
import { AISummary } from "@/components/AISummary";
import { LanguageBadge, LanguageCoveragePanel } from "@/components/ReviewLanguage";
import { ChartTooltip } from "@/components/charts/ChartParts";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Copy,
  Download,
  FileCheck,
  GitCompareArrows,
  Inbox,
  Info,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { PanelSkeleton } from "@/components/ui/Skeleton";
import { buttonStyles } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <PanelSkeleton label="Opening analysis…" lines={4} />
        </div>
      }
    >
      <DashboardSelection />
    </Suspense>
  );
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
    if (selectionError) {
      return (
        <section className="mx-auto max-w-3xl space-y-4 px-4 py-16 text-center">
          <h1 className="text-xl font-semibold text-foreground">Analysis unavailable</h1>
          <Alert tone="negative" className="text-left">
            {selectionError}
          </Alert>
          <div>
            <Link href="/history" className={buttonStyles({ variant: "secondary", size: "md" })}>
              Open analysis history
            </Link>
          </div>
        </section>
      );
    }
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <PanelSkeleton label="Opening the selected analysis…" lines={4} />
      </div>
    );
  }

  if (status === "restoring") {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <PanelSkeleton label="Opening the active analysis…" lines={4} />
      </div>
    );
  }

  if (!analysisResult) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
        <EmptyState
          icon={<Inbox className="h-6 w-6" aria-hidden="true" />}
          title="No Analysis Available"
          description={error || "Run an analysis or open a saved report from history."}
          actions={
            <>
              <button
                type="button"
                onClick={() => router.push("/analyze?demo=1")}
                className={buttonStyles({ variant: "primary", size: "md" })}
              >
                <span>Analyze Demo Product</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <Link href="/analyze" className={buttonStyles({ variant: "secondary", size: "md" })}>
                Input Custom Reviews
              </Link>
            </>
          }
        />
      </div>
    );
  }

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

  const belowLabel = screeningLabel("Likely Genuine", screening);
  const flaggedLabel = screeningLabel("Suspicious", screening);
  const activeFilter = screening && filterClass === "uncertain" ? "all" : filterClass;
  const verified = analyzedReviews.filter((review) => review.verified_purchase === true).length;
  const knownPurchase = analyzedReviews.filter((review) => typeof review.verified_purchase === "boolean").length;

  const timelineData = timeline.map((point) => ({
    date: point.date,
    reviews: point.isAnomaly ? 0 : point.count,
    burst: point.isAnomaly ? point.count : 0,
  }));

  const ratingChartData = ratingDistribution.map((entry) => ({
    star: `${entry.star}★`,
    count: entry.count,
    percentage: entry.percentage,
  }));

  const sentimentChartData = [
    { name: "Positive", count: sentimentCounts.positive, pct: sentimentCounts.positivePct, color: "var(--positive)" },
    { name: "Neutral", count: sentimentCounts.neutral, pct: sentimentCounts.neutralPct, color: "var(--muted-foreground)" },
    { name: "Negative", count: sentimentCounts.negative, pct: sentimentCounts.negativePct, color: "var(--negative)" },
  ];

  const filteredReviews = analyzedReviews.filter((r) => {
    const matchesFilter =
      activeFilter === "all" || r.classification.toLowerCase().replace(" ", "-") === activeFilter;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      r.review_text.toLowerCase().includes(q) ||
      Boolean(r.translatedText?.toLowerCase().includes(q)) ||
      r.review_id.toLowerCase().includes(q) ||
      (r.reviewer_id && r.reviewer_id.toLowerCase().includes(q));
    return matchesFilter && matchesSearch;
  });

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-7 sm:px-6 lg:px-8">
      {/* 1. Product identity and analysis metadata */}
      <header className="flex flex-col gap-4 border-b border-border pb-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {inputSource && <Badge tone="accent">{inputSource}</Badge>}
            <Badge tone="neutral">
              {analysisSource === "browser_extension" ? "Browser Extension" : "Website"}
            </Badge>
            {isDemoDataset && <Badge tone="warning">Demonstration Dataset</Badge>}
            {marketplace && (
              <span className="text-xs text-muted-foreground">Marketplace: {marketplace}</span>
            )}
            {totalReviews <= 5 && totalReviews > 0 && (
              <Badge tone="warning">Small Dataset ({totalReviews} Reviews)</Badge>
            )}
          </div>

          <h1 className="break-words text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {productName}
          </h1>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="tabular-nums">Analyzed {totalReviews} reviews</span>
            <span aria-hidden="true">·</span>
            <time dateTime={analysisDate} className="tabular-nums">
              {new Date(analysisDate).toLocaleString()}
            </time>
            {provenance && (
              <>
                <span aria-hidden="true">·</span>
                <span>{provenance}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {id && (
            <Link
              href={{ pathname: "/compare", query: { left: id } }}
              className={buttonStyles({ variant: "secondary", size: "sm" })}
            >
              <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Compare product</span>
            </Link>
          )}
          {id &&
            (["pdf", "csv"] as const).map((format) => (
              <button
                key={format}
                type="button"
                disabled={downloading}
                onClick={() => void download(id, format)}
                className={buttonStyles({ variant: "secondary", size: "sm" })}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download {format.toUpperCase()}</span>
              </button>
            ))}
          <Link href="/analyze" className={buttonStyles({ variant: "primary", size: "sm" })}>
            Analyze Another Dataset
          </Link>
        </div>
      </header>

      {/* Source Provenance Disclosures */}
      {reviewArchive && (
        <Card>
          <CardContent className="space-y-2 p-4 text-xs">
            <h2 className="text-sm font-semibold text-foreground">
              {reviewArchive.licenseUrl ? "Historical review analysis" : "Historical Amazon.com review analysis"}
            </h2>
            <p className="text-muted-foreground tabular-nums">
              {analysisResult.languageCoverage?.received ?? totalReviews} reviews sampled from{" "}
              {reviewArchive.archivedReviewCount.toLocaleString()} usable archived reviews. Sample review dates{" "}
              {reviewArchive.reviewDateFrom} to {reviewArchive.reviewDateThrough}.
            </p>
            <p className="text-muted-foreground">
              Collection {reviewArchive.collectionPeriod} · Published {reviewArchive.release} ·{" "}
              {reviewArchive.licenseUrl
                ? "Aggregate results for a dated sample."
                : "Aggregate research results. Some reviews may overlap model training data."}
            </p>
            <div className="flex flex-wrap gap-4 pt-1">
              <a
                className="font-medium text-primary-text underline-offset-4 hover:underline"
                href={reviewArchive.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                {reviewArchive.sourceName}
              </a>
              {reviewArchive.licenseUrl && (
                <a
                  className="font-medium text-primary-text underline-offset-4 hover:underline"
                  href={reviewArchive.licenseUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Source license
                </a>
              )}
              <a
                className="font-medium text-primary-text underline-offset-4 hover:underline"
                href={reviewArchive.productUrl}
                target="_blank"
                rel="noreferrer"
              >
                Open product URL
              </a>
            </div>
          </CardContent>
        </Card>
      )}

      {reviewAcquisition && (
        <Card>
          <CardContent className="space-y-1.5 p-4 text-xs">
            <h2 className="text-sm font-semibold text-foreground">
              {reviewAcquisition.acquisitionMode === "completed-run" || reviewAcquisition.cacheHit
                ? "Previous marketplace retrieval"
                : "Live marketplace retrieval"}
            </h2>
            <p className="tabular-nums text-muted-foreground">
              {reviewAcquisition.retrievedCount} usable reviews from{" "}
              {reviewAcquisition.providerReviewRows ?? reviewAcquisition.providerRows} review rows ·{" "}
              {reviewAcquisition.provider} ·{" "}
              {reviewAcquisition.acquisitionMode === "completed-run" && "Read from completed run on "}
              {new Date(reviewAcquisition.retrievedAt).toLocaleString()}
              {reviewAcquisition.providerUnits !== undefined && ` · ${reviewAcquisition.providerUnits} provider units`}
              {reviewAcquisition.cacheHit && " · Reused authorized retrieval"}
            </p>
            {reviewAcquisition.acquisitionMode === "completed-run" && reviewAcquisition.providerFinishedAt && (
              <p className="text-foreground">
                Collected on {new Date(reviewAcquisition.providerFinishedAt).toLocaleString()}
              </p>
            )}
            {reviewAcquisition.sampleScope && (
              <p className="font-medium text-foreground">{reviewAcquisition.sampleScope}</p>
            )}
            {reviewAcquisition.partial && (
              <p role="status" className="font-medium text-warning-text">
                {reviewAcquisition.providerReason === "layout_not_recognised"
                  ? "Partial retrieval. The provider could only read part of the review section. Scores reflect the usable reviews shown here."
                  : "Partial retrieval. Scores reflect the usable reviews shown here."}
              </p>
            )}
            {(reviewAcquisition.listingRating !== undefined ||
              reviewAcquisition.listingRatingCount !== undefined ||
              reviewAcquisition.listingReviewCount !== undefined ||
              reviewAcquisition.listingPrice) && (
              <p className="tabular-nums text-muted-foreground">
                Marketplace listing
                {reviewAcquisition.listingRating !== undefined && ` · ${reviewAcquisition.listingRating}/5`}
                {reviewAcquisition.listingRatingCount !== undefined &&
                  ` · ${reviewAcquisition.listingRatingCount.toLocaleString()} listed ratings`}
                {reviewAcquisition.listingReviewCount !== undefined &&
                  ` · ${reviewAcquisition.listingReviewCount.toLocaleString()} listed reviews`}
                {reviewAcquisition.listingPrice && ` · ${reviewAcquisition.listingPrice}`}
              </p>
            )}
            <a
              href={reviewAcquisition.productUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-block pt-0.5 font-medium text-primary-text underline-offset-4 hover:underline"
            >
              Open source product
            </a>
          </CardContent>
        </Card>
      )}

      {reportError && <Alert tone="negative">{reportError}</Alert>}

      <p className="font-mono text-[11px] text-muted-foreground">
        {modelName}
        {modelDataset ? ` · ${modelDataset}` : ""}
        {modelPositiveLabel ? ` · Positive label: ${modelPositiveLabel}` : ""}.{" "}
        {screening
          ? `ML-only screening flags scores at or above ${screening.threshold}/100. Heuristics provide supplementary evidence.`
          : "Historical result from the provisional 65/35 hybrid."}
      </p>

      {totalReviews === 0 && (
        <Alert tone="warning">
          No reviews could be assessed. Check language coverage and review source details below.
        </Alert>
      )}

      {totalReviews > 0 && totalReviews <= 5 && (
        <Alert tone="warning">
          <strong>Small assessed sample.</strong> Temporal and reviewer patterns require more observations.
        </Alert>
      )}

      {/* 2. Primary statistical overview (Plausible-style KPI strip) */}
      <section aria-label="Primary statistical overview" className="grid grid-cols-1 gap-4 md:grid-cols-12">
        {/* Trust Score hero card */}
        <Card className="flex flex-col justify-between p-5 md:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary-text" aria-hidden="true" />
              <span className="text-xs font-semibold text-foreground">Experimental Product Trust Score</span>
            </div>
            <Badge tone="neutral">
              {trustScore === null ? "Unavailable" : screening ? "ML indicator" : "Historical indicator"}
            </Badge>
          </div>

          <div className="py-5">
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-bold tracking-tight tabular-nums text-foreground sm:text-5xl">
                {trustScore?.toFixed(1) ?? "Unavailable"}
              </span>
              {trustScore !== null && (
                <span className="font-mono text-base text-muted-foreground tabular-nums">/ 100</span>
              )}
            </div>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-muted-foreground">
              {screening
                ? `100 minus the mean ML screening score across ${totalReviews} reviews.`
                : `Historical batch indicator based on ${totalReviews} reviews.`}
            </p>
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <div className="flex flex-wrap justify-between gap-2 text-xs font-medium tabular-nums">
              <span className="text-positive-text">
                {belowLabel} ({classificationCounts.likelyGenuinePct}%)
              </span>
              {!screening && (
                <span className="text-warning-text">
                  Uncertain ({classificationCounts.uncertainPct}%)
                </span>
              )}
              <span className="text-negative-text">
                {flaggedLabel} ({classificationCounts.suspiciousPct}%)
              </span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-elevated">
              <div
                className="h-full bg-positive transition-ui"
                style={{ width: `${classificationCounts.likelyGenuinePct}%` }}
                title={`${belowLabel}: ${classificationCounts.likelyGenuine} (${classificationCounts.likelyGenuinePct}%)`}
              />
              <div
                className="h-full bg-warning transition-ui"
                style={{ width: `${classificationCounts.uncertainPct}%` }}
                title={`Uncertain: ${classificationCounts.uncertain} (${classificationCounts.uncertainPct}%)`}
              />
              <div
                className="h-full bg-negative transition-ui"
                style={{ width: `${classificationCounts.suspiciousPct}%` }}
                title={`${flaggedLabel}: ${classificationCounts.suspicious} (${classificationCounts.suspiciousPct}%)`}
              />
            </div>
          </div>
        </Card>

        {/* Secondary KPIs */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:col-span-7">
          <Card className="flex flex-col justify-between p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Rating Comparison</span>
              <Scale className="h-4 w-4 text-primary-text" aria-hidden="true" />
            </div>
            <div className="my-3 space-y-1">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
                  {adjustedRating === null ? "Unavailable" : `${adjustedRating.toFixed(2)} / 5`}
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  Original {originalRating === null ? "unavailable" : `${originalRating.toFixed(2)} / 5`}
                </span>
              </div>
              <p className="text-[11px] font-medium text-warning-text">Experimental Adjusted Rating</p>
            </div>
            <p className="border-t border-border pt-2.5 text-[11px] text-muted-foreground">
              {screening
                ? `Mean rating of the ${classificationCounts.likelyGenuine} reviews below the screening cutoff.`
                : "Mean rating within the historical Likely Genuine band."}
            </p>
          </Card>

          <Card className="flex flex-col justify-between p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Review Classification</span>
              <FileCheck className="h-4 w-4 text-primary-text" aria-hidden="true" />
            </div>
            <div className={cn("my-3 grid gap-2", screening ? "grid-cols-2" : "grid-cols-3")}>
              <div className="rounded-lg border border-positive-border bg-positive-bg px-2.5 py-2 text-center">
                <p className="text-lg font-bold tabular-nums text-positive-text">
                  {classificationCounts.likelyGenuine}
                </p>
                <p className="text-[11px] font-medium text-muted-foreground">{belowLabel}</p>
              </div>
              {!screening && (
                <div className="rounded-lg border border-warning-border bg-warning-bg px-2.5 py-2 text-center">
                  <p className="text-lg font-bold tabular-nums text-warning-text">
                    {classificationCounts.uncertain}
                  </p>
                  <p className="text-[11px] font-medium text-muted-foreground">Uncertain</p>
                </div>
              )}
              <div className="rounded-lg border border-negative-border bg-negative-bg px-2.5 py-2 text-center">
                <p className="text-lg font-bold tabular-nums text-negative-text">
                  {classificationCounts.suspicious}
                </p>
                <p className="text-[11px] font-medium text-muted-foreground">{flaggedLabel}</p>
              </div>
            </div>
            <p className="border-t border-border pt-2.5 text-[11px] text-muted-foreground">
              Assessed review split
            </p>
          </Card>

          <Card className="flex flex-col justify-between p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Sentiment Breakdown</span>
              <BarChart3 className="h-4 w-4 text-primary-text" aria-hidden="true" />
            </div>
            <div className="my-2 space-y-2 text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Positive ({sentimentCounts.positivePct}%)</span>
                <span className="font-semibold text-positive-text">{sentimentCounts.positive}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Neutral ({sentimentCounts.neutralPct}%)</span>
                <span className="font-semibold text-foreground">{sentimentCounts.neutral}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Negative ({sentimentCounts.negativePct}%)</span>
                <span className="font-semibold text-negative-text">{sentimentCounts.negative}</span>
              </div>
            </div>
          </Card>

          <Card className="flex flex-col justify-between p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Dataset Coverage</span>
              <Users className="h-4 w-4 text-primary-text" aria-hidden="true" />
            </div>
            <div className="my-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
                {totalReviews}
              </span>
              <span className="text-xs text-muted-foreground">Assessed reviews</span>
            </div>
            <div className="flex items-center justify-between border-t border-border pt-2.5 text-[11px] text-muted-foreground">
              <span>Reported verified purchases</span>
              <span className="font-semibold tabular-nums text-foreground">
                {knownPurchase ? `${verified} of ${knownPurchase} known` : "Unavailable"}
              </span>
            </div>
          </Card>
        </div>
      </section>

      {/* 3. Rating, Sentiment & Timeline Visualizations */}
      <section aria-label="Rating and sentiment visualizations" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Rating Distribution</CardTitle>
            <span className="text-xs text-muted-foreground">5-Star Breakdown</span>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-44 min-w-0">
              <ResponsiveContainer width="100%" height={176} minWidth={0} initialDimension={{ width: 480, height: 176 }}>
                <BarChart data={ratingChartData} margin={{ top: 4, right: 8, left: -22, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="star"
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar name="Reviews" dataKey="count" fill="var(--accent)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2 border-t border-border pt-3">
              {ratingDistribution.map((r) => (
                <div key={r.star} className="flex items-center gap-3 text-xs tabular-nums">
                  <span className="w-12 font-medium text-foreground">{r.star} Star</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-elevated">
                    <div className="h-full rounded-full bg-accent transition-ui" style={{ width: `${r.percentage}%` }} />
                  </div>
                  <span className="min-w-[4.75rem] shrink-0 whitespace-nowrap text-right font-mono text-muted-foreground">
                    {r.count} ({r.percentage}%)
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Sentiment Distribution</CardTitle>
            <span className="text-xs text-muted-foreground">Lexicon polarity share</span>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-44 min-w-0">
              <ResponsiveContainer width="100%" height={176} minWidth={0} initialDimension={{ width: 480, height: 176 }}>
                <BarChart data={sentimentChartData} margin={{ top: 4, right: 8, left: -22, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar name="Reviews" dataKey="count" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                    {sentimentChartData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {!reviewArchive && (
              <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-background/60 p-3">
                  <p className="text-xs font-semibold text-positive-text">Common Positive Topics</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {positiveTopics.length === 0 ? (
                      <span className="text-xs italic text-muted-foreground">No positive topics found</span>
                    ) : (
                      positiveTopics.map((t) => (
                        <Badge key={t.word} tone="neutral">
                          {t.word} ({t.count})
                        </Badge>
                      ))
                    )}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background/60 p-3">
                  <p className="text-xs font-semibold text-negative-text">Common Negative Topics</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {negativeTopics.length === 0 ? (
                      <span className="text-xs italic text-muted-foreground">No negative topics found</span>
                    ) : (
                      negativeTopics.map((t) => (
                        <Badge key={t.word} tone="neutral">
                          {t.word} ({t.count})
                        </Badge>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-12">
          <CardHeader>
            <div className="space-y-0.5">
              <CardTitle>Review timeline</CardTitle>
              <CardDescription>
                {timeline.length
                  ? "Counts use supplied dates. Amber marks days flagged by the burst heuristic."
                  : "No review dates were supplied."}
              </CardDescription>
            </div>
            {timeline.length > 0 && (
              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-accent" aria-hidden="true" />
                  <span>Dated reviews</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-warning" aria-hidden="true" />
                  <span>Burst-associated</span>
                </span>
              </div>
            )}
          </CardHeader>
          {timeline.length > 0 && (
            <CardContent>
              <div className="h-56 min-w-0">
                <ResponsiveContainer width="100%" height={224} minWidth={0} initialDimension={{ width: 720, height: 224 }}>
                  <BarChart data={timelineData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis
                      dataKey="date"
                      minTickGap={30}
                      tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar name="Dated reviews" dataKey="reviews" stackId="volume" fill="var(--accent)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                    <Bar name="Burst-associated" dataKey="burst" stackId="volume" fill="var(--warning)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          )}
        </Card>
      </section>

      {/* 4. Gemini AI summary */}
      {id && <AISummary key={id} path={`analyses/${encodeURIComponent(id)}/ai-summary`} />}

      {/* 5. Suspicious review patterns */}
      <section aria-labelledby="pattern-summary-heading" className="space-y-3">
        <div>
          <h2 id="pattern-summary-heading" className="text-base font-semibold text-foreground">
            Suspicious Pattern Summary
          </h2>
          <p className="text-xs text-muted-foreground">
            Counts show observed supplementary signals. Coverage depends on the review data.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            {
              tag: "Similarity",
              count: suspiciousPatternCounts.duplicateCount,
              label: "Similar / Duplicates",
              icon: Copy,
              tone: "text-primary-text",
            },
            {
              tag: "Mismatch",
              count: suspiciousPatternCounts.ratingMismatchCount,
              label: "Rating-Text Mismatch",
              icon: Scale,
              tone: "text-warning-text",
            },
            {
              tag: "Timeline",
              count: suspiciousPatternCounts.burstCount,
              label: totalReviews < 6 ? "Temporal Baseline Limited" : "Temporal Anomalies",
              icon: Calendar,
              tone: "text-primary-text",
            },
            {
              tag: "Reviewer",
              count: suspiciousPatternCounts.unusualReviewerCount,
              label: "Unusual User Activity",
              icon: Users,
              tone: "text-primary-text",
            },
            {
              tag: "Sentiment",
              count: suspiciousPatternCounts.extremeSentimentCount,
              label: "Extreme Polarity",
              icon: AlertTriangle,
              tone: "text-negative-text",
            },
            {
              tag: "Language",
              count: suspiciousPatternCounts.promotionalLanguageCount,
              label: "Promotional Phrasing",
              icon: Sparkles,
              tone: "text-warning-text",
            },
          ].map(({ tag, count, label, icon: Icon, tone }) => (
            <Card key={tag} className="p-4 space-y-1.5">
              <div className="flex items-center justify-between text-muted-foreground">
                <Icon className={cn("h-4 w-4", tone)} aria-hidden="true" />
                <span className="font-mono text-[10px]">{tag}</span>
              </div>
              <p className="text-2xl font-bold tabular-nums text-foreground">{count}</p>
              <p className="text-[11px] text-muted-foreground">{label}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* 6. Language and screening coverage */}
      {analysisResult.languageCoverage && <LanguageCoveragePanel coverage={analysisResult.languageCoverage} />}

      {!!analysisResult.unassessedReviews?.length && (
        <details className="rounded-xl border border-border bg-surface p-4">
          <summary className="cursor-pointer text-sm font-semibold text-foreground">
            Unassessed reviews ({analysisResult.unassessedReviews.length})
          </summary>
          <ul className="mt-3 divide-y divide-border">
            {analysisResult.unassessedReviews.map((review) => (
              <li key={review.review_id} className="space-y-1 py-2.5">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Link
                    className="font-mono font-semibold text-primary-text hover:underline"
                    href={`/review/${encodeURIComponent(review.review_id)}`}
                  >
                    {review.review_id}
                  </Link>
                  <LanguageBadge processing={review.languageProcessing} />
                </div>
                <p className="truncate text-sm text-foreground" lang={review.languageProcessing.language}>
                  {review.review_text}
                </p>
                <p className="text-xs text-muted-foreground">{review.languageProcessing.reason}</p>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* 7. Detailed review records and methodology */}
      {!reviewArchive && (
        <>
          <section aria-labelledby="attention-heading" className="space-y-3">
            <div>
              <h2 id="attention-heading" className="text-base font-semibold text-foreground">
                Reviews Requiring Attention
              </h2>
              <p className="text-xs text-muted-foreground">
                Reviews with the highest detected anomaly or suspicion signals.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {topSuspiciousReviews.length === 0 ? (
                <Card className="col-span-full p-6 text-center text-xs text-muted-foreground">
                  No reviews reached the screening cutoff.
                </Card>
              ) : (
                topSuspiciousReviews.map((item) => (
                  <Link
                    key={item.review_id}
                    href={`/review/${encodeURIComponent(item.review_id)}`}
                    className="flex flex-col justify-between space-y-3 rounded-xl border border-border bg-surface p-4 transition-ui hover:border-accent/60"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-muted-foreground">{item.review_id}</span>
                        <Badge tone={item.classification === "Suspicious" ? "negative" : "warning"}>
                          <span className="tabular-nums">{item.suspicionScore.toFixed(1)}/100</span> ·{" "}
                          {screeningLabel(item.classification, screening)}
                        </Badge>
                      </div>
                      <p className="line-clamp-3 text-xs leading-relaxed text-foreground">
                        “{item.review_text}”
                      </p>
                    </div>

                    <div className="space-y-1.5 border-t border-border pt-3">
                      <div className="flex items-center justify-between text-[11px] tabular-nums text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Star className="h-3 w-3 text-warning-text" aria-hidden="true" />
                          <span>{item.rating}/5</span>
                        </span>
                        <span>{item.review_date || "Date unavailable"}</span>
                      </div>
                      <p className="line-clamp-1 text-[11px] font-medium text-negative-text">
                        {item.mainReasons[0] || "Anomaly indicator detected"}
                      </p>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </section>

          <Card className="overflow-hidden">
            <div className="flex flex-col gap-4 border-b border-border p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">Review Classification Dataset</h2>
                <p className="text-xs tabular-nums text-muted-foreground">
                  Showing {filteredReviews.length} of {totalReviews} analyzed review records.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-elevated p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setFilterClass("all")}
                    className={cn(
                      "rounded-md px-2.5 py-1 font-medium transition-ui tabular-nums",
                      activeFilter === "all"
                        ? "bg-surface text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    All ({analyzedReviews.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterClass("likely-genuine")}
                    className={cn(
                      "rounded-md px-2.5 py-1 font-medium transition-ui tabular-nums",
                      filterClass === "likely-genuine"
                        ? "bg-positive-bg text-positive-text"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {belowLabel} ({classificationCounts.likelyGenuine})
                  </button>
                  {!screening && (
                    <button
                      type="button"
                      onClick={() => setFilterClass("uncertain")}
                      className={cn(
                        "rounded-md px-2.5 py-1 font-medium transition-ui tabular-nums",
                        filterClass === "uncertain"
                          ? "bg-warning-bg text-warning-text"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      Uncertain ({classificationCounts.uncertain})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setFilterClass("suspicious")}
                    className={cn(
                      "rounded-md px-2.5 py-1 font-medium transition-ui tabular-nums",
                      filterClass === "suspicious"
                        ? "bg-negative-bg text-negative-text"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {flaggedLabel} ({classificationCounts.suspicious})
                  </button>
                </div>

                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    aria-label="Search reviews"
                    placeholder="Search reviews…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-8 min-h-8 w-44 pl-8 text-xs sm:w-56"
                  />
                </div>
              </div>
            </div>

            <div className="max-h-[520px] overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-border bg-elevated text-[11px] font-medium text-muted-foreground">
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
                      <tr key={rev.review_id} className="transition-ui hover:bg-elevated/40">
                        <td className="space-y-1 px-4 py-3 text-muted-foreground">
                          <div className="font-mono text-foreground">{rev.review_id}</div>
                          <LanguageBadge processing={rev.languageProcessing} />
                        </td>
                        <td className="max-w-xs truncate px-4 py-3 font-medium text-foreground">
                          {rev.review_text}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 tabular-nums text-foreground">
                          {rev.rating} / 5
                        </td>
                        <td className="px-4 py-3 capitalize">
                          <Badge
                            tone={
                              rev.sentiment === "positive"
                                ? "positive"
                                : rev.sentiment === "neutral"
                                  ? "neutral"
                                  : "negative"
                            }
                          >
                            <span className="tabular-nums">
                              {rev.sentiment} ({rev.sentimentScore > 0 ? `+${rev.sentimentScore}` : rev.sentimentScore})
                            </span>
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold tabular-nums text-foreground">
                          {rev.suspicionScore.toFixed(1)} / 100
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge
                            tone={
                              rev.classification === "Likely Genuine"
                                ? "positive"
                                : rev.classification === "Uncertain"
                                  ? "warning"
                                  : "negative"
                            }
                          >
                            {screeningLabel(rev.classification, screening)}
                          </Badge>
                        </td>
                        <td className="max-w-xs truncate px-4 py-3 text-muted-foreground">
                          {rev.mainReasons[0] || "No heuristic explanation available"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <Link
                            href={`/review/${encodeURIComponent(rev.review_id)}`}
                            className="inline-flex items-center gap-0.5 font-medium text-primary-text hover:underline"
                          >
                            <span>Inspect</span>
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {/* Explanation Panel */}
      <Card elevated className="p-5 space-y-2">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-primary-text" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-foreground">How this score is calculated</h2>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {screening
            ? "The trust score and adjusted rating summarize the submitted reviews. They are experimental indicators. A review below the cutoff can still be deceptive."
            : "The historical trust score subtracts 60% of mean hybrid suspicion and 40 times the fraction classified as Suspicious from 100."}
        </p>
        <p className="text-[11px] text-muted-foreground">
          {screening
            ? "Decisions use the unrounded ML score. Missing metadata can limit heuristic evidence."
            : "The historical bands are 0–39 Likely Genuine, 40–69 Uncertain and 70–100 Suspicious."}
        </p>
      </Card>
    </div>
  );
}
