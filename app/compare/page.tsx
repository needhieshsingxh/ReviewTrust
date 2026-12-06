"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, Download, Package, Scale } from "lucide-react";
import { errorMessage, retrievalMessage, submitAnalysis } from "@/lib/api";
import { AISummary } from "@/components/AISummary";
import { LanguageCoveragePanel } from "@/components/ReviewLanguage";
import {
  comparisonId, comparisonNotes, comparisonUrl, downloadComparison, getComparisonOptions, interpretation,
  sourceKind, type ComparisonEntry,
} from "@/lib/comparison";

const field = "w-full min-w-0 rounded-md border border-border bg-background px-3 py-2 text-sm";
const button = "inline-flex items-center justify-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50";
const card = "min-w-0 rounded-lg border border-border bg-card p-4 sm:p-6";
const grid = "grid grid-cols-1 gap-4 md:grid-cols-2";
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
  if (!failed && image && /^https:\/\/(?:m\.media-amazon\.com|images-(?:na|eu)\.ssl-images-amazon\.com|rukminim[1-4]\.flixcart\.com)\//.test(image)) {
    // The provider supplies an HTTPS URL on an approved marketplace image host.
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="h-14 w-14 shrink-0 rounded-md border border-border bg-white object-contain p-1"
      src={image} width={56} height={56} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
  }
  return <span className="grid h-14 w-14 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"><Package aria-hidden="true" className="h-6 w-6" /></span>;
}

function DataLine({ label, value }: { label: string; value?: string | number | null }) {
  return <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-3 border-b border-border/60 py-2 last:border-0">
    <dt className="text-sm text-muted-foreground">{label}</dt>
    <dd className="break-words text-sm font-medium">{value ?? "Unavailable"}</dd>
  </div>;
}

function ResultCard({ item, label }: { item: ComparisonEntry; label: string }) {
  const archive = item.reviewArchive;
  const acquisition = item.reviewAcquisition;
  const flagged = item.classificationCounts?.suspicious;
  const tracks = [
    ["positive", "Positive", "bg-emerald-500"], ["neutral", "Neutral", "bg-slate-500"], ["negative", "Negative", "bg-rose-500"],
  ] as const;
  const stats = [
    ["Experimental Product Trust Score", metric(item.trustScore, "/100")],
    ["Original sample rating", metric(item.originalRating, "/5")],
    ["Experimental adjusted rating", metric(item.adjustedRating, "/5")],
    ["Analyzed reviews", item.totalReviews],
    ["Flagged for review", flagged == null || !item.totalReviews ? "Unavailable" : `${flagged} (${(100 * flagged / item.totalReviews).toFixed(1)}%)`],
  ] as const;
  return (
    <article className={card} aria-label={`${label} results`}>
      <div className="flex items-start gap-3">
        <ProductImage key={acquisition?.listingImageUrl ?? ""} image={acquisition?.listingImageUrl} />
        <div className="min-w-0">
          <p className="text-xs font-semibold text-primary">{label} · {item.marketplace || "Marketplace unavailable"}</p>
          <h2 className="mt-1 break-words text-xl font-bold tracking-tight">{item.productName || "Unnamed product"}</h2>
        </div>
      </div>
      <Link href={{ pathname: "/dashboard", query: { analysis: item.id } }} prefetch={false}
        className="mt-3 inline-flex items-center gap-1 rounded text-sm font-semibold text-primary underline-offset-4 hover:underline">
        Open {label} dashboard <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
      </Link>
      <dl className="mt-4">{stats.map(([title, value]) => <DataLine key={title} label={title} value={value} />)}</dl>
      {item.languageCoverage && <div className="mt-4"><LanguageCoveragePanel coverage={item.languageCoverage} /></div>}

      <section className="mt-5 border-t border-border pt-4">
        <h3 className="text-sm font-semibold">Sentiment distribution</h3>
        {item.totalReviews > 0 && item.sentimentCounts ? <ul className="mt-2 space-y-2">
          {tracks.map(([key, title, color]) => {
            const count = item.sentimentCounts?.[key];
            const pct = item.sentimentCounts?.[`${key}Pct`];
            return <li key={key} className="text-sm">
              <div className="flex justify-between gap-2"><span>{title}</span><span>{count == null || pct == null ? "Unavailable" : `${count} (${pct}%)`}</span></div>
              {pct != null && <div className="mt-1 h-1.5 rounded-full bg-muted" aria-hidden="true">
                <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
              </div>}
            </li>;
          })}
        </ul> : <p className="mt-2 text-sm text-muted-foreground">Unavailable</p>}
      </section>

      <section className="mt-5 grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2" aria-label="Review topics">
        {([["Positive topics", item.positiveTopics], ["Negative topics", item.negativeTopics]] as const).map(([title, topics]) => (
          <div key={title}>
            <h3 className="text-sm font-semibold">{title}</h3>
            {topics?.length ? <ul className="mt-2 flex flex-wrap gap-1.5">
              {topics.map(({ word, count }) => <li key={word} className="max-w-full break-words rounded-md bg-muted px-2 py-1 text-xs">{word} ({count})</li>)}
            </ul> : <p className="mt-2 text-sm text-muted-foreground">{archive ? "Unavailable in aggregate-only archive" : "Unavailable"}</p>}
          </div>
        ))}
      </section>

      <section className="mt-5 border-t border-border pt-4">
        <h3 className="text-sm font-semibold">Suspicious pattern analytics</h3>
        <p className="my-1 text-xs text-muted-foreground">Counts reflect observed signals. Missing metadata can limit detection.</p>
        <dl>{(Object.keys(patternLabels) as (keyof typeof patternLabels)[]).map((key) => (
          <DataLine key={key} label={patternLabels[key]} value={item.totalReviews ? item.suspiciousPatternCounts?.[key] : null} />
        ))}</dl>
      </section>

      <section className="mt-5 border-t border-border pt-4">
        <h3 className="text-sm font-semibold">Model and review data</h3>
        <dl className="mt-1">
          <DataLine label="Model" value={item.modelName} />
          <DataLine label="Training dataset" value={item.modelDataset} />
          <DataLine label="Training dataset fingerprint" value={item.datasetDigest?.slice(0, 12)} />
          <DataLine label="Scoring version" value={item.scoringVersion} />
          <DataLine label="Screening rule" value={item.screening ? `${item.screening.method === "ml-only" ? "ML only" : item.screening.method}, cutoff ${item.screening.threshold}/100` : null} />
          <DataLine label="Analysis date" value={dateText(item.analysisDate)} />
          <DataLine label="Source type" value={sourceKind(item)} />
          <DataLine label="Analysis source" value={item.analysisSource === "browser_extension" ? "Browser Extension" : "Website"} />
          {acquisition?.sampleScope && <DataLine label="Sample scope" value={acquisition.sampleScope} />}
          {acquisition?.partial && <DataLine label="Retrieval coverage" value="Partial retrieval" />}
          <DataLine label="Review data source" value={archive?.sourceName || acquisition?.sourceName || item.provenance || item.inputSource} />
          <DataLine label="Reported collection period" value={archive?.collectionPeriod} />
          {archive && <>
            <DataLine label="Archive release" value={archive.release} />
            <DataLine label="Sample review dates" value={archive.reviewDateFrom && archive.reviewDateThrough ? `${archive.reviewDateFrom} to ${archive.reviewDateThrough}` : null} />
            <DataLine label="Usable reviews in archive" value={archive.archivedReviewCount} />
          </>}
          {acquisition && <>
            <DataLine label="Retrieved at" value={dateText(acquisition.retrievedAt)} />
            {acquisition.acquisitionMode === "completed-run" && acquisition.providerFinishedAt && (
              <DataLine label="Original collection finished" value={dateText(acquisition.providerFinishedAt)} />
            )}
            <DataLine label="Marketplace listing review count" value={acquisition.listingReviewCount} />
          </>}
        </dl>
      </section>
    </article>
  );
}

function CompareContent({ firstId, secondId }: { firstId: string; secondId: string }) {
  const [sides, setSides] = useState<[Side, Side]>([
    initialSide(firstId, Boolean(firstId || secondId)), initialSide(secondId, Boolean(firstId || secondId)),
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
    // The component is keyed by the requested analyses.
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

  const results = sides.map((side) => side.mode === "saved" ? catalog[side.savedId] : side.result);
  const [a, b] = results;
  const sameAnalysis = Boolean(a && b && a.id === b.id);
  const comparison = a && b && !sameAnalysis ? comparisonNotes(a, b) : null;
  const entries = Object.values(catalog).sort((x, y) => (y.analysisDate || "").localeCompare(x.analysisDate || ""));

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
    if (sides.some((side, index) => side.mode === "saved" ? !results[index] : !parsed[index])) return;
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
      await Promise.all(pending.map(async (index) => {
        const item = parsed[index];
        if (!item) return;
        update(index, { progress: "Retrieving reviews and running analysis…", error: undefined });
        try {
          const result = await submitAnalysis(item.input, (progress) => update(index, { progress: retrievalMessage(progress) }));
          if (!result.id) throw new Error("The analysis completed without a saved record. Check your history before retrying.");
          const entry: ComparisonEntry = { ...result, id: result.id };
          remember([entry]);
          update(index, { result: entry, progress: undefined });
        } catch (failure) {
          update(index, { progress: undefined, error: errorMessage(failure) });
        }
      }));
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
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="space-y-2 border-b border-border pb-5">
        <h1 className="flex items-center gap-3 text-2xl font-bold tracking-tight sm:text-3xl">
          <Scale className="h-7 w-7 shrink-0 text-primary" aria-hidden="true" /> Compare products
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">Compare review screening results from two product URLs or analyses in your private history.</p>
      </header>
      <form onSubmit={compare} noValidate className="space-y-3">
        <div className={grid}>
          {indices.map((index) => {
            const side = sides[index];
            const label = labels[index];
            const other = results[1 - index];
            return <fieldset key={label} className={`${card} space-y-3`} disabled={working}>
              <legend className="px-1 text-base font-semibold">{label}</legend>
              <label className="block space-y-1 text-sm font-medium">
                <span id={`compare-input-${index}`}>{label} input</span>
                <select aria-labelledby={`compare-input-${index}`} className={field} value={side.mode} onChange={(event) => change(index, { mode: event.target.value as Side["mode"] })}>
                  <option value="url">Product URL</option>
                  <option value="saved">Saved analysis</option>
                </select>
              </label>
              {side.mode === "url" ? <>
                <label className="block space-y-1 text-sm font-medium">
                  <span>{label} URL</span>
                  <input className={field} type="url" inputMode="url" value={side.url} maxLength={2048}
                    placeholder="https://www.amazon.in/dp/… or https://www.flipkart.com/…"
                    onChange={(event) => change(index, { url: event.target.value })} />
                </label>
                <label className="block space-y-1 text-sm font-medium">
                  <span id={`compare-source-${index}`}>{label} review source</span>
                  <select aria-labelledby={`compare-source-${index}`} className={field} value={side.source} onChange={(event) => change(index, { source: event.target.value as Side["source"] })}>
                    <option value="automatic">Automatic marketplace source</option>
                    <option value="snapshot">Configured review snapshot</option>
                  </select>
                </label>
              </> : <label className="block space-y-1 text-sm font-medium">
                <span id={`compare-saved-${index}`}>{label} saved analysis</span>
                <select aria-labelledby={`compare-saved-${index}`} className={field} value={side.savedId} onChange={(event) => change(index, { savedId: event.target.value })}>
                  <option value="">{loading ? "Loading private history…" : "Select an analysis"}</option>
                  {side.savedId && !catalog[side.savedId] && <option value={side.savedId}>{loading ? "Loading selected analysis…" : "Analysis unavailable"}</option>}
                  {entries.map((entry) => <option key={entry.id} value={entry.id} disabled={entry.id === other?.id && entry.id !== side.savedId}>
                    {entry.productName || "Unnamed product"} · {entry.marketplace || entry.inputSource || "Unknown source"} · {entry.analysisSource === "browser_extension" ? "Browser Extension" : "Website"} · {dateText(entry.analysisDate)}
                  </option>)}
                </select>
              </label>}
              {side.progress && <p role="status" className="text-sm text-muted-foreground">{side.progress}</p>}
              {side.error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{side.error}</p>}
              {side.mode === "saved" && !loading && !catalogError && !entries.length && <p className="text-sm text-muted-foreground">No saved analyses yet.</p>}
              {side.mode === "saved" && !loading && !catalogError && side.savedId && !catalog[side.savedId] &&
                <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">That analysis is unavailable in your private history.</p>}
            </fieldset>;
          })}
        </div>
        {sides.some((side) => side.mode === "saved") && (nextOffset != null || catalogError) &&
          <div className="flex flex-wrap items-center gap-3">
            {catalogError && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{catalogError}</p>}
            <button type="button" className={button} disabled={loading || working}
              onClick={() => void load(nextOffset ?? 0)}>{catalogError ? "Retry loading history" : "Load older analyses"}</button>
          </div>}
        {(formError || sameAnalysis) && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{formError || "Select two different analyses."}</p>}
        {sides.some((side, index) => side.mode === "url" && !results[index]) &&
          <button type="submit" disabled={working} className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60">
            <Scale className="h-4 w-4" aria-hidden="true" />{working ? "Analyzing products…" : results.some(Boolean) ? "Analyze remaining product" : "Analyze and compare"}
          </button>}
      </form>

      {comparison && <section className={`${card} space-y-3`} aria-labelledby="comparison-insight">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl space-y-1">
            <h2 id="comparison-insight" className="text-lg font-semibold">Comparison insight</h2>
            <p className="text-sm">{comparison.insight}</p>
            <p className="text-sm text-muted-foreground">{interpretation}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["pdf", "csv"] as const).map((format) => <button key={format} type="button" disabled={reporting} onClick={() => void report(format)} className={button}>
              <Download className="h-4 w-4" aria-hidden="true" /> Download comparison {format.toUpperCase()}
            </button>)}
          </div>
        </div>
        {reportError && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{reportError}</p>}
        {comparison.warnings.length > 0 && <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3">
          <h3 className="text-sm font-semibold">Comparability warnings</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{comparison.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
        </div>}
      </section>}

      {comparison && a && b && <AISummary comparison key={`${a.id}:${b.id}`}
        path={`analyses/comparison/ai-summary?${new URLSearchParams({ left: a.id, right: b.id })}`} />}

      {results.some(Boolean) && !sameAnalysis && <div className={grid}>
        {indices.map((index) => {
          const item = results[index];
          return item
            ? <ResultCard key={labels[index]} item={item} label={labels[index]} />
            : <div key={labels[index]} className={`${card} border-dashed text-sm text-muted-foreground`}>{labels[index]} will appear here when its analysis is available.</div>;
        })}
      </div>}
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
  return <Suspense fallback={<p role="status" className="px-4 py-12 text-center">Opening product comparison…</p>}><CompareSelection /></Suspense>;
}
