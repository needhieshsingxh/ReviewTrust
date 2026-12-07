"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAnalysis } from "@/context/AnalysisContext";
import demoReviewsData from "@/data/demoReviews.json";
import type { Review } from "@/types/review";
import { request, retrievalMessage, type AnalysisInput } from "@/lib/api";
import {
  FileText,
  UploadCloud,
  Link2,
  Plus,
  Trash2,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  Info,
  LoaderCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { FieldLabel, Input, Select, Textarea } from "@/components/ui/Input";
import { buttonStyles } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

interface Marketplace {
  site: string;
  label: string;
  shortHosts: string[];
  live: boolean;
}

const marketplaceLabels = [
  { site: "amazon.in", label: "Amazon India" },
  { site: "flipkart.com", label: "Flipkart" },
  { site: "aliexpress.com", label: "AliExpress" },
  { site: "walmart.com", label: "Walmart" },
  { site: "target.com", label: "Target" },
  { site: "wayfair.com", label: "Wayfair" },
  { site: "meesho.com", label: "Meesho" },
  { site: "nykaa.com", label: "Nykaa" },
];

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
  const [dragActive, setDragActive] = useState(false);
  const [productUrl, setProductUrl] = useState("");
  const [marketplaces, setMarketplaces] = useState<Marketplace[] | null>();
  const [formError, setFormError] = useState<string | null>(null);
  const [externalAvailable, setExternalAvailable] = useState(false);
  const [allowExternalTranslation, setAllowExternalTranslation] = useState(false);
  const submitted = useRef(false);
  const working = status === "submitting";
  const [isLiveRequest, setIsLiveRequest] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void request("analyze/url/sources", { signal: controller.signal }, false)
      .then((response) => response.json())
      .then((result) => {
        if (!controller.signal.aborted) setMarketplaces(result.marketplaces);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMarketplaces(null);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    if (activeTab !== "url") {
      void request("translation/status", { signal: controller.signal })
        .then((response) => response.json())
        .then((result) => {
          if (!controller.signal.aborted) setExternalAvailable(result.externalTranslationAvailable === true);
        })
        .catch(() => {
          if (!controller.signal.aborted) setExternalAvailable(false);
        });
    }
    return () => controller.abort();
  }, [activeTab]);

  useEffect(() => setAllowExternalTranslation(false), [activeTab, csvFile, manualReviews]);

  const hostname = URL.canParse(productUrl.trim())
    ? new URL(productUrl.trim()).hostname.replace(/^www\./, "").replace(/^m\.aliexpress\.com$/, "aliexpress.com")
    : "";
  const detectedMarketplace = marketplaces?.find((item) => item.site === hostname || item.shortHosts.includes(hostname));
  const marketplace = detectedMarketplace ?? marketplaceLabels.find((item) => item.site === hostname);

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

  const handleUpdateManualRow = <K extends keyof Review>(index: number, field: K, value: Review[K]) => {
    setIsDemoLoadedInManual(false);
    setManualReviews((rows) => rows.map((row, rowIndex) => (rowIndex === index ? { ...row, [field]: value } : row)));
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

  const translationConsent = externalAvailable && (
    <label className="flex items-start gap-2.5 rounded-lg border border-border bg-elevated/40 p-3.5 text-xs leading-relaxed text-foreground">
      <input
        type="checkbox"
        disabled={working}
        className="mt-0.5 h-4 w-4 rounded border-border accent-accent"
        checked={allowExternalTranslation}
        onChange={(event) => setAllowExternalTranslation(event.target.checked)}
      />
      <span>
        I authorize Gemini to translate these reviews if local translation is unavailable. The text contains no private or sensitive information and I have permission to share it.
      </span>
    </label>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Analyze Product Reviews
        </h1>
        <p className="text-sm text-muted-foreground">
          Paste a product link, enter reviews directly, or upload a CSV to run screening analysis.
        </p>
      </header>

      {/* Segmented input selector */}
      <div
        role="group"
        aria-label="Analysis input method"
        className="inline-flex w-full flex-wrap gap-1 rounded-xl border border-border bg-surface p-1 sm:w-auto"
      >
        <button
          type="button"
          aria-pressed={activeTab === "url"}
          onClick={() => {
            setActiveTab("url");
            setFormError(null);
          }}
          className={cn(
            "inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-ui sm:flex-initial sm:text-sm",
            activeTab === "url"
              ? "bg-elevated text-foreground font-semibold"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Product URL</span>
        </button>

        <button
          type="button"
          aria-pressed={activeTab === "manual"}
          onClick={() => {
            setActiveTab("manual");
            setFormError(null);
          }}
          className={cn(
            "inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-ui sm:flex-initial sm:text-sm",
            activeTab === "manual"
              ? "bg-elevated text-foreground font-semibold"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Manual Reviews</span>
          <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground border border-border">
            {manualReviews.length}
          </span>
        </button>

        <button
          type="button"
          aria-pressed={activeTab === "csv"}
          onClick={() => {
            setActiveTab("csv");
            setFormError(null);
          }}
          className={cn(
            "inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-ui sm:flex-initial sm:text-sm",
            activeTab === "csv"
              ? "bg-elevated text-foreground font-semibold"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <UploadCloud className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>CSV Upload</span>
        </button>
      </div>

      {/* Live submission progress and errors */}
      {working && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-lg border border-accent/30 bg-primary-soft px-4 py-3 text-sm text-foreground"
        >
          <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-accent motion-reduce:animate-none" aria-hidden="true" />
          <span>
            {retrievalProgress
              ? retrievalMessage(retrievalProgress)
              : isLiveRequest
                ? "Looking up the product link."
                : "Preparing the review input."}
          </span>
        </div>
      )}

      {formError && <Alert tone="negative">{formError}</Alert>}

      {/* URL INPUT TAB */}
      {activeTab === "url" && (
        <Card>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              launch({ kind: "live-url", url: productUrl.trim() });
            }}
          >
            <CardHeader>
              <div className="space-y-0.5">
                <CardTitle>Analyze a product URL</CardTitle>
                <p id="product-source-description" className="text-xs text-muted-foreground">
                  Paste a product link to retrieve and analyze a sample of its reviews.
                </p>
              </div>
              {marketplace && <Badge tone="accent">{marketplace.label}</Badge>}
            </CardHeader>

            <CardContent className="space-y-5">
              <label className="block space-y-1.5 text-xs font-medium text-foreground">
                <span>Product URL</span>
                <Input
                  required
                  type="url"
                  value={productUrl}
                  aria-describedby="product-source-description"
                  onChange={(event) => {
                    setProductUrl(event.target.value);
                    setFormError(null);
                  }}
                  placeholder="https://www.amazon.in/dp/B08N5WRWNW…"
                  maxLength={2048}
                  className="min-h-10 font-mono text-xs sm:text-sm"
                />
              </label>

              {marketplace && (
                <p role="status" className="text-xs text-muted-foreground">
                  Detected marketplace · <strong className="text-foreground">{marketplace.label}</strong>
                </p>
              )}

              {detectedMarketplace?.live === false && !formError && !working && (
                <Alert tone="warning" role="status">
                  Review retrieval is currently unavailable for this product link. You can use Manual Reviews or CSV Upload.
                </Alert>
              )}

              <div className="rounded-lg border border-border bg-background/60 p-4">
                <p className="mb-2.5 text-xs font-medium text-muted-foreground">
                  Supported marketplaces
                </p>
                <ul
                  aria-label="Marketplace names"
                  className="grid max-w-md grid-cols-2 gap-x-6 gap-y-1.5 text-xs font-medium text-foreground sm:grid-cols-4 sm:max-w-none"
                >
                  {marketplaceLabels.map(({ site, label }) => {
                    const statusEntry = marketplaces?.find((item) => item.site === site);
                    return (
                      <li key={site} className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full shrink-0",
                            statusEntry?.live === false ? "bg-muted-foreground" : "bg-accent",
                          )}
                          aria-hidden="true"
                        />
                        <span>{label}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="flex justify-end border-t border-border pt-4">
                <button
                  type="submit"
                  disabled={working}
                  className={buttonStyles({ variant: "primary", size: "lg" })}
                >
                  <span>Analyze Product</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </CardContent>
          </form>
        </Card>
      )}

      {/* MANUAL INPUT TAB */}
      {activeTab === "manual" && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-foreground">Manual Review Input</h3>
                  {isDemoLoadedInManual && (
                    <Badge tone="positive">Bundled Demo Dataset Active (169 Reviews)</Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {isDemoLoadedInManual
                    ? "Clear the synthetic demo to enter your own reviews."
                    : "Paste review text and add ratings and any available metadata."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleLoadDemoIntoManual}
                  className={buttonStyles({ variant: "secondary", size: "sm" })}
                >
                  <Sparkles className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
                  <span>Load Demo Reviews</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearManual}
                  className={buttonStyles({ variant: "ghost", size: "sm" })}
                >
                  Clear
                </button>
              </div>
            </CardContent>
          </Card>

          <div className="max-h-[600px] space-y-3 overflow-y-auto pr-1">
            {manualReviews.map((rev, idx) => (
              <Card key={rev.review_id || idx} className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <span className="flex h-5 w-5 items-center justify-center rounded border border-border bg-elevated font-mono text-[11px] tabular-nums">
                      {idx + 1}
                    </span>
                    <span>Review Entry #{idx + 1}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveManualRow(idx)}
                    disabled={isDemoLoadedInManual}
                    aria-label={`Remove review ${idx + 1}`}
                    title="Remove review"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-ui hover:bg-negative-bg hover:text-negative-text disabled:pointer-events-none disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <FieldLabel htmlFor={`text-${idx}`} label="Review Text *">
                  <Textarea
                    id={`text-${idx}`}
                    rows={2}
                    maxLength={8000}
                    value={rev.review_text}
                    readOnly={isDemoLoadedInManual}
                    onChange={(e) => handleUpdateManualRow(idx, "review_text", e.target.value)}
                    placeholder="Enter customer feedback or review text…"
                    className="text-xs"
                  />
                </FieldLabel>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
                  <FieldLabel htmlFor={`rating-${idx}`} label="Rating (1-5) *">
                    <Select
                      id={`rating-${idx}`}
                      value={rev.rating}
                      disabled={isDemoLoadedInManual}
                      onChange={(e) => handleUpdateManualRow(idx, "rating", Number(e.target.value))}
                      className="text-xs"
                    >
                      <option value={5}>5 stars (5)</option>
                      <option value={4}>4 stars (4)</option>
                      <option value={3}>3 stars (3)</option>
                      <option value={2}>2 stars (2)</option>
                      <option value={1}>1 star (1)</option>
                    </Select>
                  </FieldLabel>

                  <FieldLabel htmlFor={`date-${idx}`} label="Review Date">
                    <Input
                      id={`date-${idx}`}
                      type="date"
                      value={rev.review_date || ""}
                      disabled={isDemoLoadedInManual}
                      onChange={(e) => handleUpdateManualRow(idx, "review_date", e.target.value)}
                      className="text-xs"
                    />
                  </FieldLabel>

                  <FieldLabel htmlFor={`reviewer-${idx}`} label="Reviewer ID">
                    <Input
                      type="text"
                      id={`reviewer-${idx}`}
                      value={rev.reviewer_id || ""}
                      disabled={isDemoLoadedInManual}
                      onChange={(e) => handleUpdateManualRow(idx, "reviewer_id", e.target.value)}
                      placeholder="USR_101…"
                      className="font-mono text-xs"
                    />
                  </FieldLabel>

                  <FieldLabel htmlFor={`purchase-${idx}`} label="Verified Purchase">
                    <Select
                      id={`purchase-${idx}`}
                      value={rev.verified_purchase === undefined ? "" : String(rev.verified_purchase)}
                      disabled={isDemoLoadedInManual}
                      onChange={(e) =>
                        handleUpdateManualRow(
                          idx,
                          "verified_purchase",
                          e.target.value ? e.target.value === "true" : undefined,
                        )
                      }
                      className="text-xs"
                    >
                      <option value="">Unknown</option>
                      <option value="true">Yes (Verified)</option>
                      <option value="false">No (Unverified)</option>
                    </Select>
                  </FieldLabel>
                </div>
              </Card>
            ))}
          </div>

          {!isDemoLoadedInManual && translationConsent}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={handleAddManualRow}
              disabled={manualReviews.length >= 300 || working || isDemoLoadedInManual}
              className={buttonStyles({ variant: "secondary", size: "md" })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Another Review</span>
            </button>

            <button
              type="button"
              disabled={working}
              onClick={() =>
                launch(
                  isDemoLoadedInManual
                    ? { kind: "demo" }
                    : { kind: "manual", reviews: manualReviews, allowExternalTranslation },
                )
              }
              className={buttonStyles({ variant: "primary", size: "lg" })}
            >
              <span>Analyze {manualReviews.length} Reviews</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* CSV UPLOAD TAB */}
      {activeTab === "csv" && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div>
                <h3 className="text-sm font-semibold text-foreground">CSV Dataset Upload</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Upload a structured UTF-8 comma-separated file containing product reviews (max 2 MB, 300 rows).
                </p>
              </div>
              <button
                type="button"
                onClick={handleUseDemoCsv}
                className={buttonStyles({ variant: "secondary", size: "sm" })}
              >
                <Sparkles className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
                <span>Use Demo CSV (169 Reviews)</span>
              </button>
            </CardContent>
          </Card>

          <label
            onDragEnter={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={(event) => {
              event.preventDefault();
              setDragActive(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setDragActive(false);
              chooseCsv(event.dataTransfer.files[0]);
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed bg-surface px-6 py-10 text-center transition-ui focus-within:ring-2 focus-within:ring-accent",
              dragActive ? "border-accent bg-primary-soft" : "border-border hover:border-accent/60",
            )}
          >
            <input
              type="file"
              accept=".csv"
              onChange={(event) => {
                chooseCsv(event.target.files?.[0]);
                event.target.value = "";
              }}
              className="sr-only"
            />
            <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-elevated text-primary-text">
              <UploadCloud className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-sm font-semibold text-foreground">
              {csvFile ? csvFile.name : "Click or drag & drop CSV file here"}
            </span>
            <span className="mt-1 text-xs text-muted-foreground">
              Supports standard UTF-8 .csv files with header row
            </span>
          </label>

          {csvError && <Alert tone="negative">{csvError}</Alert>}

          {(csvFile || isDemoCsv) && !csvError && (
            <Card className="px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-positive-text" aria-hidden="true" />
                  <div className="text-xs">
                    <p className="font-semibold text-foreground">{csvFile?.name || "Bundled synthetic demo"}</p>
                    <p className="text-muted-foreground">
                      {isDemoCsv ? "169 synthetic reviews" : "Server validates schema and limits on submission."}
                    </p>
                  </div>
                </div>
                <Badge tone="positive">Selected</Badge>
              </div>
            </Card>
          )}

          <Card elevated className="p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Info className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
              <span>Expected CSV Column Schema</span>
            </div>
            <div className="overflow-x-auto rounded-md border border-border bg-surface px-3 py-2 font-mono text-xs text-muted-foreground">
              review_id, review_text, rating, review_date, reviewer_id, product_id, helpful_votes, verified_purchase
            </div>
            <p className="text-[11px] text-muted-foreground">
              <code className="text-foreground">review_text</code> and <code className="text-foreground">rating</code> (1–5) are required. Optional metadata supports heuristic checks.
            </p>
          </Card>

          {!!csvFile && translationConsent}

          <div className="flex justify-end border-t border-border pt-4">
            <button
              type="button"
              disabled={working || (!csvFile && !isDemoCsv)}
              onClick={() => {
                if (isDemoCsv) launch({ kind: "demo" });
                else if (csvFile) launch({ kind: "csv", file: csvFile, allowExternalTranslation });
              }}
              className={buttonStyles({ variant: "primary", size: "lg" })}
            >
              <span>Analyze CSV Dataset</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AnalyzePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-16 text-center text-xs text-muted-foreground sm:px-6 lg:px-8">
          Loading review analysis workspace…
        </div>
      }
    >
      <AnalyzeContent />
    </Suspense>
  );
}
