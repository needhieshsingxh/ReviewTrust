"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, LoaderCircle, Sparkles } from "lucide-react";
import { errorMessage, request } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { buttonStyles } from "@/components/ui/Button";

type Mode = "aggregates" | "review-excerpts" | "demo-excerpts";
type Reference = { reviewId: string; excerpt: string };
type Summary = {
  provider?: string;
  model: string;
  generatedAt: string;
  mode: Mode;
  overall?: string;
  screening?: string;
  sampleExcerptCount?: number;
  highlights?: Reference[];
  advantages?: Reference[];
  disadvantages?: Reference[];
  belowCutoff?: Reference[];
  patterns?: string[];
  observations?: string[];
  considerations: string[];
};
type State =
  | { status: "ready"; summary: Summary }
  | { status: "available"; mode: Mode }
  | { status: "unavailable"; detail: string };

function SummaryDetails({ summary }: { summary: Summary }) {
  const quotes = [
    ["Supporting review references", summary.highlights],
    ["Common advantages", summary.advantages],
    ["Common disadvantages", summary.disadvantages],
    ["Feedback below the screening cutoff", summary.belowCutoff],
  ] as const;
  const lists = [
    ["Comparison observations", summary.observations],
    ["Suspicious pattern explanations", summary.patterns],
    ["Purchasing considerations", summary.considerations],
  ] as const;

  const isFallback = summary.provider === "ReviewTrust local fallback";

  return (
    <div className="space-y-5" data-testid="ai-summary-content">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge tone={isFallback ? "warning" : "accent"}>
          {summary.provider ?? "Gemini"}
        </Badge>
        <span className="font-mono text-[11px]">{summary.model}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={summary.generatedAt} className="tabular-nums">
          {new Date(summary.generatedAt).toLocaleString()}
        </time>
      </div>

      {isFallback && (
        <Alert tone="warning">
          Gemini was unavailable. ReviewTrust generated this summary from the analysis metrics.
        </Alert>
      )}
      {summary.mode === "demo-excerpts" && (
        <p className="rounded-md border border-border bg-elevated/60 px-3 py-2 text-xs text-muted-foreground">
          This summary uses synthetic demonstration reviews.
        </p>
      )}
      {summary.mode === "aggregates" && (
        <p className="rounded-md border border-border bg-elevated/60 px-3 py-2 text-xs text-muted-foreground">
          This summary uses aggregate metrics. Review excerpts and references are unavailable.
        </p>
      )}
      {Boolean(summary.sampleExcerptCount) && (
        <p className="text-xs text-muted-foreground">
          Gemini selected highlights from up to {summary.sampleExcerptCount} excerpts. These examples describe individual experiences.
        </p>
      )}

      {summary.overall && (
        <div className="space-y-1.5 rounded-lg border border-border bg-background/70 p-4">
          <h3 className="text-sm font-semibold text-foreground">Overall customer feedback</h3>
          <p className="text-sm leading-relaxed text-foreground">{summary.overall}</p>
          {summary.screening && (
            <p className="text-sm leading-relaxed text-muted-foreground">{summary.screening}</p>
          )}
        </div>
      )}

      {summary.mode !== "aggregates" && (
        <div className="grid gap-3 md:grid-cols-2">
          {quotes.map(([title, items]) => (
            <div key={title} className="rounded-lg border border-border bg-background/50 p-3.5">
              <h3 className="text-xs font-semibold text-foreground">{title}</h3>
              {items?.length ? (
                <ul className="mt-2 space-y-2 text-xs leading-relaxed">
                  {items.map((item) => (
                    <li className="space-y-1 break-words border-l-2 border-accent/40 pl-2.5" key={item.reviewId}>
                      <p className="text-foreground">“{item.excerpt}”</p>
                      <Link
                        className="inline-flex items-center gap-0.5 font-medium text-primary-text hover:underline"
                        href={`/review/${encodeURIComponent(item.reviewId)}`}
                      >
                        <span>View supporting review</span>
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">No supporting excerpt selected.</p>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {lists.map(([title, items]) =>
          items?.length ? (
            <div key={title} className="rounded-lg border border-border bg-background/50 p-3.5">
              <h3 className="text-xs font-semibold text-foreground">{title}</h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-muted-foreground">
                {items.map((item) => (
                  <li key={item} className="text-foreground/90">{item}</li>
                ))}
              </ul>
            </div>
          ) : null,
        )}
      </div>
    </div>
  );
}

export function AISummary({ path, comparison = false }: { path: string; comparison?: boolean }) {
  const [state, setState] = useState<State>();
  const [busy, setBusy] = useState<"load" | "generate">();
  const [error, setError] = useState("");
  const [consent, setConsent] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function read(generate = false) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(generate ? "generate" : "load");
    setError("");
    try {
      const response = await request(
        path,
        generate
          ? {
              method: "POST",
              signal: controller.signal,
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ consent: true }),
            }
          : { signal: controller.signal },
      );
      const result: State = await response.json();
      if (!controller.signal.aborted) setState(result);
    } catch (failure) {
      if (!controller.signal.aborted) setError(errorMessage(failure));
    } finally {
      if (!controller.signal.aborted) setBusy(undefined);
    }
  }

  const heading = comparison ? "AI comparison summary" : "AI review summary";
  const hasReviewText = state?.status === "available" && state.mode === "review-excerpts";

  return (
    <Card className="overflow-hidden" aria-label={heading}>
      <section aria-label={heading}>
        <CardHeader>
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary-soft text-primary-text">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <CardTitle>{heading}</CardTitle>
          </div>
          {!state && (
            <button
              type="button"
              className={buttonStyles({ variant: "secondary", size: "sm" })}
              disabled={Boolean(busy)}
              onClick={() => void read()}
            >
              Open {heading.toLowerCase()}
            </button>
          )}
        </CardHeader>

        <CardContent className="space-y-3">
          {!state && !busy && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Checks your account cache first. No Gemini request starts until you choose to generate a summary.
            </p>
          )}

          {state?.status === "unavailable" && (
            <p className="text-xs leading-relaxed text-muted-foreground">{state.detail}</p>
          )}

          {state?.status === "available" && (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-muted-foreground">
                {hasReviewText
                  ? "Gemini will receive a sample of review excerpts. The cached summary may include those excerpts."
                  : state.mode === "demo-excerpts"
                    ? "Gemini will receive synthetic demonstration excerpts."
                    : "Gemini will receive aggregate sample metrics."}
              </p>
              {hasReviewText && (
                <label className="flex items-start gap-2.5 rounded-lg border border-border bg-elevated/50 p-3 text-xs leading-relaxed text-foreground">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-border accent-accent"
                    checked={consent}
                    onChange={(event) => setConsent(event.target.checked)}
                  />
                  <span>
                    I have permission to send these reviews to Gemini, and the text contains no private or sensitive information.
                  </span>
                </label>
              )}
              <button
                type="button"
                className={buttonStyles({ variant: "primary", size: "sm" })}
                disabled={Boolean(busy) || (hasReviewText && !consent)}
                onClick={() => void read(true)}
              >
                Generate {heading.toLowerCase()}
              </button>
            </div>
          )}

          {busy && (
            <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
              <LoaderCircle className="h-4 w-4 animate-spin text-accent motion-reduce:animate-none" aria-hidden="true" />
              {busy === "generate" ? "Waiting for Gemini to return a structured summary…" : "Checking your saved summary…"}
            </p>
          )}

          {error && <Alert tone="negative">{error}</Alert>}
          {state?.status === "ready" && <SummaryDetails summary={state.summary} />}
        </CardContent>
      </section>
    </Card>
  );
}
