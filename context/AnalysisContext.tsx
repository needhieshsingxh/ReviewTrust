"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { Review } from "@/types/review";
import { AnalysisResult, AnalyzedReview } from "@/types/analysis";
import { analyzeReviews } from "@/lib/analysis/analyzeReviews";
import demoReviewsData from "@/data/demoReviews.json";

interface AnalysisContextType {
  rawReviews: Review[];
  analysisResult: AnalysisResult | null;
  datasetSource: string;
  isAnalyzing: boolean;
  startAnalysis: (reviews: Review[], sourceName?: string) => void;
  performAnalysis: (reviews: Review[], sourceName?: string) => AnalysisResult;
  getAnalyzedReview: (reviewId: string) => AnalyzedReview | undefined;
  loadDefaultDemo: () => void;
  clearAnalysis: () => void;
}

const AnalysisContext = createContext<AnalysisContextType | null>(null);

const STORAGE_KEYS = {
  RAW_REVIEWS: "active_review_dataset",
  DATASET_SOURCE: "dataset_source",
  ANALYSIS_RESULT: "active_analysis_result",
};

export function AnalysisProvider({ children }: { children: React.ReactNode }) {
  const [rawReviews, setRawReviews] = useState<Review[]>([]);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [datasetSource, setDatasetSource] = useState<string>("Demo Product Analysis");
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [isHydrated, setIsHydrated] = useState<boolean>(false);

  // Restore state from sessionStorage on mount (if available)
  useEffect(() => {
    try {
      console.log("[CONTEXT] Checking sessionStorage for active analysis...");
      const storedReviews = sessionStorage.getItem(STORAGE_KEYS.RAW_REVIEWS);
      const storedSource = sessionStorage.getItem(STORAGE_KEYS.DATASET_SOURCE);
      const storedResult = sessionStorage.getItem(STORAGE_KEYS.ANALYSIS_RESULT);

      if (storedReviews && storedResult) {
        const parsedReviews = JSON.parse(storedReviews) as Review[];
        const parsedResult = JSON.parse(storedResult) as AnalysisResult;
        console.log(`[CONTEXT] Restored ${parsedReviews.length} reviews and AnalysisResult from storage`);
        setRawReviews(parsedReviews);
        setAnalysisResult(parsedResult);
        if (storedSource) setDatasetSource(storedSource);
      } else {
        console.log("[CONTEXT] No stored analysis found. Dashboard will show empty state until analysis is triggered.");
        setRawReviews([]);
        setAnalysisResult(null);
      }
    } catch (err) {
      console.warn("[CONTEXT] Storage hydration warning:", err);
      setRawReviews([]);
      setAnalysisResult(null);
    } finally {
      setIsHydrated(true);
    }
  }, []);

  /**
   * Prepares the raw review batch for analysis and persists in sessionStorage
   */
  const startAnalysis = useCallback((reviews: Review[], sourceName: string = "Custom Review Analysis") => {
    console.log(`[ANALYSIS] startAnalysis called with ${reviews.length} reviews (${sourceName})`);
    setRawReviews(reviews);
    setDatasetSource(sourceName);
    setIsAnalyzing(true);
    try {
      sessionStorage.setItem(STORAGE_KEYS.RAW_REVIEWS, JSON.stringify(reviews));
      sessionStorage.setItem(STORAGE_KEYS.DATASET_SOURCE, sourceName);
    } catch (err) {
      console.warn("[ANALYSIS] Failed to persist raw reviews in sessionStorage:", err);
    }
  }, []);

  /**
   * Executes the deterministic analysis pipeline, updates state, and persists the AnalysisResult
   */
  const performAnalysis = useCallback((reviews: Review[], sourceName: string = "Custom Review Analysis"): AnalysisResult => {
    console.log(`[ANALYSIS] performAnalysis executing on ${reviews.length} reviews (${sourceName})...`);
    const startTime = performance.now();
    const result = analyzeReviews(reviews, sourceName);
    const duration = Math.round(performance.now() - startTime);
    console.log(`[ANALYSIS] analyzeReviews completed in ${duration}ms (Trust Score: ${result.trustScore}/100)`);

    setRawReviews(reviews);
    setDatasetSource(sourceName);
    setAnalysisResult(result);
    setIsAnalyzing(false);

    try {
      console.log("[CONTEXT] Writing AnalysisResult to sessionStorage...");
      sessionStorage.setItem(STORAGE_KEYS.RAW_REVIEWS, JSON.stringify(reviews));
      sessionStorage.setItem(STORAGE_KEYS.DATASET_SOURCE, sourceName);
      sessionStorage.setItem(STORAGE_KEYS.ANALYSIS_RESULT, JSON.stringify(result));
      console.log("[CONTEXT] Successfully saved AnalysisResult to storage");
    } catch (err) {
      console.warn("[CONTEXT] Failed to persist analysis result in sessionStorage:", err);
    }
    return result;
  }, []);

  /**
   * Looks up a single analyzed review by ID
   */
  const getAnalyzedReview = useCallback((reviewId: string): AnalyzedReview | undefined => {
    if (analysisResult) {
      return analysisResult.analyzedReviews.find((r) => r.review_id === reviewId);
    }
    const currentList = rawReviews.length > 0 ? rawReviews : (demoReviewsData as Review[]);
    const result = analyzeReviews(currentList, datasetSource);
    return result.analyzedReviews.find((r) => r.review_id === reviewId);
  }, [analysisResult, rawReviews, datasetSource]);

  /**
   * Loads the default 169-review demo product dataset into the pipeline
   */
  const loadDefaultDemo = useCallback(() => {
    console.log("[ANALYSIS] Loading default demo dataset...");
    const demo = demoReviewsData as Review[];
    const source = "Demo Product Analysis";
    performAnalysis(demo, source);
  }, [performAnalysis]);

  /**
   * Clears the current analysis state
   */
  const clearAnalysis = useCallback(() => {
    console.log("[CONTEXT] Clearing analysis state...");
    setRawReviews([]);
    setAnalysisResult(null);
    setDatasetSource("");
    try {
      sessionStorage.removeItem(STORAGE_KEYS.RAW_REVIEWS);
      sessionStorage.removeItem(STORAGE_KEYS.DATASET_SOURCE);
      sessionStorage.removeItem(STORAGE_KEYS.ANALYSIS_RESULT);
    } catch (err) {
      console.warn("[CONTEXT] Storage clear error:", err);
    }
  }, []);

  return (
    <AnalysisContext.Provider
      value={{
        rawReviews,
        analysisResult,
        datasetSource,
        isAnalyzing,
        startAnalysis,
        performAnalysis,
        getAnalyzedReview,
        loadDefaultDemo,
        clearAnalysis,
      }}
    >
      {children}
    </AnalysisContext.Provider>
  );
}

export function useAnalysis() {
  const context = useContext(AnalysisContext);
  if (!context) {
    throw new Error("useAnalysis must be used within an AnalysisProvider");
  }
  return context;
}
