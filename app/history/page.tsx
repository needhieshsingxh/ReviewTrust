"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Clock, Download, GitCompareArrows, Search, Trash2 } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useAnalysis } from "@/context/AnalysisContext";
import { deleteHistory, downloadReport, errorMessage, getHistory, type HistoryFilters, type HistoryPage } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { EmptyState } from "@/components/ui/EmptyState";
import { FieldLabel, Input, Select } from "@/components/ui/Input";
import { PanelSkeleton } from "@/components/ui/Skeleton";
import { buttonStyles } from "@/components/ui/Button";

const PAGE_SIZE = 25;
const MAX_SELECTED = 200;
const MARKETPLACES = [
  "Amazon",
  "Flipkart",
  "Myntra",
  "AliExpress",
  "Walmart",
  "Target",
  "Wayfair",
  "Meesho",
  "Nykaa",
  "Manual Input",
  "Uploaded CSV",
  "Demonstration",
];

function scoreTone(score: number | null) {
  if (score === null) return "neutral";
  if (score >= 70) return "positive";
  if (score >= 40) return "warning";
  return "negative";
}

export default function History() {
  const router = useRouter();
  const { openAnalysis, forgetAnalysis } = useAnalysis();
  const [offset, setOffset] = useState(0);
  const [filters, setFilters] = useState<HistoryFilters>({});
  const [page, setPage] = useState<HistoryPage | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [working, setWorking] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [target, setTarget] = useState<"all" | string[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setPage(null);
    void getHistory(offset, filters, controller.signal)
      .then(setPage)
      .catch((failure) => {
        if (!controller.signal.aborted) setError(errorMessage(failure));
      });
    return () => controller.abort();
  }, [filters, offset, revision]);

  function query(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries([...form].map(([key, value]) => [key, String(value)])) as HistoryFilters;
    if (values.start && values.end && values.start > values.end) {
      setError("The start date must be on or before the end date.");
      return;
    }
    setError("");
    setNotice("");
    setSelection([]);
    setOffset(0);
    setFilters(values);
  }

  function move(next: number) {
    setError("");
    setOffset(next);
  }

  async function open(id: string) {
    setWorking(true);
    setError("");
    try {
      await openAnalysis(id);
      router.push("/dashboard");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setWorking(false);
    }
  }

  async function download(id: string, format: "csv" | "pdf") {
    setWorking(true);
    setError("");
    try {
      await downloadReport(id, format);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setWorking(false);
    }
  }

  async function remove() {
    if (!target || working) return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const { deleted } = await deleteHistory(target);
      forgetAnalysis(target);
      setNotice(`Deleted ${deleted} ${deleted === 1 ? "analysis" : "analyses"}.`);
      setSelection([]);
      setOffset(0);
      setRevision((value) => value + 1);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setTarget(null);
      setWorking(false);
    }
  }

  const visible = page?.entries.map((entry) => entry.id) ?? [];
  const allVisibleSelected = visible.length > 0 && visible.every((id) => selection.includes(id));
  const visibleAdditions = visible.filter((id) => !selection.includes(id));
  const canSelectPage = allVisibleSelected || selection.length + visibleAdditions.length <= MAX_SELECTED;
  const hasFilters = Object.values(filters).some(Boolean);
  const clearAll = target === "all";
  const deletingOne = Array.isArray(target) && target.length === 1;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Analysis history</h1>
          <p className="text-sm text-muted-foreground">Reports saved to your account.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selection.length === 2 ? (
            <Link
              className={buttonStyles({ variant: "primary", size: "sm" })}
              href={{ pathname: "/compare", query: { left: selection[0], right: selection[1] } }}
            >
              <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Compare selected</span>
            </Link>
          ) : (
            <Link className={buttonStyles({ variant: "secondary", size: "sm" })} href="/compare">
              <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Compare products</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setTarget("all")}
            disabled={working || !page}
            className={buttonStyles({ variant: "danger", size: "sm" })}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear all history</span>
          </button>
        </div>
      </header>

      <Card className="p-4">
        <form
          onSubmit={query}
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_auto] lg:items-end"
        >
          <FieldLabel label="Search by name or product ID">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <Input type="search" name="search" maxLength={100} placeholder="Search…" className="pl-8 text-xs sm:text-sm" />
            </div>
          </FieldLabel>
          <FieldLabel label="Marketplace">
            <Select name="marketplace" className="text-xs sm:text-sm">
              <option value="">All sources</option>
              {MARKETPLACES.map((source) => (
                <option key={source}>{source}</option>
              ))}
            </Select>
          </FieldLabel>
          <FieldLabel label="From date (UTC)">
            <Input type="date" name="start" className="text-xs sm:text-sm" />
          </FieldLabel>
          <FieldLabel label="To date (UTC)">
            <Input type="date" name="end" className="text-xs sm:text-sm" />
          </FieldLabel>
          <button type="submit" className={buttonStyles({ variant: "secondary", size: "md" })}>
            Apply filters
          </button>
        </form>
      </Card>

      {error && <Alert tone="negative">{error}</Alert>}
      {notice && <Alert tone="positive">{notice}</Alert>}
      {!page && !error && <PanelSkeleton label="Loading saved reports…" lines={4} />}

      {page?.entries.length === 0 && (
        <EmptyState
          icon={<Clock className="h-6 w-6" aria-hidden="true" />}
          title={hasFilters ? "No matching reports" : "No saved reports yet"}
          description={
            hasFilters
              ? "No analyses match these filters."
              : "Run a URL, CSV, or manual review analysis to save reports to your private history."
          }
          actions={
            !hasFilters && (
              <Link className={buttonStyles({ variant: "primary", size: "md" })} href="/analyze">
                Analyze reviews
              </Link>
            )
          }
        />
      )}

      {visible.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-foreground">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                disabled={working || !canSelectPage}
                onChange={() =>
                  setSelection(
                    allVisibleSelected
                      ? selection.filter((id) => !visible.includes(id))
                      : [...selection, ...visibleAdditions],
                  )
                }
                className="h-4 w-4 rounded border-border accent-accent"
              />
              <span>Select this page</span>
            </label>
            <span className="tabular-nums text-muted-foreground">{selection.length} selected</span>
          </div>
          {!!selection.length && (
            <button
              type="button"
              className={buttonStyles({ variant: "danger", size: "sm" })}
              disabled={working}
              onClick={() => setTarget(selection)}
            >
              Delete selected
            </button>
          )}
        </div>
      )}

      {page && page.entries.length > 0 && (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-border">
            {page.entries.map((entry) => {
              const checked = selection.includes(entry.id);
              return (
                <li
                  key={entry.id}
                  className="flex flex-col gap-3 px-4 py-3.5 transition-ui hover:bg-elevated/40 md:flex-row md:items-center"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      aria-label={`Select ${entry.productName}`}
                      disabled={working || (!checked && selection.length === MAX_SELECTED)}
                      onChange={() =>
                        setSelection(checked ? selection.filter((id) => id !== entry.id) : [...selection, entry.id])
                      }
                      className="mt-1 h-4 w-4 shrink-0 rounded border-border accent-accent"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="break-words text-sm font-semibold text-foreground">{entry.productName}</p>
                        <Badge tone={scoreTone(entry.trustScore)}>
                          <span className="tabular-nums">
                            {entry.trustScore === null ? "Score unavailable" : `${entry.trustScore.toFixed(1)}/100`}
                          </span>
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                        <span>{entry.marketplace || entry.inputSource}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{entry.totalReviews} reviews</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Source: {entry.analysisSource === "browser_extension" ? "Browser Extension" : "Website"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <time dateTime={entry.analysisDate} className="tabular-nums">
                          {new Date(entry.analysisDate).toLocaleString()}
                        </time>
                      </div>
                      <p className="sr-only">
                        Experimental trust score{" "}
                        {entry.trustScore === null ? "unavailable" : `${entry.trustScore.toFixed(1)}/100`}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-7 md:pl-0">
                    <button
                      type="button"
                      disabled={working}
                      className={buttonStyles({ variant: "primary", size: "sm" })}
                      onClick={() => void open(entry.id)}
                    >
                      Open report
                    </button>
                    <Link
                      className={buttonStyles({ variant: "secondary", size: "sm" })}
                      href={{ pathname: "/compare", query: { left: entry.id } }}
                      aria-label={`Compare ${entry.productName}`}
                    >
                      Compare
                    </Link>
                    <button
                      type="button"
                      disabled={working}
                      className={buttonStyles({ variant: "secondary", size: "sm" })}
                      aria-label={`Download PDF for ${entry.productName}`}
                      onClick={() => void download(entry.id, "pdf")}
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      disabled={working}
                      className={buttonStyles({ variant: "secondary", size: "sm" })}
                      aria-label={`Download CSV for ${entry.productName}`}
                      onClick={() => void download(entry.id, "csv")}
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      disabled={working}
                      className={buttonStyles({ variant: "danger", size: "sm" })}
                      aria-label={`Delete ${entry.productName}`}
                      onClick={() => setTarget([entry.id])}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {page && (offset > 0 || page.nextOffset !== null) && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={buttonStyles({ variant: "secondary", size: "sm" })}
            disabled={offset === 0}
            onClick={() => move(offset - PAGE_SIZE)}
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Previous</span>
          </button>
          <button
            type="button"
            className={buttonStyles({ variant: "secondary", size: "sm" })}
            disabled={page.nextOffset === null}
            onClick={() => page.nextOffset !== null && move(page.nextOffset)}
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {target && (
        <ConfirmDialog
          title={clearAll ? "Clear all history?" : deletingOne ? "Delete this analysis?" : `Delete ${target.length} analyses?`}
          description={
            clearAll
              ? "Permanently remove all saved analyses and review text in your account, including results outside the current filters."
              : "Permanently remove the selected saved analyses and their review text."
          }
          action={clearAll ? "Clear all history" : "Delete"}
          pending={working}
          destructive
          onClose={() => setTarget(null)}
          onConfirm={() => void remove()}
        />
      )}
    </div>
  );
}
