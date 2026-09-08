"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAnalysis } from "@/context/AnalysisContext";
import demoReviewsData from "@/data/demoReviews.json";
import { Review } from "@/types/review";
import {
  CheckCircle2,
  Loader2,
  Cpu,
  Database,
  FileCheck,
  Search,
  Copy,
  Scale,
  Calendar,
  ShieldAlert,
  BarChart2,
  AlertCircle,
  RotateCcw,
  ArrowLeft,
} from "lucide-react";

interface PipelineStep {
  id: number;
  label: string;
  description: string;
  icon: React.ElementType;
}

const PIPELINE_STEPS: PipelineStep[] = [
  { id: 1, label: "Loading Review Data", description: "Ingesting raw dataset records and validating metadata", icon: Database },
  { id: 2, label: "Cleaning & Normalizing Reviews", description: "Tokenizing text, stripping noise, and standardizing casing", icon: FileCheck },
  { id: 3, label: "Analyzing Sentiment & Text Patterns", description: "Evaluating lexicon-based emotional polarity and keywords", icon: Search },
  { id: 4, label: "Detecting Repeated / Similar Reviews", description: "Computing n-gram overlap and duplicate text clusters", icon: Copy },
  { id: 5, label: "Checking Rating/Text Consistency", description: "Identifying contradictory polarity vs star rating mismatches", icon: Scale },
  { id: 6, label: "Checking Temporal Patterns", description: "Grouping timestamps and flagging burst volume anomalies", icon: Calendar },
  { id: 7, label: "Calculating Review Suspicion Scores", description: "Aggregating multi-signal heuristic weights (0-100)", icon: ShieldAlert },
  { id: 8, label: "Generating Product Trust Summary", description: "Synthesizing aggregate Trust Score and Adjusted Rating", icon: BarChart2 },
];

export default function ProcessingPage() {
  const router = useRouter();
  const { rawReviews, datasetSource, performAnalysis } = useAnalysis();
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(0);
  const [completed, setCompleted] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;
    console.log("[PROCESSING] Processing page mounted");

    // 1. Resolve active review dataset
    let activeData: Review[] = rawReviews;
    let activeSource: string = datasetSource;

    if (!activeData || activeData.length === 0) {
      try {
        console.log("[PROCESSING] Reading dataset from sessionStorage fallback...");
        const stored = sessionStorage.getItem("active_review_dataset");
        const storedSource = sessionStorage.getItem("dataset_source");
        if (stored) {
          activeData = JSON.parse(stored);
        } else {
          console.log("[PROCESSING] No stored dataset found, loading default demo dataset");
          activeData = demoReviewsData as Review[];
        }
        if (storedSource) activeSource = storedSource;
      } catch (e) {
        console.warn("[PROCESSING] Storage read exception, falling back to demo dataset:", e);
        activeData = demoReviewsData as Review[];
      }
    }

    // 2. Execute deterministic analysis immediately
    try {
      console.log(`[PROCESSING] Executing performAnalysis for ${activeData.length} reviews (${activeSource})...`);
      const startTime = performance.now();
      const result = performAnalysis(activeData, activeSource || "Analyzed Product Dataset");
      const elapsed = Math.round(performance.now() - startTime);
      console.log(`[PROCESSING] Analysis completed successfully in ${elapsed}ms (Trust Score: ${result.trustScore}/100)`);

      if (!result || !result.analyzedReviews) {
        throw new Error("Analysis engine returned an empty or invalid result");
      }
    } catch (err: any) {
      console.error("[PROCESSING] Fatal error during analysis execution:", err);
      if (!isCancelled) {
        setErrorMessage(err?.message || "Analysis could not be completed.");
      }
      return;
    }

    // 3. Timeout safeguard (10 seconds)
    const timeoutTimer = setTimeout(() => {
      if (!isCancelled && !completed) {
        console.error("[PROCESSING] Stage progression timed out after 10 seconds");
        setErrorMessage("Analysis processing timed out. Please retry with a valid dataset.");
      }
    }, 10000);

    // 4. Visual progression through the 8 stages (200ms per stage = ~1.6s total)
    let currentStep = 0;
    const progressInterval = setInterval(() => {
      if (isCancelled) return;

      currentStep += 1;
      if (currentStep < PIPELINE_STEPS.length) {
        console.log(`[PROCESSING] Advancing to Stage ${currentStep + 1} of 8: ${PIPELINE_STEPS[currentStep].label}`);
        setCurrentStepIndex(currentStep);
      } else {
        clearInterval(progressInterval);
        clearTimeout(timeoutTimer);
        setCurrentStepIndex(PIPELINE_STEPS.length - 1);
        setCompleted(true);
        console.log("[NAVIGATION] All 8 analysis stages complete. Redirecting to /dashboard in 300ms...");

        setTimeout(() => {
          if (!isCancelled) {
            console.log("[NAVIGATION] Executing router.push('/dashboard')");
            router.push("/dashboard");
          }
        }, 300);
      }
    }, 200);

    return () => {
      isCancelled = true;
      clearInterval(progressInterval);
      clearTimeout(timeoutTimer);
    };
  }, []); // Run effect on mount; handles StrictMode unmount/remount cleanly

  const progressPercent = Math.round(((currentStepIndex + 1) / PIPELINE_STEPS.length) * 100);

  // Error State View
  if (errorMessage) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-6">
        <div className="w-14 h-14 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto border border-rose-500/20">
          <AlertCircle className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-bold text-foreground">Analysis could not be completed</h2>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            {errorMessage}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => {
              setErrorMessage(null);
              setCurrentStepIndex(0);
              setCompleted(false);
              window.location.reload();
            }}
            className="px-4 py-2 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover transition-colors shadow-sm inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4" />
            Retry Analysis
          </button>
          <Link
            href="/analyze"
            className="px-4 py-2 rounded-md border border-border bg-card text-foreground hover:bg-muted text-xs font-medium transition-colors inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Analyze
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
      {/* Header */}
      <div className="text-center space-y-3 mb-10">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold border border-primary/20">
          <Cpu className="w-3.5 h-3.5" />
          Deterministic Analysis Pipeline
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          Processing Review Signals
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground max-w-lg mx-auto">
          Executing multi-stage heuristic checks across review text, rating polarity, temporal clusters, and reviewer patterns.
        </p>
      </div>

      {/* Progress Bar */}
      <div className="bg-card border border-border rounded-lg p-6 shadow-sm mb-8 space-y-3">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className="text-foreground">Analysis Execution ({datasetSource || "Active Dataset"})</span>
          <span className="text-primary font-mono">{progressPercent}%</span>
        </div>
        <div className="w-full h-2.5 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-primary transition-all duration-200 rounded-full"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
          <span>Stage {currentStepIndex + 1} of {PIPELINE_STEPS.length}</span>
          <span>{completed ? "Complete — Redirecting to Dashboard..." : "In Progress..."}</span>
        </div>
      </div>

      {/* 8 Pipeline Steps List */}
      <div className="space-y-3">
        {PIPELINE_STEPS.map((step, idx) => {
          const isFinished = idx < currentStepIndex || completed;
          const isCurrent = idx === currentStepIndex && !completed;
          const isUpcoming = idx > currentStepIndex && !completed;

          const IconComponent = step.icon;

          return (
            <div
              key={step.id}
              className={`p-3.5 rounded-lg border transition-all flex items-center justify-between ${
                isCurrent
                  ? "bg-card border-primary/60 shadow-sm"
                  : isFinished
                  ? "bg-card/70 border-border"
                  : "bg-muted/30 border-transparent opacity-60"
              }`}
            >
              <div className="flex items-center gap-3.5">
                <div
                  className={`w-8 h-8 rounded-md flex items-center justify-center text-xs font-semibold ${
                    isFinished
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      : isCurrent
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  <IconComponent className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-foreground flex items-center gap-2">
                    {step.label}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {step.description}
                  </div>
                </div>
              </div>

              <div>
                {isFinished && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                )}
                {isCurrent && (
                  <Loader2 className="w-4 h-4 text-primary animate-spin" />
                )}
                {isUpcoming && (
                  <span className="w-2 h-2 rounded-full bg-muted-foreground/30 block mr-1" />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer Info */}
      <div className="mt-8 text-center text-xs text-muted-foreground">
        Deterministic rules evaluate the active dataset without external API dependencies.
      </div>
    </div>
  );
}
