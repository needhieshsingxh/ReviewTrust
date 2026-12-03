"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import { errorMessage, request } from "@/lib/api";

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
  return <div className="space-y-4" data-testid="ai-summary-content">
    <p className="text-xs text-muted-foreground">
      {summary.provider ?? "Gemini"} · {summary.model} · {new Date(summary.generatedAt).toLocaleString()}
    </p>
    {summary.provider === "ReviewTrust local fallback" && <p className="text-sm text-muted-foreground">
      Gemini was unavailable. ReviewTrust generated this summary from the analysis metrics.
    </p>}
    {summary.mode === "demo-excerpts" && <p className="text-sm text-muted-foreground">This summary uses synthetic demonstration reviews.</p>}
    {summary.overall && <div>
      <h3 className="font-semibold">Overall customer feedback</h3>
      <p className="text-sm">{summary.overall}</p>
      <p className="mt-1 text-sm">{summary.screening}</p>
    </div>}
    {summary.mode === "aggregates" && <p className="text-sm text-muted-foreground">This summary uses aggregate metrics. Review excerpts and references are unavailable.</p>}
    {Boolean(summary.sampleExcerptCount) && <p className="text-sm text-muted-foreground">
      Gemini selected highlights from up to {summary.sampleExcerptCount} excerpts. These examples describe individual experiences.
    </p>}
    {summary.mode !== "aggregates" && quotes.map(([title, items]) => <div key={title}>
      <h3 className="font-semibold">{title}</h3>
      {items?.length ? <ul className="mt-1 space-y-1 text-sm">
        {items.map((item) => <li className="break-words" key={item.reviewId}>
          “{item.excerpt}” <Link className="text-primary hover:underline" href={`/review/${encodeURIComponent(item.reviewId)}`}>View supporting review</Link>
        </li>)}
      </ul> : <p className="text-sm text-muted-foreground">No supporting excerpt selected.</p>}
    </div>)}
    {lists.map(([title, items]) => items?.length ? <div key={title}>
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </div> : null)}
  </div>;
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
      const response = await request(path, generate ? {
        method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consent: true }),
      } : { signal: controller.signal });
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
  const button = "rounded-md border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-60";
  return <section className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-4 sm:p-6" aria-label={heading}>
    <h2 className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />{heading}</h2>
    {!state && <button type="button" className={button} disabled={Boolean(busy)} onClick={() => void read()}>Open {heading.toLowerCase()}</button>}
    {state?.status === "unavailable" && <p className="text-sm text-muted-foreground">{state.detail}</p>}
    {state?.status === "available" && <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {hasReviewText ? "Gemini will receive a sample of review excerpts. The cached summary may include those excerpts."
          : state.mode === "demo-excerpts" ? "Gemini will receive synthetic demonstration excerpts."
          : "Gemini will receive aggregate sample metrics."}
      </p>
      {hasReviewText && <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        I have permission to send these reviews to Gemini, and the text contains no private or sensitive information.
      </label>}
      <button type="button" className={button} disabled={Boolean(busy) || (hasReviewText && !consent)}
        onClick={() => void read(true)}>Generate {heading.toLowerCase()}</button>
    </div>}
    {busy && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
      <LoaderCircle className="h-4 w-4 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
      {busy === "generate" ? "Waiting for Gemini to return a structured summary…" : "Checking your saved summary…"}
    </p>}
    {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{error}</p>}
    {state?.status === "ready" && <SummaryDetails summary={state.summary} />}
  </section>;
}
