"use client";

import { useEffect, useState } from "react";
import { Archive, ChevronLeft, ChevronRight, Copy, Search } from "lucide-react";
import { request } from "@/lib/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { buttonStyles } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { PanelSkeleton } from "@/components/ui/Skeleton";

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
    <Card className="mt-6">
      <section aria-labelledby="archive-catalog-heading">
        <CardHeader>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Archive className="h-4 w-4 text-primary-text" aria-hidden="true" />
              <CardTitle id="archive-catalog-heading">Supported Amazon.com products</CardTitle>
            </div>
            <CardDescription>
              Historical research archive. Catalog availability refers to archived reviews, and listings may have changed.
            </CardDescription>
            {page && (
              <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                {page.sourceName} · {page.collectionPeriod} · {page.supportedProducts.toLocaleString()} products ·{" "}
                {page.usableReviews.toLocaleString()} usable archived reviews · up to {page.sampleLimit} per run
              </p>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <label className="block max-w-xl space-y-1.5 text-xs font-medium text-foreground">
            <span>Search archive by product name, ASIN or URL</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <Input
                type="search"
                maxLength={2048}
                value={search}
                onChange={(event) => onSearch(event.target.value)}
                placeholder="Try Revlon or B01LSUQSB0…"
                className="pl-9"
              />
            </div>
          </label>

          <p className="sr-only" role="status">{copyStatus}</p>

          {loading ? (
            <PanelSkeleton label="Loading the local archive catalog…" lines={4} />
          ) : error ? (
            <div className="space-y-3">
              <Alert tone="negative">{error}</Alert>
              <button
                type="button"
                onClick={() => {
                  loadPage(offset);
                  setRetry(retry + 1);
                }}
                className={buttonStyles({ variant: "secondary", size: "sm" })}
              >
                Retry catalog
              </button>
            </div>
          ) : page?.entries.length ? (
            <>
              <p className="text-xs font-medium tabular-nums text-muted-foreground">
                {page.matchedProducts.toLocaleString()} matching products · Showing {offset + 1}–{offset + page.entries.length}
              </p>
              <ul className="divide-y divide-border rounded-lg border border-border bg-background/40">
                {page.entries.map((product) => (
                  <li key={product.asin} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-0.5">
                      <p className="break-words text-sm font-medium text-foreground">{product.name}</p>
                      <p className="break-all font-mono text-[11px] text-muted-foreground">{product.url}</p>
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {product.reviewCount.toLocaleString()} usable reviews · Posted {product.reviewDateFrom} to {product.reviewDateThrough}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void copyUrl(product)}
                        aria-label={`Copy URL for ${product.asin}`}
                        className={buttonStyles({ variant: "secondary", size: "sm" })}
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copy URL</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelect(product.url)}
                        disabled={disabled}
                        aria-label={`Select URL for ${product.asin}`}
                        className={buttonStyles({ variant: "primary", size: "sm" })}
                      >
                        Select URL
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              {(page.previousOffset !== null || page.nextOffset !== null) && (
                <nav aria-label="Archive catalog pages" className="flex items-center gap-2">
                  {page.previousOffset !== null && (
                    <button
                      type="button"
                      onClick={() => loadPage(page.previousOffset ?? offset)}
                      className={buttonStyles({ variant: "secondary", size: "sm" })}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Previous</span>
                    </button>
                  )}
                  {page.nextOffset !== null && (
                    <button
                      type="button"
                      onClick={() => loadPage(page.nextOffset ?? offset)}
                      className={buttonStyles({ variant: "secondary", size: "sm" })}
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </nav>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No historical products match this search.</p>
          )}
        </CardContent>
      </section>
    </Card>
  );
}
