"use client";

import { useEffect, useState } from "react";
import { request } from "@/lib/api";

interface ArchiveProduct {
  asin: string;
  name: string;
  url: string;
  reviewCount: number;
  reviewDateFrom: string;
  reviewDateThrough: string;
}

interface CatalogPage {
  entries: ArchiveProduct[];
  supportedProducts: number;
  usableReviews: number;
  matchedProducts: number;
  previousOffset: number | null;
  nextOffset: number | null;
  collectionPeriod: string;
  sampleLimit: number;
  sourceName: string;
}

export function ArchiveCatalog({ onSelect, disabled }: { onSelect: (url: string) => void; disabled: boolean }) {
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState<CatalogPage>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const query = new URLSearchParams({ search: search.trim(), offset: String(offset) });
        const response = await request(`archive/products?${query}`, { signal: controller.signal });
        const catalog: CatalogPage = await response.json();
        if (!cancelled) setPage(catalog);
      } catch (failure) {
        if (!cancelled) setError(failure instanceof Error ? failure.message : "The archive catalog could not be loaded.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, search ? 250 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search, offset, retry]);

  function loadPage(next: number) {
    setOffset(next);
    setError("");
    setLoading(true);
    setCopyStatus("");
  }

  async function copyUrl(product: ArchiveProduct) {
    try {
      await navigator.clipboard.writeText(product.url);
      setCopyStatus(`Copied the URL for ${product.asin}.`);
    } catch {
      setCopyStatus("Clipboard access is unavailable. Use Select URL or copy the displayed link.");
    }
  }

  function onSearch(value: string) {
    setSearch(value);
    loadPage(0);
  }

  return (
    <section aria-labelledby="archive-catalog-heading" className="mt-6 space-y-4 rounded-lg border border-border bg-card p-4 sm:p-6">
      <div className="space-y-1">
        <h2 id="archive-catalog-heading" className="font-semibold">Supported Amazon.com products</h2>
        <p className="text-sm text-muted-foreground">
          Historical research archive. Catalog availability refers to archived reviews, and listings may have changed.
        </p>
        {page && <p className="text-sm text-muted-foreground">
          {page.sourceName} · {page.collectionPeriod} · {page.supportedProducts.toLocaleString()} products ·{" "}
          {page.usableReviews.toLocaleString()} usable archived reviews. Each analysis uses up to {page.sampleLimit}.
        </p>}
      </div>
      <label className="block max-w-xl text-sm font-medium">
        Search archive by product name, ASIN or URL
        <input type="search" maxLength={2048} value={search} onChange={(event) => onSearch(event.target.value)}
          placeholder="Try Revlon or B01LSUQSB0"
          className="mt-1 block w-full rounded-md border border-border bg-background px-3 py-2 text-foreground" />
      </label>
      <p className="sr-only" role="status">{copyStatus}</p>
      {loading ? <p role="status" className="text-sm text-muted-foreground">Loading the local archive catalog…</p>
        : error ? <div className="space-y-2">
          <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
          <button type="button" onClick={() => { loadPage(offset); setRetry(retry + 1); }}
            className="text-sm font-semibold text-primary underline">Retry catalog</button>
        </div>
        : page?.entries.length ? <>
          <p className="text-sm text-muted-foreground">
            {page.matchedProducts.toLocaleString()} matching products · Showing {offset + 1}–{offset + page.entries.length}
          </p>
          <ul className="divide-y divide-border">
            {page.entries.map((product) => (
              <li key={product.asin} className="flex flex-col gap-2 py-3 sm:flex-row sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <p className="break-words text-sm font-semibold">{product.name}</p>
                  <p className="break-all text-xs text-muted-foreground">{product.url}</p>
                  <p className="text-xs text-muted-foreground">
                    {product.reviewCount.toLocaleString()} usable reviews · Posted {product.reviewDateFrom} to {product.reviewDateThrough}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-start gap-2">
                  <button type="button" onClick={() => void copyUrl(product)} aria-label={`Copy URL for ${product.asin}`}
                    className="rounded-md border border-border px-3 py-2 text-xs font-semibold hover:bg-muted">Copy URL</button>
                  <button type="button" onClick={() => onSelect(product.url)} disabled={disabled}
                    aria-label={`Select URL for ${product.asin}`}
                    className="rounded-md border border-border px-3 py-2 text-xs font-semibold text-primary hover:bg-muted disabled:opacity-50">Select URL</button>
                </div>
              </li>
            ))}
          </ul>
          {(page.previousOffset !== null || page.nextOffset !== null) && <nav aria-label="Archive catalog pages" className="flex gap-3">
            {page.previousOffset !== null && <button type="button" onClick={() => loadPage(page.previousOffset ?? offset)}
              className="rounded-md border border-border px-3 py-2 text-sm">Previous</button>}
            {page.nextOffset !== null && <button type="button" onClick={() => loadPage(page.nextOffset ?? offset)}
              className="rounded-md border border-border px-3 py-2 text-sm">Next</button>}
          </nav>}
        </> : <p className="text-sm text-muted-foreground">No historical products match this search.</p>}
    </section>
  );
}
