"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAnalysis } from "@/context/AnalysisContext";
import demoReviewsData from "@/data/demoReviews.json";
import { Review } from "@/types/review";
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
  ExternalLink,
} from "lucide-react";

function AnalyzeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { startAnalysis } = useAnalysis();

  const [activeTab, setActiveTab] = useState<"manual" | "csv" | "url">("manual");

  // --- Manual State ---
  const [manualReviews, setManualReviews] = useState<Review[]>([
    {
      review_id: "REV_MANUAL_1",
      review_text: "Great noise cancellation and battery life, easily lasts over 25 hours. Very happy with this purchase.",
      rating: 5,
      review_date: new Date().toISOString().split("T")[0],
      reviewer_id: "USR_101",
      product_id: "PROD_DEMO",
      helpful_votes: 2,
      verified_purchase: true,
    },
    {
      review_id: "REV_MANUAL_2",
      review_text: "Must buy product! Best quality in the market, 100% recommended to everyone! Outstanding performance!",
      rating: 5,
      review_date: new Date().toISOString().split("T")[0],
      reviewer_id: "USR_102",
      product_id: "PROD_DEMO",
      helpful_votes: 0,
      verified_purchase: false,
    },
    {
      review_id: "REV_MANUAL_3",
      review_text: "Horrible build quality, sound stopped working after two days. Total waste of money.",
      rating: 5, // Rating mismatch example
      review_date: new Date().toISOString().split("T")[0],
      reviewer_id: "USR_103",
      product_id: "PROD_DEMO",
      helpful_votes: 1,
      verified_purchase: true,
    },
  ]);
  const [isDemoLoadedInManual, setIsDemoLoadedInManual] = useState<boolean>(false);

  // --- CSV State ---
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvRowCount, setCsvRowCount] = useState<number | null>(null);
  const [csvParsedReviews, setCsvParsedReviews] = useState<Review[] | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [isDemoCsv, setIsDemoCsv] = useState<boolean>(false);

  // --- URL State ---
  const [selectedMarketplace, setSelectedMarketplace] = useState<string>("Amazon");
  const [productUrl, setProductUrl] = useState<string>("");
  const [urlSubmitted, setUrlSubmitted] = useState<boolean>(false);

  // --- Error State ---
  const [formError, setFormError] = useState<string | null>(null);

  // Auto-load demo data if demo query param is set
  useEffect(() => {
    if (searchParams?.get("demo") === "1" || searchParams?.get("loadDemo") === "true") {
      const allDemo = demoReviewsData as Review[];
      setManualReviews(allDemo);
      setIsDemoLoadedInManual(true);
      setActiveTab("manual");
      setFormError(null);
    }
  }, [searchParams]);

  // Handlers for Manual Reviews
  const handleAddManualRow = () => {
    setIsDemoLoadedInManual(false);
    setManualReviews([
      ...manualReviews,
      {
        review_id: `REV_MANUAL_${manualReviews.length + 1}`,
        review_text: "",
        rating: 5,
        review_date: new Date().toISOString().split("T")[0],
        reviewer_id: `USR_${100 + manualReviews.length + 1}`,
        product_id: "PROD_DEMO",
        helpful_votes: 0,
        verified_purchase: true,
      },
    ]);
  };

  const handleUpdateManualRow = (index: number, field: keyof Review, value: any) => {
    setIsDemoLoadedInManual(false);
    const updated = [...manualReviews];
    updated[index] = {
      ...updated[index],
      [field]: field === "rating" || field === "helpful_votes" ? Number(value) : value,
    };
    setManualReviews(updated);
  };

  const handleRemoveManualRow = (index: number) => {
    if (manualReviews.length === 1) {
      setFormError("At least one review row must remain.");
      return;
    }
    setIsDemoLoadedInManual(false);
    setManualReviews(manualReviews.filter((_, i) => i !== index));
    setFormError(null);
  };

  const handleLoadDemoIntoManual = () => {
    const allDemo = demoReviewsData as Review[];
    setManualReviews(allDemo);
    setIsDemoLoadedInManual(true);
    setFormError(null);
  };

  const handleClearManual = () => {
    setIsDemoLoadedInManual(false);
    setManualReviews([
      {
        review_id: "REV_MANUAL_1",
        review_text: "",
        rating: 5,
        review_date: new Date().toISOString().split("T")[0],
        reviewer_id: "USR_101",
        product_id: "PROD_DEMO",
        helpful_votes: 0,
        verified_purchase: true,
      },
    ]);
    setFormError(null);
  };

  // CSV Parsing Handler
  const parseCsvLine = (line: string): string[] => {
    const result: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        result.push(current.trim().replace(/^"|"$/g, ""));
        current = "";
      } else {
        current += char;
      }
    }
    result.push(current.trim().replace(/^"|"$/g, ""));
    return result;
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.endsWith(".csv")) {
      setCsvError("Invalid file type. Please upload a valid .csv file.");
      setCsvFile(null);
      setCsvParsedReviews(null);
      return;
    }

    setCsvFile(file);
    setCsvError(null);
    setIsDemoCsv(false);

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length <= 1) {
          setCsvError("CSV file is empty or missing data rows.");
          setCsvParsedReviews(null);
          setCsvRowCount(null);
          return;
        }

        const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[\s_-]/g, ""));
        
        // Find indices of columns
        const textIdx = headers.findIndex((h) => h.includes("reviewtext") || h === "text" || h === "review");
        const ratingIdx = headers.findIndex((h) => h === "rating" || h === "score" || h === "stars");
        const idIdx = headers.findIndex((h) => h.includes("reviewid") || h === "id");
        const dateIdx = headers.findIndex((h) => h.includes("reviewdate") || h === "date");
        const reviewerIdx = headers.findIndex((h) => h.includes("reviewerid") || h.includes("user") || h.includes("author"));
        const productIdx = headers.findIndex((h) => h.includes("productid") || h === "asin");
        const helpfulIdx = headers.findIndex((h) => h.includes("helpful"));
        const verifiedIdx = headers.findIndex((h) => h.includes("verified"));

        if (textIdx === -1) {
          setCsvError("Missing required header: 'review_text' column is mandatory.");
          setCsvParsedReviews(null);
          setCsvRowCount(null);
          return;
        }

        if (ratingIdx === -1) {
          setCsvError("Missing required header: 'rating' column is mandatory.");
          setCsvParsedReviews(null);
          setCsvRowCount(null);
          return;
        }

        const parsed: Review[] = [];
        for (let i = 1; i < lines.length; i++) {
          const cols = parseCsvLine(lines[i]);
          if (cols.length >= 2) {
            const rawText = cols[textIdx] || "";
            const rawRatingStr = cols[ratingIdx] || "";
            
            if (rawText.trim().length === 0) {
              continue;
            }

            const rawRating = parseFloat(rawRatingStr);
            if (isNaN(rawRating) || rawRating < 1 || rawRating > 5) {
              setCsvError(`CSV row ${i} has an invalid rating "${rawRatingStr}". Ratings must be numbers between 1 and 5.`);
              setCsvParsedReviews(null);
              setCsvRowCount(null);
              return;
            }

            const rating = Math.max(1, Math.min(5, Math.round(rawRating)));
            const review_id = idIdx !== -1 && cols[idIdx] ? cols[idIdx] : `CSV_REV_${i}`;
            const review_date = dateIdx !== -1 && cols[dateIdx] ? cols[dateIdx] : new Date().toISOString().split("T")[0];
            const reviewer_id = reviewerIdx !== -1 && cols[reviewerIdx] ? cols[reviewerIdx] : undefined;
            const product_id = productIdx !== -1 && cols[productIdx] ? cols[productIdx] : "PROD_CSV";
            const helpful_votes = helpfulIdx !== -1 ? parseInt(cols[helpfulIdx] || "0", 10) : 0;
            const rawVerified = verifiedIdx !== -1 ? cols[verifiedIdx]?.toLowerCase() : "true";
            const verified_purchase = rawVerified === "true" || rawVerified === "1" || rawVerified === "yes";

            parsed.push({
              review_id,
              review_text: rawText,
              rating,
              review_date,
              reviewer_id,
              product_id,
              helpful_votes: isNaN(helpful_votes) ? 0 : helpful_votes,
              verified_purchase,
            });
          }
        }

        if (parsed.length === 0) {
          setCsvError("No valid review rows found in the uploaded CSV. Ensure records contain non-empty review text.");
          setCsvParsedReviews(null);
          setCsvRowCount(null);
          return;
        }

        setCsvRowCount(parsed.length);
        setCsvParsedReviews(parsed);
      } catch (err) {
        setCsvError("Error parsing CSV structure. Please verify formatting.");
        setCsvParsedReviews(null);
        setCsvRowCount(null);
      }
    };
    reader.readAsText(file);
  };

  const handleUseDemoCsv = () => {
    const demo = demoReviewsData as Review[];
    setCsvFile(new File(["demo"], "synthetic_ecommerce_reviews_169.csv", { type: "text/csv" }));
    setCsvRowCount(demo.length);
    setCsvParsedReviews(demo);
    setIsDemoCsv(true);
    setCsvError(null);
  };

  // Launch Analysis Handler
  const handleLaunchAnalysis = (dataset: Review[], sourceName: string) => {
    setFormError(null);
    if (!dataset || dataset.length === 0) {
      setFormError("No review records found to analyze. Please provide at least one review.");
      return;
    }

    // Validate manual reviews have non-empty text
    const emptyCount = dataset.filter((r) => !r.review_text || r.review_text.trim().length === 0).length;
    if (emptyCount > 0) {
      setFormError(`${emptyCount} review(s) have empty text. Please enter valid feedback text or remove the row(s).`);
      return;
    }

    // Validate ratings are in valid range
    const invalidRatings = dataset.filter((r) => isNaN(r.rating) || r.rating < 1 || r.rating > 5);
    if (invalidRatings.length > 0) {
      setFormError("Invalid rating detected. All ratings must be between 1 and 5 stars.");
      return;
    }

    // Pass dataset to central analysis state & navigate to /processing
    startAnalysis(dataset, sourceName);
    router.push("/processing");
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Page Header */}
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          Analyze Product Reviews
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1.5">
          Select an input method below to inspect review veracity and generate a Product Trust Score.
        </p>
      </div>

      {/* Segmented Tab Navigation */}
      <div className="flex border-b border-border mb-6">
        <button
          onClick={() => {
            setActiveTab("manual");
            setFormError(null);
          }}
          className={`flex items-center gap-2 px-5 py-3 text-sm font-medium border-b-2 transition-colors ${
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
          onClick={() => {
            setActiveTab("csv");
            setFormError(null);
          }}
          className={`flex items-center gap-2 px-5 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "csv"
              ? "border-primary text-primary font-semibold"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <UploadCloud className="w-4 h-4" />
          CSV Upload
          {csvRowCount && (
            <span className="ml-1 text-[11px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              {csvRowCount} rows
            </span>
          )}
        </button>

        <button
          onClick={() => {
            setActiveTab("url");
            setFormError(null);
          }}
          className={`flex items-center gap-2 px-5 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "url"
              ? "border-primary text-primary font-semibold"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Link2 className="w-4 h-4" />
          Product URL
          <span className="ml-1 text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400">
            Roadmap
          </span>
        </button>
      </div>

      {/* Global Error Notice */}
      {formError && (
        <div className="mb-6 p-4 rounded-md bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{formError}</span>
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
                Paste or configure individual review entries with ratings and metadata.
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
                    className="p-1 rounded text-muted-foreground hover:text-rose-500 transition-colors"
                    title="Remove review"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Review Text *
                  </label>
                  <textarea
                    rows={2}
                    value={rev.review_text}
                    onChange={(e) => handleUpdateManualRow(idx, "review_text", e.target.value)}
                    placeholder="Enter customer feedback / review text..."
                    className="w-full px-3 py-2 text-xs rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                      Rating (1-5) *
                    </label>
                    <select
                      value={rev.rating}
                      onChange={(e) => handleUpdateManualRow(idx, "rating", e.target.value)}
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
                    <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                      Review Date
                    </label>
                    <input
                      type="date"
                      value={rev.review_date}
                      onChange={(e) => handleUpdateManualRow(idx, "review_date", e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                      Reviewer ID
                    </label>
                    <input
                      type="text"
                      value={rev.reviewer_id || ""}
                      onChange={(e) => handleUpdateManualRow(idx, "reviewer_id", e.target.value)}
                      placeholder="e.g. USR_101"
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                      Verified Purchase
                    </label>
                    <select
                      value={rev.verified_purchase ? "true" : "false"}
                      onChange={(e) =>
                        handleUpdateManualRow(idx, "verified_purchase", e.target.value === "true")
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      <option value="true">Yes (Verified)</option>
                      <option value="false">No (Unverified)</option>
                    </select>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-border">
            <button
              type="button"
              onClick={handleAddManualRow}
              className="px-4 py-2 rounded-md border border-border bg-card hover:bg-muted text-foreground text-xs font-medium flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Another Review
            </button>

            <button
              type="button"
              onClick={() =>
                handleLaunchAnalysis(
                  manualReviews,
                  isDemoLoadedInManual ? "Demo Product Analysis" : "Custom Review Analysis"
                )
              }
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
          <label className="border-2 border-dashed border-border hover:border-primary/60 bg-card rounded-lg p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-colors block">
            <input
              type="file"
              accept=".csv"
              onChange={handleFileUpload}
              className="hidden"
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

          {csvFile && !csvError && (
            <div className="p-4 rounded-md bg-card border border-border flex items-center justify-between text-xs">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                <div>
                  <div className="font-semibold text-foreground">{csvFile.name}</div>
                  <div className="text-muted-foreground">
                    Validated {csvRowCount ?? 0} review records ready for analysis
                  </div>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold">
                Valid Format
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

          <div className="flex justify-end pt-4 border-t border-border">
            <button
              type="button"
              disabled={!csvParsedReviews || csvParsedReviews.length === 0}
              onClick={() =>
                csvParsedReviews &&
                handleLaunchAnalysis(
                  csvParsedReviews,
                  isDemoCsv ? "Demo Product Analysis" : "CSV Review Analysis"
                )
              }
              className={`px-6 py-2.5 rounded-md text-xs font-semibold flex items-center gap-2 transition-all shadow-sm ${
                csvParsedReviews && csvParsedReviews.length > 0
                  ? "bg-primary text-primary-foreground hover:bg-primary-hover focus:ring-2 focus:ring-primary/40"
                  : "bg-muted text-muted-foreground cursor-not-allowed border border-border"
              }`}
            >
              Analyze CSV Dataset ({csvParsedReviews?.length || 0} Reviews)
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: PRODUCT URL */}
      {activeTab === "url" && (
        <div className="space-y-6">
          <div className="p-4 bg-muted/40 border border-border rounded-lg">
            <h3 className="text-sm font-semibold text-foreground">Analyze from Marketplace URL</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Direct product URL ingestion interface (Roadmap preview for future research phases).
            </p>
          </div>

          <div className="p-6 bg-card border border-border rounded-lg space-y-4 shadow-sm">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Target Marketplace
                </label>
                <select
                  value={selectedMarketplace}
                  onChange={(e) => setSelectedMarketplace(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="Amazon">Amazon India / Global</option>
                  <option value="Flipkart">Flipkart</option>
                  <option value="Other">Other E-Commerce Platform</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Product Listing URL
                </label>
                <input
                  type="url"
                  value={productUrl}
                  onChange={(e) => setProductUrl(e.target.value)}
                  placeholder="https://www.amazon.in/dp/B08N5WRWNW or Flipkart product link..."
                  className="w-full px-3 py-2 text-xs rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setUrlSubmitted(true)}
                className="px-5 py-2.5 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover transition-colors shadow-sm"
              >
                Analyze Product
              </button>
            </div>
          </div>

          {/* Elegant Prototype Placeholder Guidance */}
          {urlSubmitted && (
            <div className="p-5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-foreground space-y-3">
              <div className="flex items-start gap-2.5">
                <Info className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-semibold text-amber-700 dark:text-amber-300">
                    URL Analysis is not enabled in the current prototype
                  </h4>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    Live marketplace web scraping / headless browser extraction is a planned capability for Phase 2 after project approval. To test the core analysis engine and trust scoring during this demonstration, please use Manual input or the pre-loaded 169-review demo dataset.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2 pl-7">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("manual");
                    setUrlSubmitted(false);
                  }}
                  className="px-3.5 py-1.5 rounded-md bg-card border border-border text-foreground hover:bg-muted text-xs font-medium transition-colors"
                >
                  Try Manual Input
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleUseDemoCsv();
                    setActiveTab("csv");
                    setUrlSubmitted(false);
                  }}
                  className="px-3.5 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary-hover transition-colors shadow-sm"
                >
                  Try Demo Dataset (169 Reviews)
                </button>
              </div>
            </div>
          )}
        </div>
      )}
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
