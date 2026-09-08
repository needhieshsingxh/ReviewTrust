import React from "react";
import Link from "next/link";
import {
  ShieldCheck,
  FileSpreadsheet,
  Cpu,
  BarChart3,
  SearchCheck,
  AlertTriangle,
  Users,
  Calendar,
  CheckCircle2,
  ArrowRight,
  Sparkles,
} from "lucide-react";

export default function HomePage() {
  return (
    <div className="flex flex-col items-center justify-center w-full">
      {/* Hero Section */}
      <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-20 sm:pt-24 sm:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Hero Left Content */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-muted border border-border text-foreground">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Final-Year B.Tech CSE Project Prototype
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-foreground leading-[1.15]">
              AI-Based Detection and Analysis of Deceptive Product Reviews
            </h1>

            <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
              The system analyzes review text and available review patterns to identify potentially suspicious review activity and generate an explainable Product Trust Score.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                href="/analyze"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-md bg-primary text-primary-foreground font-medium text-sm hover:bg-primary-hover shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                Analyze a Product
                <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href="#how-it-works"
                className="inline-flex items-center justify-center px-6 py-3 rounded-md bg-card border border-border text-foreground font-medium text-sm hover:bg-muted transition-colors"
              >
                See How It Works
              </a>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-6 border-t border-border">
              <div>
                <div className="text-2xl font-bold text-foreground">100%</div>
                <div className="text-xs text-muted-foreground">Transparent Heuristics</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-foreground">6+</div>
                <div className="text-xs text-muted-foreground">Analytical Signals</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-foreground">0-100</div>
                <div className="text-xs text-muted-foreground">Trust Score Index</div>
              </div>
            </div>
          </div>

          {/* Hero Right: Demo Trust Score Preview Card */}
          <div className="lg:col-span-5">
            <div className="bg-card border border-border rounded-lg p-6 shadow-sm relative overflow-hidden">
              <div className="flex items-center justify-between pb-4 border-b border-border">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-primary" />
                  <span className="text-sm font-semibold text-foreground">Example Analysis</span>
                </div>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border">
                  Illustrative Preview
                </span>
              </div>

              {/* Score Display */}
              <div className="py-6 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Product Trust Score
                  </div>
                  <div className="text-4xl font-extrabold text-foreground mt-1 flex items-baseline gap-1">
                    78 <span className="text-base font-normal text-muted-foreground">/ 100</span>
                  </div>
                  <div className="inline-block mt-2 text-xs font-semibold px-2.5 py-1 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                    Mixed Review Reliability
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-muted-foreground">Estimated Adjusted Rating</div>
                  <div className="text-2xl font-bold text-foreground mt-1 flex items-baseline justify-end gap-1">
                    4.2 <span className="text-xs font-normal text-muted-foreground">/ 5.0</span>
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-1 line-through">
                    Original: 4.8 / 5.0
                  </div>
                </div>
              </div>

              {/* Breakdown Bars */}
              <div className="space-y-3 pt-4 border-t border-border">
                <div>
                  <div className="flex justify-between text-xs font-medium mb-1">
                    <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" /> Likely Genuine
                    </span>
                    <span className="text-foreground">82%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: "82%" }} />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium mb-1">
                    <span className="text-rose-600 dark:text-rose-400 flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-rose-500" /> Suspicious Patterns
                    </span>
                    <span className="text-foreground">11%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-rose-500 rounded-full" style={{ width: "11%" }} />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium mb-1">
                    <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-amber-500" /> Uncertain
                    </span>
                    <span className="text-foreground">7%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-amber-500 rounded-full" style={{ width: "7%" }} />
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                <span>Illustrative Example (Format Preview)</span>
                <span className="text-[11px] font-mono">Not Live Data</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section id="how-it-works" className="w-full border-y border-border bg-muted/40 py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              How It Works
            </h2>
            <p className="text-sm text-muted-foreground mt-2">
              A transparent, 3-stage heuristic pipeline for analyzing review credibility.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {/* Step 1 */}
            <div className="bg-card border border-border rounded-lg p-6 flex flex-col space-y-4">
              <div className="w-10 h-10 rounded-md bg-primary/10 border border-primary/20 text-primary flex items-center justify-center font-bold text-sm">
                01
              </div>
              <h3 className="text-base font-semibold text-foreground">1. Provide Reviews</h3>
              <p className="text-xs text-muted-foreground leading-relaxed flex-1">
                Input review data manually with structured rating and date fields, upload a CSV dataset, or load the pre-configured demo repository.
              </p>
              <div className="pt-2 text-xs font-medium text-foreground flex items-center gap-1.5">
                <FileSpreadsheet className="w-4 h-4 text-primary" />
                CSV / Text / Demo Data
              </div>
            </div>

            {/* Step 2 */}
            <div className="bg-card border border-border rounded-lg p-6 flex flex-col space-y-4">
              <div className="w-10 h-10 rounded-md bg-primary/10 border border-primary/20 text-primary flex items-center justify-center font-bold text-sm">
                02
              </div>
              <h3 className="text-base font-semibold text-foreground">2. Analyze Review Patterns</h3>
              <p className="text-xs text-muted-foreground leading-relaxed flex-1">
                Evaluate textual similarity, sentiment polarity, rating-text consistency, temporal bursts, and reviewer frequency signals.
              </p>
              <div className="pt-2 text-xs font-medium text-foreground flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-primary" />
                Multi-Signal Analysis
              </div>
            </div>

            {/* Step 3 */}
            <div className="bg-card border border-border rounded-lg p-6 flex flex-col space-y-4">
              <div className="w-10 h-10 rounded-md bg-primary/10 border border-primary/20 text-primary flex items-center justify-center font-bold text-sm">
                03
              </div>
              <h3 className="text-base font-semibold text-foreground">3. Generate Trust Report</h3>
              <p className="text-xs text-muted-foreground leading-relaxed flex-1">
                Inspect the aggregate Product Trust Score, estimated adjusted star ratings, anomaly timeline, and transparent explainability reasons.
              </p>
              <div className="pt-2 text-xs font-medium text-foreground flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-primary" />
                Explainable Dashboard
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Section */}
      <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Key Analysis Capabilities
          </h2>
          <p className="text-sm text-muted-foreground mt-2">
            Engineered to detect multifaceted manipulation tactics across e-commerce listings.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="p-5 rounded-lg border border-border bg-card hover:border-primary/40 transition-colors space-y-2.5">
            <div className="w-8 h-8 rounded bg-muted flex items-center justify-center text-foreground">
              <SearchCheck className="w-4 h-4 text-primary" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">Review Text Analysis</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Lexicon-based sentiment scoring and keyword extraction to gauge emotional polarity and tone.
            </p>
          </div>

          <div className="p-5 rounded-lg border border-border bg-card hover:border-primary/40 transition-colors space-y-2.5">
            <div className="w-8 h-8 rounded bg-muted flex items-center justify-center text-foreground">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">Pattern Detection</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Detection of duplicate review copy, templated spam, and rating-text polarity contradictions.
            </p>
          </div>

          <div className="p-5 rounded-lg border border-border bg-card hover:border-primary/40 transition-colors space-y-2.5">
            <div className="w-8 h-8 rounded bg-muted flex items-center justify-center text-foreground">
              <Users className="w-4 h-4 text-indigo-500" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">Behavioural Signals</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Reviewer posting frequency analysis, account repetition, and unverified purchase distribution.
            </p>
          </div>

          <div className="p-5 rounded-lg border border-border bg-card hover:border-primary/40 transition-colors space-y-2.5">
            <div className="w-8 h-8 rounded bg-muted flex items-center justify-center text-foreground">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">Product Trust Score</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              A composite index (0-100) reflecting the overall proportion and severity of reliable reviews.
            </p>
          </div>

          <div className="p-5 rounded-lg border border-border bg-card hover:border-primary/40 transition-colors space-y-2.5">
            <div className="w-8 h-8 rounded bg-muted flex items-center justify-center text-foreground">
              <Sparkles className="w-4 h-4 text-primary" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">Explainable Results</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Detailed human-readable triggers explaining why specific reviews received high suspicion flags.
            </p>
          </div>

          <div className="p-5 rounded-lg border border-border bg-card hover:border-primary/40 transition-colors space-y-2.5">
            <div className="w-8 h-8 rounded bg-muted flex items-center justify-center text-foreground">
              <Calendar className="w-4 h-4 text-sky-500" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">Temporal Review Bursts</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Identification of sudden review volume surges and clustering within narrow calendar timeframes.
            </p>
          </div>
        </div>
      </section>

      {/* CTA Banner */}
      <section className="w-full border-t border-border bg-card py-14">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-5">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Ready to test review reliability?
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-xl mx-auto">
            Experience the prototype analysis workflow using the included 169-review synthetic dataset or your own custom CSV file.
          </p>
          <div className="pt-2">
            <Link
              href="/analyze"
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-md bg-primary text-primary-foreground font-medium text-sm hover:bg-primary-hover shadow-sm transition-all"
            >
              Start Review Analysis
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
