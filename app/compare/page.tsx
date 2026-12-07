"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, Download, Package, Scale } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { errorMessage, retrievalMessage, submitAnalysis } from "@/lib/api";
import { AISummary } from "@/components/AISummary";
import { LanguageCoveragePanel } from "@/components/ReviewLanguage";
import { ChartTooltip } from "@/components/charts/ChartParts";
import {
  comparisonId,
  comparisonNotes,
  comparisonUrl,
  downloadComparison,
  getComparisonOptions,
  interpretation,
  sourceKind,
  type ComparisonEntry,
} from "@/lib/comparison";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { Input, Select } from "@/components/ui/Input";
import { buttonStyles } from "@/components/ui/Button";
import { PanelSkeleton } from "@/components/ui/Skeleton";

const patternLabels = {
  duplicateCount: "Near-duplicate text",
  ratingMismatchCount: "Rating and sentiment mismatch",
  burstCount: "Unusual review timing",
  unusualReviewerCount: "Unusual reviewer activity",
  extremeSentimentCount: "Extreme sentiment",
  promotionalLanguageCount: "Promotional or repetitive language",
} as const;

type Side = {
  mode: "url" | "saved";
  url: string;
  source: "automatic" | "snapshot";
  savedId: string;
  result?: ComparisonEntry;
  progress?: string;
  error?: string;
};
type SideIndex = 0 | 1;
const indices = [0, 1] as const;
const labels = ["Product A", "Product B"] as const;

function initialSide(savedId: string, savedMode: boolean): Side {
  return { mode: savedMode ? "saved" : "url", url: "", source: "automatic", savedId };
}

function metric(value: number | null | undefined, suffix: string) {
  return value == null ? "Unavailable" : `${value.toFixed(2)}${suffix}`;
}

function dateText(date?: string) {
  return date && !Number.isNaN(Date.parse(date)) ? new Date(date).toLocaleString() : "Unavailable";
}

function ProductImage({ image }: { image?: string }) {
  const [failed, setFailed] = useState(false);
  if (
    !failed &&
    image &&
    /^https:\/\/(?:m\.media-amazon\.com|images-(?:na|eu)\.ssl-images-amazon\.com|rukminim[1-4]\.flixcart\.com)\//.test(image)
  ) {
    // The provider supplies an HTTPS URL on an approved marketplace image host.
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        className="h-12 w-12 shrink-0 rounded-lg border border-border bg-white object-contain p-1"
        src={image}
        width={48}
        height={48}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg border border-border bg-elevated text-muted-foreground">
      <Package aria-hidden="true" className="h-5 w-5" />
    </span>
  );
}

function DataLine({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-3 border-b border-border/60 py-2 last:border-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words text-xs font-medium tabular-nums text-foreground">{value ?? "Unavailable"}</dd>
    </div>
  );
}

function ResultCard({ item, label }: { item: ComparisonEntry; label: string }) {
  const archive = item.reviewArchive;
  const acquisition = item.reviewAcquisition;
  const flagged = item.classificationCounts?.suspicious;
  const tracks = [
    ["positive", "Positive", "bg-positive"],
    ["neutral", "Neutral", "bg-muted-foreground"],
    ["negative", "Negative", "bg-negative"],
  ] as const;
  const stats = [
    ["Experimental Product Trust Score", metric(item.trustScore, "/100")],
    ["Original sample rating", metric(item.originalRating, "/5")],
    ["Experimental adjusted rating", metric(item.adjustedRating, "/5")],
    ["Analyzed reviews", item.totalReviews],
    [
      "Flagged for review",
      flagged == null || !item.totalReviews ? "Unavailable" : `${flagged} (${((100 * flagged) / item.totalReviews).toFixed(1)}%)`,
    ],
  ] as const;

  return (
    <Card className="p-5 sm:p-6">
      <article aria-label={`${label} results`} className="space-y-5">
        <div className="flex items-start gap-3">
          <ProductImage key={acquisition?.listingImageUrl ?? ""} image={acquisition?.listingImageUrl} />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="accent">{label} · {item.marketplace || "Marketplace unavailable"}</Badge>
              <Badge tone="neutral">{item.analysisSource === "browser_extension" ? "Browser Extension" : "Website"}</Badge>
            </div>
            <h2 className="break-words text-lg font-bold tracking-tight text-foreground">
              {item.productName || "Unnamed product"}
            </h2>
          </div>
        </div>

        <Link
          href={{ pathname: "/dashboard", query: { analysis: item.id } }}
          prefetch={false}
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary-text underline-offset-4 hover:underline"
        >
          <span>Open {label} dashboard</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>

        <dl className="rounded-lg border border-border bg-background/60 px-3.5 py-1">
          {stats.map(([title, value]) => (
            <DataLine key={title} label={title} value={value} />
          ))}
        </dl>

        {item.languageCoverage && <LanguageCoveragePanel coverage={item.languageCoverage} />}

        <section className="space-y-2.5 border-t border-border pt-4">
          <h3 className="text-xs font-semibold text-foreground">Sentiment distribution</h3>
          {item.totalReviews > 0 && item.sentimentCounts ? (
            <ul className="space-y-2">
              {tracks.map(([key, title, color]) => {
                const count = item.sentimentCounts?.[key];
                const pct = item.sentimentCounts?.[`${key}Pct`];
                return (
                  <li key={key} className="text-xs tabular-nums">
                    <div className="flex justify-between gap-2">
                      <span className="text-muted-foreground">{title}</span>
                      <span className="font-medium text-foreground">
                        {count == null || pct == null ? "Unavailable" : `${count} (${pct}%)`}
                      </span>
                    </div>
                    {pct != null && (
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-elevated" aria-hidden="true">
                        <div
                          className={`h-full rounded-full ${color}`}
                          style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">Unavailable</p>
          )}
        </section>

        <section
          className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2"
          aria-label="Review topics"
        >
          {(
            [
              ["Positive topics", item.positiveTopics],
              ["Negative topics", item.negativeTopics],
            ] as const
          ).map(([title, topics]) => (
            <div key={title}>
              <h3 className="text-xs font-semibold text-foreground">{title}</h3>
              {topics?.length ? (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {topics.map(({ word, count }) => (
                    <li
                      key={word}
                      className="max-w-full break-words rounded-md border border-border bg-elevated px-2 py-0.5 text-xs"
                    >
                      {word} ({count})
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {archive ? "Unavailable in aggregate-only archive" : "Unavailable"}
                </p>
              )}
            </div>
          ))}
        </section>

        <section className="space-y-1.5 border-t border-border pt-4">
          <h3 className="text-xs font-semibold text-foreground">Suspicious pattern analytics</h3>
          <p className="text-[11px] text-muted-foreground">
            Counts reflect observed signals. Missing metadata can limit detection.
          </p>
          <dl>
            {(Object.keys(patternLabels) as (keyof typeof patternLabels)[]).map((key) => (
              <DataLine
                key={key}
                label={patternLabels[key]}
                value={item.totalReviews ? item.suspiciousPatternCounts?.[key] : null}
              />
            ))}
          </dl>
        </section>

        <section className="space-y-1.5 border-t border-border pt-4">
          <h3 className="text-xs font-semibold text-foreground">Model and review data</h3>
          <dl>
            <DataLine label="Model" value={item.modelName} />
            <DataLine label="Training dataset" value={item.modelDataset} />
            <DataLine label="Training dataset fingerprint" value={item.datasetDigest?.slice(0, 12)} />
            <DataLine label="Scoring version" value={item.scoringVersion} />
            <DataLine
              label="Screening rule"
              value={
                item.screening
                  ? `${item.screening.method === "ml-only" ? "ML only" : item.screening.method}, cutoff ${item.screening.threshold}/100`
                  : null
              }
            />
            <DataLine label="Analysis date" value={dateText(item.analysisDate)} />
            <DataLine label="Source type" value={sourceKind(item)} />
            <DataLine
              label="Analysis source"
              value={item.analysisSource === "browser_extension" ? "Browser Extension" : "Website"}
            />
            {acquisition?.sampleScope && <DataLine label="Sample scope" value={acquisition.sampleScope} />}
            {acquisition?.partial && <DataLine label="Retrieval coverage" value="Partial retrieval" />}
            <DataLine
              label="Review data source"
              value={archive?.sourceName || acquisition?.sourceName || item.provenance || item.inputSource}
            />
            <DataLine label="Reported collection period" value={archive?.collectionPeriod} />
            {archive && (
              <>
                <DataLine label="Archive release" value={archive.release} />
                <DataLine
                  label="Sample review dates"
                  value={
                    archive.reviewDateFrom && archive.reviewDateThrough
                      ? `${archive.reviewDateFrom} to ${archive.reviewDateThrough}`
                      : null
                  }
                />
                <DataLine label="Usable reviews in archive" value={archive.archivedReviewCount} />
              </>
            )}
            {acquisition && (
              <>
                <DataLine label="Retrieved at" value={dateText(acquisition.retrievedAt)} />
                {acquisition.acquisitionMode === "completed-run" && acquisition.providerFinishedAt && (
                  <DataLine
                    label="Original collection finished"
                    value={dateText(acquisition.providerFinishedAt)}
                  />
                )}
                <DataLine label="Marketplace listing review count" value={acquisition.listingReviewCount} />
              </>
            )}
          </dl>
        </section>
      </article>
    </Card>
  );
}

function CompareContent({ firstId, secondId }: { firstId: string; secondId: string }) {
  const [sides, setSides] = useState<[Side, Side]>([
    initialSide(firstId, Boolean(firstId || secondId)),
    initialSide(secondId, Boolean(firstId || secondId)),
  ]);
  const [catalog, setCatalog] = useState<Record<string, ComparisonEntry>>({});
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [working, setWorking] = useState(false);
  const [formError, setFormError] = useState("");
  const [reportError, setReportError] = useState("");
  const [reporting, setReporting] = useState(false);
  const submitting = useRef(false);

  function remember(entries: ComparisonEntry[]) {
    setCatalog((current) => ({ ...current, ...Object.fromEntries(entries.map((entry) => [entry.id, entry])) }));
  }

  async function load(offset: number, signal?: AbortSignal) {
    setLoading(true);
    setCatalogError("");
    try {
      const include = offset === 0 ? [firstId, secondId].filter(Boolean) : [];
      const page = await getComparisonOptions(offset, include, signal);
      if (signal?.aborted) return;
      remember([...page.entries, ...page.included]);
      setNextOffset(page.nextOffset);
    } catch (failure) {
      if (!signal?.aborted) setCatalogError(errorMessage(failure));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(0, controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstId, secondId]);

  function update(index: SideIndex, patch: Partial<Side>) {
    setSides((current) => {
      const next: [Side, Side] = [...current];
      next[index] = { ...next[index], ...patch };
      return next;
    });
  }

  function change(index: SideIndex, patch: Partial<Side>) {
    setFormError("");
    setReportError("");
    update(index, { ...patch, result: undefined, error: undefined, progress: undefined });
  }

  const results = sides.map((side) => (side.mode === "saved" ? catalog[side.savedId] : side.result));
  const [a, b] = results;
  const sameAnalysis = Boolean(a && b && a.id === b.id);
  const comparison = a && b && !sameAnalysis ? comparisonNotes(a, b) : null;
  const entries = Object.values(catalog).sort((x, y) => (y.analysisDate || "").localeCompare(x.analysisDate || ""));

  const chartData =
    comparison && a && b
      ? [
          {
            metric: "Trust score",
            a: a.trustScore != null ? Number(a.trustScore.toFixed(1)) : 0,
            b: b.trustScore != null ? Number(b.trustScore.toFixed(1)) : 0,
          },
          {
            metric: "Positive %",
            a: a.sentimentCounts?.positivePct ?? 0,
            b: b.sentimentCounts?.positivePct ?? 0,
          },
          {
            metric: "Flagged %",
            a: a.totalReviews && a.classificationCounts?.suspicious != null
              ? Number(((100 * a.classificationCounts.suspicious) / a.totalReviews).toFixed(1))
              : 0,
            b: b.totalReviews && b.classificationCounts?.suspicious != null
              ? Number(((100 * b.classificationCounts.suspicious) / b.totalReviews).toFixed(1))
              : 0,
          },
        ]
      : [];

  async function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setFormError("");
    setReportError("");
    const local = ["127.0.0.1", "localhost", "[::1]"].includes(window.location.hostname);
    const parsed = sides.map((side, index) => {
      if (side.mode === "saved") {
        if (!results[index]) update(indices[index], { error: "Choose an available analysis from your history." });
        return null;
      }
      try {
        const value = comparisonUrl(side.url, side.source === "snapshot", local);
        update(indices[index], { error: undefined });
        return value;
      } catch (failure) {
        update(indices[index], { error: errorMessage(failure) });
        return null;
      }
    });
    if (sides.some((side, index) => (side.mode === "saved" ? !results[index] : !parsed[index]))) return;
    const keys = sides.map((side, index) => {
      if (side.mode === "url") return parsed[index]?.key;
      const entry = results[index];
      const url = entry?.reviewArchive?.productUrl || entry?.reviewAcquisition?.productUrl;
      try {
        return url ? comparisonUrl(url, true, local).key : undefined;
      } catch {
        return undefined;
      }
    });
    if (keys[0] && keys[0] === keys[1]) {
      setFormError("Enter two different products. Both URLs identify the same listing.");
      return;
    }
    if (sameAnalysis) return;

    const pending = indices.filter((index) => parsed[index] && !results[index]);
    if (!pending.length) return;
    submitting.current = true;
    setWorking(true);
    try {
      await Promise.all(
        pending.map(async (index) => {
          const item = parsed[index];
          if (!item) return;
          update(index, { progress: "Retrieving reviews and running analysis…", error: undefined });
          try {
            const result = await submitAnalysis(item.input, (progress) =>
              update(index, { progress: retrievalMessage(progress) }),
            );
            if (!result.id) throw new Error("The analysis completed without a saved record. Check your history before retrying.");
            const entry: ComparisonEntry = { ...result, id: result.id };
            remember([entry]);
            update(index, { result: entry, progress: undefined });
          } catch (failure) {
            update(index, { progress: undefined, error: errorMessage(failure) });
          }
        }),
      );
    } finally {
      setWorking(false);
      submitting.current = false;
    }
  }

  async function report(format: "pdf" | "csv") {
    if (!a || !b || sameAnalysis) return;
    setReporting(true);
    setReportError("");
    try {
      await downloadComparison(a.id, b.id, format);
    } catch (failure) {
      setReportError(errorMessage(failure));
    } finally {
      setReporting(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="space-y-1 border-b border-border pb-5">
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          <Scale className="h-6 w-6 shrink-0 text-primary-text" aria-hidden="true" />
          <span>Compare products</span>
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Compare review screening results from two product URLs or analyses in your private history.
        </p>
      </header>

      <form onSubmit={compare} noValidate className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {indices.map((index) => {
            const side = sides[index];
            const label = labels[index];
            const other = results[1 - index];
            return (
              <Card key={label} className="p-5">
                <fieldset className="space-y-3.5" disabled={working}>
                  <legend className="text-sm font-semibold text-foreground">{label}</legend>
                  <label className="block space-y-1.5 text-xs font-medium text-foreground">
                    <span id={`compare-input-${index}`}>{label} input</span>
                    <Select
                      aria-labelledby={`compare-input-${index}`}
                      value={side.mode}
                      onChange={(event) => change(index, { mode: event.target.value as Side["mode"] })}
                    >
                      <option value="url">Product URL</option>
                      <option value="saved">Saved analysis</option>
                    </Select>
                  </label>
                  {side.mode === "url" ? (
                    <>
                      <label className="block space-y-1.5 text-xs font-medium text-foreground">
                        <span>{label} URL</span>
                        <Input
                          type="url"
                          inputMode="url"
                          value={side.url}
                          maxLength={2048}
                          placeholder="https://www.amazon.in/dp/… or https://www.flipkart.com/…"
                          onChange={(event) => change(index, { url: event.target.value })}
                          className="font-mono text-xs sm:text-sm"
                        />
                      </label>
                      <label className="block space-y-1.5 text-xs font-medium text-foreground">
                        <span id={`compare-source-${index}`}>{label} review source</span>
                        <Select
                          aria-labelledby={`compare-source-${index}`}
                          value={side.source}
                          onChange={(event) => change(index, { source: event.target.value as Side["source"] })}
                        >
                          <option value="automatic">Automatic marketplace source</option>
                          <option value="snapshot">Configured review snapshot</option>
                        </Select>
                      </label>
                    </>
                  ) : (
                    <label className="block space-y-1.5 text-xs font-medium text-foreground">
                      <span id={`compare-saved-${index}`}>{label} saved analysis</span>
                      <Select
                        aria-labelledby={`compare-saved-${index}`}
                        value={side.savedId}
                        onChange={(event) => change(index, { savedId: event.target.value })}
                      >
                        <option value="">{loading ? "Loading private history…" : "Select an analysis"}</option>
                        {side.savedId && !catalog[side.savedId] && (
                          <option value={side.savedId}>
                            {loading ? "Loading selected analysis…" : "Analysis unavailable"}
                          </option>
                        )}
                        {entries.map((entry) => (
                          <option
                            key={entry.id}
                            value={entry.id}
                            disabled={entry.id === other?.id && entry.id !== side.savedId}
                          >
                            {entry.productName || "Unnamed product"} · {entry.marketplace || entry.inputSource || "Unknown source"} ·{" "}
                            {entry.analysisSource === "browser_extension" ? "Browser Extension" : "Website"} ·{" "}
                            {dateText(entry.analysisDate)}
                          </option>
                        ))}
                      </Select>
                    </label>
                  )}
                  {side.progress && (
                    <p role="status" className="text-xs text-muted-foreground">
                      {side.progress}
                    </p>
                  )}
                  {side.error && <Alert tone="negative">{side.error}</Alert>}
                  {side.mode === "saved" && !loading && !catalogError && !entries.length && (
                    <p className="text-xs text-muted-foreground">No saved analyses yet.</p>
                  )}
                  {side.mode === "saved" && !loading && !catalogError && side.savedId && !catalog[side.savedId] && (
                    <Alert tone="negative">That analysis is unavailable in your private history.</Alert>
                  )}
                </fieldset>
              </Card>
            );
          })}
        </div>

        {sides.some((side) => side.mode === "saved") && (nextOffset != null || catalogError) && (
          <div className="flex flex-wrap items-center gap-3">
            {catalogError && <Alert tone="negative">{catalogError}</Alert>}
            <button
              type="button"
              className={buttonStyles({ variant: "secondary", size: "sm" })}
              disabled={loading || working}
              onClick={() => void load(nextOffset ?? 0)}
            >
              {catalogError ? "Retry loading history" : "Load older analyses"}
            </button>
          </div>
        )}

        {(formError || sameAnalysis) && (
          <Alert tone="negative">{formError || "Select two different analyses."}</Alert>
        )}

        {sides.some((side, index) => side.mode === "url" && !results[index]) && (
          <button
            type="submit"
            disabled={working}
            className={buttonStyles({ variant: "primary", size: "lg" })}
          >
            <Scale className="h-4 w-4" aria-hidden="true" />
            <span>
              {working ? "Analyzing products…" : results.some(Boolean) ? "Analyze remaining product" : "Analyze and compare"}
            </span>
          </button>
        )}
      </form>

      {comparison && (
        <Card>
          <section className="space-y-4 p-5 sm:p-6" aria-labelledby="comparison-insight">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-2xl space-y-1.5">
                <h2 id="comparison-insight" className="text-base font-semibold text-foreground">
                  Comparison insight
                </h2>
                <p className="text-sm text-foreground">{comparison.insight}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">{interpretation}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(["pdf", "csv"] as const).map((format) => (
                  <button
                    key={format}
                    type="button"
                    disabled={reporting}
                    onClick={() => void report(format)}
                    className={buttonStyles({ variant: "secondary", size: "sm" })}
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download comparison {format.toUpperCase()}</span>
                  </button>
                ))}
              </div>
            </div>

            {reportError && <Alert tone="negative">{reportError}</Alert>}

            {comparison.warnings.length > 0 && (
              <div className="rounded-lg border border-warning-border bg-warning-bg p-3.5 text-warning-text">
                <h3 className="text-xs font-semibold">Comparability warnings</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs">
                  {comparison.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}

            {chartData.length > 0 && (
              <div className="border-t border-border pt-4">
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  Side-by-side share comparison (%)
                </p>
                <div className="h-48 min-w-0">
                  <ResponsiveContainer width="100%" height={192} minWidth={0} initialDimension={{ width: 640, height: 192 }}>
                    <BarChart data={chartData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--border)" />
                      <XAxis
                        dataKey="metric"
                        tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<ChartTooltip valueSuffix="" />} />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar name="Product A" dataKey="a" fill="var(--accent)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                      <Bar name="Product B" dataKey="b" fill="var(--positive)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </section>
        </Card>
      )}

      {comparison && a && b && (
        <AISummary
          comparison
          key={`${a.id}:${b.id}`}
          path={`analyses/comparison/ai-summary?${new URLSearchParams({ left: a.id, right: b.id })}`}
        />
      )}

      {results.some(Boolean) && !sameAnalysis && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {indices.map((index) => {
            const item = results[index];
            return item ? (
              <ResultCard key={labels[index]} item={item} label={labels[index]} />
            ) : (
              <Card key={labels[index]} className="border-dashed p-6 text-xs text-muted-foreground">
                {labels[index]} will appear here when its analysis is available.
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CompareSelection() {
  const params = useSearchParams();
  const firstId = comparisonId(params.get("left"));
  const secondId = comparisonId(params.get("right"));
  return <CompareContent key={`${firstId}:${secondId}`} firstId={firstId} secondId={secondId} />;
}

export default function ComparePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <PanelSkeleton label="Opening product comparison…" lines={4} />
        </div>
      }
    >
      <CompareSelection />
    </Suspense>
  );
}
