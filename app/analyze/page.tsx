"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAnalysis } from "@/context/AnalysisContext";
import { ArchiveCatalog } from "@/components/ArchiveCatalog";
import demoReviewsData from "@/data/demoReviews.json";
import type { Review } from "@/types/review";
import { request, retrievalMessage, type AnalysisInput } from "@/lib/api";
import {
  FileText,
  UploadCloud,
  Link2,
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  Info,
  LoaderCircle,
} from "lucide-react";

interface UrlSources {
  historical: boolean;
  marketplaces: { site: string; label: string; shortHosts: string[]; live: boolean }[];
}

const REVIEW_CSV_TEMPLATE = "data:text/csv;charset=utf-8,review_text%2Crating%2Cproduct_id%0D%0A";

function reviewCsvError(file: File) {
  if (!file.name.toLowerCase().endsWith(".csv")) return "Choose a file with a .csv extension.";
  if (!file.size) return "This CSV is empty. Add at least one review and upload it again.";
  if (file.size > 2_000_000) return "This CSV is larger than 2 MB. Split it into smaller files.";
  return null;
}

function AnalyzeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { startAnalysis, status, error, retrievalProgress } = useAnalysis();
  const [activeTab, setActiveTab] = useState<"manual" | "csv" | "url">("url");
  const [manualReviews, setManualReviews] = useState<Review[]>([{ review_id: "manual-1", review_text: "", rating: 5 }]);
  const [isDemoLoadedInManual, setIsDemoLoadedInManual] = useState(false);
  const nextRow = useRef(2);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [isDemoCsv, setIsDemoCsv] = useState(false);
  const [productUrl, setProductUrl] = useState("");
  const productUrlInput = useRef<HTMLInputElement>(null);
  const [urlFile, setUrlFile] = useState<File>();
  const [urlFileError, setUrlFileError] = useState<string | null>(null);
  const [urlSourceChoice, setUrlSource] = useState<string>();
  const [archiveAvailable, setArchiveAvailable] = useState(false);
  const [urlSources, setUrlSources] = useState<UrlSources>();
  const [formError, setFormError] = useState<string | null>(null);
  const [externalAvailable, setExternalAvailable] = useState(false);
  const [allowExternalTranslation, setAllowExternalTranslation] = useState(false);
  const submitted = useRef(false);
  const working = status === "submitting";
  const [isLiveRequest, setIsLiveRequest] = useState(false);

  useEffect(() => {
    setArchiveAvailable(["127.0.0.1", "localhost", "[::1]"].includes(window.location.hostname));
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void request("analyze/url/sources", { signal: controller.signal }, false)
      .then((response) => response.json())
      .then((result) => { if (!controller.signal.aborted) setUrlSources(result); })
      .catch(() => { if (!controller.signal.aborted) setUrlSources({ historical: false, marketplaces: [] }); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    if (activeTab !== "url") {
      void request("translation/status", { signal: controller.signal })
        .then((response) => response.json())
        .then((result) => { if (!controller.signal.aborted) setExternalAvailable(result.externalTranslationAvailable === true); })
        .catch(() => { if (!controller.signal.aborted) setExternalAvailable(false); });
    }
    return () => controller.abort();
  }, [activeTab]);
  useEffect(() => setAllowExternalTranslation(false), [activeTab, csvFile, manualReviews]);

  const hostname = URL.canParse(productUrl.trim())
    ? new URL(productUrl.trim()).hostname.replace(/^www\./, "").replace(/^m\.aliexpress\.com$/, "aliexpress.com") : "";
  const marketplace = urlSources?.marketplaces.find((item) => item.site === hostname || item.shortHosts.includes(hostname));
  const marketplaceLabel = marketplace?.label ?? (hostname === "amazon.com" ? "Amazon.com" : undefined);
  const historicalAvailable = urlSources?.historical
    && (!hostname || marketplace?.site === "amazon.in" || marketplace?.site === "flipkart.com");
  const defaultSource = archiveAvailable && (!hostname || hostname === "amazon.com") ? "archive"
    : marketplace?.live ? "live" : historicalAvailable ? "historical" : "csv";
  const urlSource = urlSourceChoice ?? defaultSource;

  useEffect(() => {
    const url = searchParams.get("url");
    if (url && url.length <= 2048) {
      setProductUrl(url);
      setActiveTab("url");
    }
    if (searchParams.get("demo") === "1" || searchParams.get("loadDemo") === "true") {
      setManualReviews(demoReviewsData);
      setIsDemoLoadedInManual(true);
      setActiveTab("manual");
    }
  }, [searchParams]);

  useEffect(() => {
    if (!submitted.current) return;
    if (status === "ready") {
      submitted.current = false;
      router.push("/dashboard");
    }
    if (status === "error") {
      submitted.current = false;
      setFormError(error);
    }
  }, [error, router, status]);

  const handleAddManualRow = () => {
    setIsDemoLoadedInManual(false);
    const row = { review_id: `manual-${nextRow.current++}`, review_text: "", rating: 5 };
    setManualReviews((rows) => [...rows, row]);
  };

  const handleUpdateManualRow = <K extends keyof Review,>(index: number, field: K, value: Review[K]) => {
    setIsDemoLoadedInManual(false);
    setManualReviews((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, [field]: value } : row));
  };

  const handleRemoveManualRow = (index: number) => {
    if (manualReviews.length === 1) {
      setFormError("At least one review row must remain.");
      return;
    }
    setIsDemoLoadedInManual(false);
    setManualReviews((rows) => rows.filter((_, rowIndex) => rowIndex !== index));
    setFormError(null);
  };

  const handleLoadDemoIntoManual = () => {
    setManualReviews(demoReviewsData);
    setIsDemoLoadedInManual(true);
    setFormError(null);
  };

  const handleClearManual = () => {
    setIsDemoLoadedInManual(false);
    setManualReviews([{ review_id: "manual-1", review_text: "", rating: 5 }]);
    setFormError(null);
  };

  const chooseCsv = (file?: File) => {
    if (!file) return;
    setFormError(null);
    setIsDemoCsv(false);
    const validationError = reviewCsvError(file);
    setCsvError(validationError);
    setCsvFile(validationError ? null : file);
  };

  const handleUseDemoCsv = () => {
    setCsvFile(null);
    setIsDemoCsv(true);
    setCsvError(null);
    setFormError(null);
  };

  const launch = (input: AnalysisInput) => {
    if (working || submitted.current) return;
    setFormError(null);
    if (input.kind === "manual" && input.reviews.some((review) => !review.review_text.trim())) {
      setFormError("Fill in the text for each review or remove the empty rows.");
      return;
    }
    submitted.current = true;
    setIsLiveRequest(input.kind === "live-url");
    startAnalysis(input);
  };
  const translationConsent = externalAvailable && <label className="flex items-start gap-2 rounded-md border border-border p-3 text-sm">
    <input type="checkbox" disabled={working} className="mt-0.5" checked={allowExternalTranslation}
      onChange={(event) => setAllowExternalTranslation(event.target.checked)} />
    I authorize Gemini to translate these reviews if local translation is unavailable. The text contains no private or sensitive information and I have permission to share it.
  </label>;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Page Header */}
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          Analyze Product Reviews
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1.5">
          Select an input method below to screen review text and generate experimental batch indicators.
        </p>
      </div>

      {/* Segmented Tab Navigation */}
      <div className="flex flex-wrap border-b border-border mb-6">
        <button
          type="button" aria-pressed={activeTab === "url"}
          onClick={() => {
            setActiveTab("url");
            setFormError(null);
          }}
          className={`flex items-center gap-2 px-3 py-3 text-sm sm:px-5 font-medium border-b-2 transition-colors ${
            activeTab === "url"
              ? "border-primary text-primary font-semibold"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Link2 className="w-4 h-4" />
          Product URL

        </button>

        <button
          type="button" aria-pressed={activeTab === "manual"}
          onClick={() => {
            setActiveTab("manual");
            setFormError(null);
          }}
          className={`flex items-center gap-2 px-3 py-3 text-sm sm:px-5 font-medium border-b-2 transition-colors ${
            activeTab === "manual"
              ? "border-primary text-primary font-semibold"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <FileText className="w-4 h-4" />
          Manual Reviews
          <span className="ml-1 text-[11px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
            {manualReviews.length}
          </span>
        </button>

        <button
          type="button" aria-pressed={activeTab === "csv"}
          onClick={() => {
            setActiveTab("csv");
            setFormError(null);
          }}
          className={`flex items-center gap-2 px-3 py-3 text-sm sm:px-5 font-medium border-b-2 transition-colors ${
            activeTab === "csv"
              ? "border-primary text-primary font-semibold"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <UploadCloud className="w-4 h-4" />
          CSV Upload

        </button>

      </div>

      {/* Global Error Notice */}
      {working && <p role="status" className="mb-5 flex items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-foreground">
        <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
        {retrievalProgress ? retrievalMessage(retrievalProgress) : isLiveRequest ? "Checking the live provider configuration." : "Preparing the review input."}
      </p>}
      {formError && (
        <div role="alert" className="mb-6 p-4 rounded-md bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex flex-wrap items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{formError}</span>
          {activeTab === "url" && urlSource === "live" && !working && (
            <button type="button" className="shrink-0 font-medium underline"
              onClick={() => { setUrlSource("csv"); setFormError(null); }}>
              Use authorized CSV
            </button>
          )}
        </div>
      )}

      {/* TAB 1: MANUAL REVIEWS */}
      {activeTab === "manual" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-muted/40 border border-border rounded-lg">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-foreground">Manual Review Input</h3>
                {isDemoLoadedInManual && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    Bundled Demo Dataset Active (169 Reviews)
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {isDemoLoadedInManual ? "Clear the synthetic demo to enter your own reviews." : "Paste review text and add ratings and any available metadata."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLoadDemoIntoManual}
                className="px-3 py-1.5 rounded-md border border-border bg-card text-foreground hover:bg-muted text-xs font-medium flex items-center gap-1.5 transition-colors shadow-sm"
              >
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                Load Demo Reviews
              </button>
              <button
                type="button"
                onClick={handleClearManual}
                className="px-3 py-1.5 rounded-md border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted text-xs font-medium transition-colors"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="space-y-4 max-h-[620px] overflow-y-auto pr-1">
            {manualReviews.map((rev, idx) => (
              <div
                key={rev.review_id || idx}
                className="p-4 bg-card border border-border rounded-lg shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-2">
                    <span className="w-5 h-5 rounded bg-muted flex items-center justify-center text-[11px] font-mono">
                      {idx + 1}
                    </span>
                    Review Entry #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveManualRow(idx)}
                    disabled={isDemoLoadedInManual}
                    className="p-1 rounded text-muted-foreground hover:text-rose-500 transition-colors disabled:opacity-40"
                    title="Remove review"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div>
                  <label htmlFor={`text-${idx}`} className="block text-xs font-medium text-muted-foreground mb-1">
                    Review Text *
                  </label>
                  <textarea
                    id={`text-${idx}`}
                    rows={2}
                    maxLength={8000}
                    value={rev.review_text}
                    readOnly={isDemoLoadedInManual}
                    onChange={(e) => handleUpdateManualRow(idx, "review_text", e.target.value)}
                    placeholder="Enter customer feedback / review text..."
                    className="w-full px-3 py-2 text-xs rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label htmlFor={`rating-${idx}`} className="block text-[11px] font-medium text-muted-foreground mb-1">
                      Rating (1-5) *
                    </label>
                    <select
                      id={`rating-${idx}`}
                      value={rev.rating}
                      disabled={isDemoLoadedInManual}
                      onChange={(e) => handleUpdateManualRow(idx, "rating", Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      <option value={5}>⭐⭐⭐⭐⭐ (5)</option>
                      <option value={4}>⭐⭐⭐⭐ (4)</option>
                      <option value={3}>⭐⭐⭐ (3)</option>
                      <option value={2}>⭐⭐ (2)</option>
                      <option value={1}>⭐ (1)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor={`date-${idx}`} className="block text-[11px] font-medium text-muted-foreground mb-1">
                      Review Date
                    </label>
                    <input
                      id={`date-${idx}`}
                      type="date"
                      value={rev.review_date || ""}
                      disabled={isDemoLoadedInManual}
                      onChange={(e) => handleUpdateManualRow(idx, "review_date", e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label htmlFor={`reviewer-${idx}`} className="block text-[11px] font-medium text-muted-foreground mb-1">
                      Reviewer ID
                    </label>
                    <input
                      type="text"
                      id={`reviewer-${idx}`}
                      value={rev.reviewer_id || ""}
                      disabled={isDemoLoadedInManual}
                      onChange={(e) => handleUpdateManualRow(idx, "reviewer_id", e.target.value)}
                      placeholder="e.g. USR_101"
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label htmlFor={`purchase-${idx}`} className="block text-[11px] font-medium text-muted-foreground mb-1">
                      Verified Purchase
                    </label>
                    <select
                      id={`purchase-${idx}`}
                      value={rev.verified_purchase === undefined ? "" : String(rev.verified_purchase)}
                      disabled={isDemoLoadedInManual}
                      onChange={(e) =>
                        handleUpdateManualRow(idx, "verified_purchase", e.target.value ? e.target.value === "true" : undefined)
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      <option value="">Unknown</option>
                      <option value="true">Yes (Verified)</option>
                      <option value="false">No (Unverified)</option>
                    </select>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {!isDemoLoadedInManual && translationConsent}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-border">
            <button
              type="button"
              onClick={handleAddManualRow}
              disabled={manualReviews.length >= 300 || working || isDemoLoadedInManual}
              className="px-4 py-2 rounded-md border border-border bg-card hover:bg-muted text-foreground text-xs font-medium flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Another Review
            </button>

            <button
              type="button"
              disabled={working}
              onClick={() => launch(isDemoLoadedInManual ? { kind: "demo" } : { kind: "manual", reviews: manualReviews, allowExternalTranslation })}
              className="px-6 py-2.5 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover shadow-sm flex items-center gap-2 transition-all focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              Analyze {manualReviews.length} Reviews
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: CSV UPLOAD */}
      {activeTab === "csv" && (
        <div className="space-y-6">
          <div className="p-4 bg-muted/40 border border-border rounded-lg flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">CSV Dataset Upload</h3>
              <p className="text-xs text-muted-foreground">
                Upload a structured comma-separated values file containing e-commerce reviews.
              </p>
            </div>
            <button
              type="button"
              onClick={handleUseDemoCsv}
              className="px-3 py-1.5 rounded-md border border-border bg-card text-foreground hover:bg-muted text-xs font-medium flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <Sparkles className="w-3.5 h-3.5 text-primary" />
              Use Demo CSV (169 Reviews)
            </button>
          </div>

          {/* Drag & Drop Area */}
          <label onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
            event.preventDefault();
            chooseCsv(event.dataTransfer.files[0]);
          }} className="focus-within:ring-2 focus-within:ring-primary border-2 border-dashed border-border hover:border-primary/60 bg-card rounded-lg p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-colors block">
            <input
              type="file"
              accept=".csv"
              onChange={(event) => {
                chooseCsv(event.target.files?.[0]);
                event.target.value = "";
              }}
              className="sr-only"
            />
            <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-3">
              <UploadCloud className="w-6 h-6" />
            </div>
            <span className="text-sm font-semibold text-foreground">
              {csvFile ? csvFile.name : "Click or drag & drop CSV file here"}
            </span>
            <span className="text-xs text-muted-foreground mt-1">
              Supports standard UTF-8 .csv files with header row
            </span>
          </label>

          {/* File Status & Validation Preview */}
          {csvError && (
            <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{csvError}</span>
            </div>
          )}

          {(csvFile || isDemoCsv) && !csvError && (
            <div className="p-4 rounded-md bg-card border border-border flex items-center justify-between text-xs">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                <div>
                  <div className="font-semibold text-foreground">{csvFile?.name || "Bundled synthetic demo"}</div>
                  <div className="text-muted-foreground">
                    {isDemoCsv ? "169 synthetic reviews" : "The server validates the file on submission."}
                  </div>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold">
                Selected
              </span>
            </div>
          )}

          {/* Column Format Reference Card */}
          <div className="p-4 rounded-md bg-muted/50 border border-border space-y-2">
            <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-primary" />
              Expected CSV Column Schema:
            </div>
            <div className="text-xs font-mono text-muted-foreground bg-background p-2.5 rounded border border-border overflow-x-auto">
              review_id, review_text, rating, review_date, reviewer_id, product_id, helpful_votes, verified_purchase
            </div>
            <div className="text-[11px] text-muted-foreground">
              * Note: <code className="text-foreground">review_text</code> and <code className="text-foreground">rating</code> (1-5) are required. All other metadata fields are optional.
            </div>
          </div>

          {!!csvFile && translationConsent}
          <div className="flex justify-end pt-4 border-t border-border">
            <button
              type="button"
              disabled={working || (!csvFile && !isDemoCsv)}
              onClick={() => {
                if (isDemoCsv) launch({ kind: "demo" });
                else if (csvFile) launch({ kind: "csv", file: csvFile, allowExternalTranslation });
              }}
              className="px-6 py-2.5 rounded-md bg-primary text-primary-foreground text-xs font-semibold flex items-center gap-2 hover:bg-primary-hover disabled:opacity-50"
            >
              Analyze CSV Dataset
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {activeTab === "url" && (
        <form className="p-6 bg-card border border-border rounded-lg space-y-4 shadow-sm" onSubmit={(event) => {
          event.preventDefault();
          if (urlSource === "live") launch({ kind: "live-url", url: productUrl });
          else if (urlSource === "archive") launch({ kind: "archive-url", url: productUrl });
          else if (urlSource === "historical") launch({ kind: "historical-url", url: productUrl });
          else if (urlSource === "csv" && !urlFile) setFormError("Choose an authorized CSV to submit.");
          else launch({ kind: "url", url: productUrl, file: urlSource === "csv" ? urlFile : undefined });
        }}>
          <div>
            <h2 className="text-base font-semibold">Analyze a product URL</h2>
            <p className="text-sm text-muted-foreground mt-1" id="product-source-description">
              {urlSource === "archive"
                ? "Match an Amazon.com product to dated reviews in the historical research archive."
                : urlSource === "historical"
                ? "Find dated reviews from the installed licensed dataset for this exact product or variant."
                : urlSource === "live"
                ? "Retrieve a current sample from the configured review provider."
                : urlSource === "csv" ? "Attach a permitted review export for this product."
                : "Look up a permitted snapshot installed by the operator."}
            </p>
          </div>
          <label className="block text-xs font-medium text-muted-foreground">
            Product URL
            <input ref={productUrlInput} required type="url" value={productUrl} aria-describedby="product-source-description"
              onChange={(event) => setProductUrl(event.target.value)}
              placeholder={urlSource === "archive" ? "https://www.amazon.com/dp/B01LSUQSB0" : "https://www.amazon.in/dp/B08N5WRWNW"} maxLength={2048}
              className="mt-1 w-full px-3 py-2 rounded-md border border-border bg-background text-foreground" />
          </label>
          {marketplaceLabel && <p role="status" className="text-sm text-muted-foreground">Detected marketplace · {marketplaceLabel}</p>}
          <div>
            <label htmlFor="product-review-source" className="block text-xs font-medium text-muted-foreground">Review source</label>
            <select id="product-review-source" value={urlSource} disabled={working}
              onChange={(event) => { setUrlSource(event.target.value); setFormError(null); }}
              className="mt-1 block min-h-11 max-w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground">
              {archiveAvailable && <option value="archive">Historical Amazon.com research archive</option>}
              {(historicalAvailable || urlSource === "historical") && <option value="historical">Automatic historical lookup</option>}
              <option value="live">Automatic live retrieval</option>
              <option value="csv">Authorized CSV</option>
              <option value="snapshot">Configured snapshot</option>
            </select>
          </div>
          {urlSource === "csv" && (
            <div className="space-y-2">
              <label htmlFor="product-review-csv" className="block text-xs font-medium text-muted-foreground">
                Authorized review CSV
              </label>
              <p id="product-csv-guidance" className="text-sm text-muted-foreground">
                Include <code>review_text</code> and a whole-number <code>rating</code> from 1 to 5.
                If supplied, <code>product_id</code> must match the URL. Limit 300 reviews and 2 MB.
              </p>
              <a className="inline-block text-sm font-medium text-primary underline"
                href={REVIEW_CSV_TEMPLATE} download="reviewtrust-authorized-reviews.csv">
                Download blank CSV template
              </a>
              <input id="product-review-csv" required={!urlFile} type="file" accept=".csv,text/csv" className="block max-w-full"
                aria-invalid={!!urlFileError}
                aria-describedby={urlFileError ? "product-csv-guidance product-csv-error" : "product-csv-guidance"}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  const validationError = file ? reviewCsvError(file) : null;
                  setFormError(null);
                  setUrlFileError(validationError);
                  setUrlFile(validationError ? undefined : file);
                  if (validationError) event.target.value = "";
                }} />
              {urlFile && <p className="break-all text-sm text-muted-foreground">Selected: {urlFile.name}</p>}
              {urlFileError && <p id="product-csv-error" role="alert" className="text-sm text-rose-700 dark:text-rose-400">
                {urlFileError}
              </p>}
            </div>
          )}
          <div className="flex justify-end">
            <button type="submit" disabled={working} className="min-h-11 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50">
              Analyze Product
            </button>
          </div>
        </form>
      )}
      {activeTab === "url" && archiveAvailable && <ArchiveCatalog disabled={working} onSelect={(url) => {
        setProductUrl(url);
        setUrlSource(undefined);
        setFormError(null);
        productUrlInput.current?.focus();
      }} />}
    </div>
  );
}

export default function AnalyzePage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center text-xs text-muted-foreground">
          Loading review analysis workspace...
        </div>
      }
    >
      <AnalyzeContent />
    </Suspense>
  );
}
