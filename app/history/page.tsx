"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useAnalysis } from "@/context/AnalysisContext";
import { deleteHistory, downloadReport, errorMessage, getHistory, type HistoryFilters, type HistoryPage } from "@/lib/api";

const PAGE_SIZE = 25;
const MAX_SELECTED = 200;
const MARKETPLACES = ["Amazon", "Flipkart", "Myntra", "AliExpress", "Walmart", "Target", "Wayfair", "Meesho", "Nykaa", "Manual Input", "Uploaded CSV", "Demonstration"];
const control = "rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted disabled:opacity-50";
const filterInput = "mt-1 w-full rounded-md border border-border bg-background px-2.5 py-2 text-sm";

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
    void getHistory(offset, filters, controller.signal).then(setPage).catch((failure) => {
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
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Analysis history</h1>
          <p className="mt-1 text-sm text-muted-foreground">Reports saved to your account.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {selection.length === 2
            ? <Link className={control} href={{ pathname: "/compare", query: { left: selection[0], right: selection[1] } }}>
              Compare selected
            </Link>
            : <Link className={control} href="/compare">Compare products</Link>}
          <button type="button" onClick={() => setTarget("all")} disabled={working || !page}
            className={`${control} text-rose-700 dark:text-rose-400`}>Clear all history</button>
        </div>
      </header>
      <form onSubmit={query} className="grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_auto] lg:items-end">
        <label className="text-xs font-medium">Search by name or product ID
          <input type="search" name="search" maxLength={100} className={filterInput} />
        </label>
        <label className="text-xs font-medium">Marketplace
          <select name="marketplace" className={filterInput}>
            <option value="">All sources</option>
            {MARKETPLACES.map((source) => <option key={source}>{source}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium">From date (UTC)
          <input type="date" name="start" className={filterInput} />
        </label>
        <label className="text-xs font-medium">To date (UTC)
          <input type="date" name="end" className={filterInput} />
        </label>
        <button type="submit" className={`${control} h-9`}>Apply filters</button>
      </form>

      {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      {!page && !error && <p role="status" className="text-sm text-muted-foreground">Loading saved reports…</p>}
      {page?.entries.length === 0 && (
        <div className="rounded-lg border border-border bg-card p-5 text-sm">
          <p className="mb-3 text-muted-foreground">{hasFilters ? "No analyses match these filters." : "No saved reports yet."}</p>
          {!hasFilters && <Link className="font-semibold text-primary" href="/analyze">Analyze reviews</Link>}
        </div>
      )}
      {visible.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={allVisibleSelected} disabled={working || !canSelectPage}
              onChange={() => setSelection(allVisibleSelected ? selection.filter((id) => !visible.includes(id)) : [...selection, ...visibleAdditions])} />
            Select this page
          </label>
          <span className="text-muted-foreground">{selection.length} selected</span>
          {!!selection.length && (
            <button type="button" className={control} disabled={working} onClick={() => setTarget(selection)}>Delete selected</button>
          )}
        </div>
      )}
      {page && page.entries.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {page.entries.map((entry) => {
            const checked = selection.includes(entry.id);
            return (
              <li key={entry.id} className="flex flex-wrap items-center gap-3 p-4">
                <input type="checkbox" checked={checked} aria-label={`Select ${entry.productName}`}
                  disabled={working || (!checked && selection.length === MAX_SELECTED)}
                  onChange={() => setSelection(checked ? selection.filter((id) => id !== entry.id) : [...selection, entry.id])} />
                <div className="min-w-0 flex-1 basis-48">
                  <p className="break-words font-semibold">{entry.productName}</p>
                  <p className="text-xs text-muted-foreground">
                    {entry.marketplace || entry.inputSource} · {entry.totalReviews} reviews · <time dateTime={entry.analysisDate}>{new Date(entry.analysisDate).toLocaleString()}</time>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Source: {entry.analysisSource === "browser_extension" ? "Browser Extension" : "Website"}
                  </p>
                  <p className="text-xs text-muted-foreground">Experimental trust score {entry.trustScore === null ? "unavailable" : `${entry.trustScore.toFixed(1)}/100`}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" disabled={working} className={control} onClick={() => void open(entry.id)}>Open report</button>
                  <Link className={control} href={{ pathname: "/compare", query: { left: entry.id } }}
                    aria-label={`Compare ${entry.productName}`}>Compare</Link>
                  <button type="button" disabled={working} className={control} aria-label={`Download PDF for ${entry.productName}`}
                    onClick={() => void download(entry.id, "pdf")}>PDF</button>
                  <button type="button" disabled={working} className={control} aria-label={`Download CSV for ${entry.productName}`}
                    onClick={() => void download(entry.id, "csv")}>CSV</button>
                  <button type="button" disabled={working} className={`${control} text-rose-700 dark:text-rose-400`}
                    aria-label={`Delete ${entry.productName}`} onClick={() => setTarget([entry.id])}>Delete</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {page && (offset > 0 || page.nextOffset !== null) && (
        <div className="flex gap-3">
          <button type="button" className={control} disabled={offset === 0} onClick={() => move(offset - PAGE_SIZE)}>Previous</button>
          <button type="button" className={control} disabled={page.nextOffset === null}
            onClick={() => page.nextOffset !== null && move(page.nextOffset)}>Next</button>
        </div>
      )}
      {target && <ConfirmDialog
        title={clearAll ? "Clear all history?" : deletingOne ? "Delete this analysis?" : `Delete ${target.length} analyses?`}
        description={clearAll
          ? "Permanently remove all saved analyses and review text in your account, including results outside the current filters."
          : "Permanently remove the selected saved analyses and their review text."}
        action={clearAll ? "Clear all history" : "Delete"} pending={working} destructive
        onClose={() => setTarget(null)} onConfirm={() => void remove()} />}
    </div>
  );
}
