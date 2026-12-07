import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Download,
  FileText,
  GitCompareArrows,
  Languages,
  Link2,
  Puzzle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { buttonStyles } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

const MARKETPLACES = [
  "Amazon India",
  "Flipkart",
  "AliExpress",
  "Walmart",
  "Target",
  "Wayfair",
  "Meesho",
  "Nykaa",
];

const WORKFLOW_STEPS = [
  {
    step: "Step 1",
    title: "Collect or paste review input",
    detail:
      "Start with a supported marketplace link, a CSV export, manual entries, or the Brave / Chrome extension.",
  },
  {
    step: "Step 2",
    title: "Screen language and text patterns",
    detail:
      "Detect review language, translate eligible non-English samples locally, and evaluate text with the pinned research model alongside transparent heuristics.",
  },
  {
    step: "Step 3",
    title: "Inspect evidence, compare, export",
    detail:
      "Review flagged items individually, inspect model evidence terms, compare saved listings side by side, or generate CSV and PDF reports.",
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl space-y-12 px-4 py-10 sm:px-6 sm:py-16 lg:px-8">
      {/* Hero */}
      <section className="grid items-start gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
        <div className="space-y-6 pt-1">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>Academic product review screening workbench</span>
          </div>

          <div className="space-y-4">
            <h1 className="max-w-xl text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
              Know what to trust.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-muted-foreground">
              Analyze product review samples with a calibrated machine-learning screening classifier and explainable
              heuristics. Inspect every flag, compare products side by side, and export reproducible evidence.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link href="/analyze" className={buttonStyles({ variant: "primary", size: "lg" })}>
              <span>Analyze reviews</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link href="/extension" className={buttonStyles({ variant: "secondary", size: "lg" })}>
              <Puzzle className="h-4 w-4 text-primary-text" aria-hidden="true" />
              <span>Browser extension</span>
            </Link>
            <Link href="/analyze?demo=1" className={buttonStyles({ variant: "ghost", size: "lg" })}>
              <span>Open synthetic demo</span>
            </Link>
          </div>

          <div className="pt-2">
            <p className="mb-2.5 text-xs font-medium text-muted-foreground">
              Supported marketplace URL patterns (subject to source configuration)
            </p>
            <ul aria-label="Supported marketplaces" className="flex flex-wrap gap-1.5">
              {MARKETPLACES.map((marketplace) => (
                <li
                  key={marketplace}
                  className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground"
                >
                  {marketplace}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Direct URL intake panel */}
        <Card className="p-5 sm:p-6">
          <form action="/analyze" className="space-y-4">
            <div className="space-y-1">
              <label
                className="flex items-center gap-2 text-sm font-semibold text-foreground"
                htmlFor="home-product-url"
              >
                <Link2 className="h-4 w-4 text-primary-text" aria-hidden="true" />
                <span>Product URL</span>
              </label>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Paste a supported product page link to prefill the analysis workspace.
              </p>
            </div>

            <Input
              id="home-product-url"
              name="url"
              type="url"
              required
              maxLength={2048}
              placeholder="https://www.amazon.in/dp/…"
              className="min-h-10 font-mono text-xs sm:text-sm"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs text-muted-foreground">
                Manual paste and CSV upload also supported
              </span>
              <button type="submit" className={buttonStyles({ variant: "primary", size: "md" })}>
                <span>Continue to Analysis</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>

          <div className="mt-5 grid grid-cols-3 gap-2 border-t border-border pt-4 text-xs">
            <Link
              href="/analyze?demo=1"
              className="rounded-lg border border-border bg-elevated/50 p-2.5 transition-ui hover:border-accent/50"
            >
              <FileText className="mb-1 h-4 w-4 text-primary-text" aria-hidden="true" />
              <span className="block font-medium text-foreground">Synthetic demo</span>
              <span className="block text-[11px] text-muted-foreground">169 test reviews</span>
            </Link>
            <Link
              href="/compare"
              className="rounded-lg border border-border bg-elevated/50 p-2.5 transition-ui hover:border-accent/50"
            >
              <GitCompareArrows className="mb-1 h-4 w-4 text-primary-text" aria-hidden="true" />
              <span className="block font-medium text-foreground">Compare</span>
              <span className="block text-[11px] text-muted-foreground">Side by side</span>
            </Link>
            <Link
              href="/evaluation"
              className="rounded-lg border border-border bg-elevated/50 p-2.5 transition-ui hover:border-accent/50"
            >
              <BarChart3 className="mb-1 h-4 w-4 text-primary-text" aria-hidden="true" />
              <span className="block font-medium text-foreground">Evaluation</span>
              <span className="block text-[11px] text-muted-foreground">Cutoff & F1 tables</span>
            </Link>
          </div>
        </Card>
      </section>

      {/* Authentic Interface Previews */}
      <section aria-labelledby="interface-preview-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="interface-preview-heading" className="text-lg font-semibold tracking-tight text-foreground">
              Workspace and extension interfaces
            </h2>
            <p className="text-sm text-muted-foreground">
              Illustrative layout previews of the dashboard metrics and popup workflow. Live scores compute solely from analyzed inputs.
            </p>
          </div>
          <Badge tone="neutral">Illustrative layout preview</Badge>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.35fr_0.65fr]">
          {/* Dashboard window frame preview */}
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-elevated/70 px-4 py-2.5 text-xs text-muted-foreground">
              <div className="flex items-center gap-2 font-mono">
                <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
                <span>/dashboard</span>
              </div>
              <span>Plausible-style overview hierarchy</span>
            </div>
            <div className="space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone="neutral">Bundled Demonstration</Badge>
                    <Badge tone="neutral">English + Indic</Badge>
                  </div>
                  <p className="mt-1.5 text-base font-semibold text-foreground">
                    Product review screening report
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="rounded-md border border-border px-2.5 py-1">PDF</span>
                  <span className="rounded-md border border-border px-2.5 py-1">CSV</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: "Trust Score", value: "Sample-based", sub: "100 - mean ML score" },
                  { label: "Rating Split", value: "Original vs Clean", sub: "Below-cutoff mean" },
                  { label: "Coverage", value: "Direct + Translated", sub: "Unassessed excluded" },
                  { label: "Screening", value: "Cutoff 49 / 100", sub: "Pinned classifier" },
                ].map((metric) => (
                  <div key={metric.label} className="rounded-lg border border-border bg-background p-3">
                    <p className="text-[11px] text-muted-foreground">{metric.label}</p>
                    <p className="mt-1 text-sm font-semibold text-foreground">{metric.value}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{metric.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-background p-3">
                  <p className="text-xs font-medium text-foreground">Classification share bar</p>
                  <div className="mt-2.5 flex h-2 overflow-hidden rounded-full bg-elevated" aria-hidden="true">
                    <div className="w-[74%] bg-positive" />
                    <div className="w-[14%] bg-warning" />
                    <div className="w-[12%] bg-negative" />
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Proportional distribution across assessed reviews
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-background p-3">
                  <p className="text-xs font-medium text-foreground">Gemini aggregate or excerpt summary</p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                    Cached per account with explicit consent checks and verbatim excerpt linking.
                  </p>
                </div>
              </div>
            </div>
          </Card>

          {/* Compact Extension popup frame preview */}
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-elevated/70 px-4 py-2.5 text-xs text-muted-foreground">
              <div className="flex items-center gap-2 font-mono">
                <Puzzle className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>Chrome / Brave MV3</span>
              </div>
              <span>380px popup</span>
            </div>
            <div className="p-5">
              <div className="mx-auto max-w-[300px] space-y-3 rounded-xl border border-border bg-background p-3.5">
                <div className="flex items-center justify-between border-b border-border pb-2.5">
                  <span className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <span className="flex h-5 w-5 items-center justify-center rounded bg-accent text-[10px] text-white">
                      ✓
                    </span>
                    <span>ReviewTrust</span>
                  </span>
                  <span className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    v1.0.1
                  </span>
                </div>

                <div className="rounded-lg border border-border bg-surface p-2.5">
                  <p className="text-[11px] font-semibold text-foreground">Supported product detected</p>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                    amazon.in/dp/••••••••••
                  </p>
                </div>

                <div className="rounded-lg border border-border bg-surface p-2.5 text-[11px] text-muted-foreground">
                  Checks provider availability cleanly. Retrieval begins only when clicked.
                </div>

                <div className="rounded-md bg-primary py-2 text-center text-xs font-medium text-primary-foreground">
                  Analyze Product
                </div>
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* Workflow Architecture */}
      <section aria-labelledby="workflow-heading" className="space-y-4">
        <h2 id="workflow-heading" className="text-lg font-semibold tracking-tight text-foreground">
          How analysis works
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {WORKFLOW_STEPS.map(({ step, title, detail }) => (
            <Card key={step} className="p-5">
              <p className="font-mono text-xs font-medium text-primary-text">{step}</p>
              <h3 className="mt-2 text-sm font-semibold text-foreground">{title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{detail}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Core Capabilities */}
      <section aria-label="Core capabilities" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            icon: ShieldCheck,
            title: "Pinned screening model",
            detail: "Calibrated classifier at cutoff 49/100 paired with inspectable review signals.",
          },
          {
            icon: Languages,
            title: "Multilingual routing",
            detail: "Separates unassessed reviews from aggregates and translates eligible Indic text locally.",
          },
          {
            icon: Sparkles,
            title: "Explicit AI summaries",
            detail: "Optional Gemini summaries highlight grounded patterns without altering scores.",
          },
          {
            icon: Download,
            title: "Account-scoped exports",
            detail: "Download structured CSV and PDF reports from any saved analysis or comparison.",
          },
        ].map(({ icon: Icon, title, detail }) => (
          <div key={title} className="rounded-xl border border-border bg-surface p-4">
            <Icon className="h-4 w-4 text-primary-text" aria-hidden="true" />
            <h3 className="mt-2.5 text-sm font-semibold text-foreground">{title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{detail}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
