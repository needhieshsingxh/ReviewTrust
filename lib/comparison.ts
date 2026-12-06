import { request, saveDownload, type AnalysisInput } from "@/lib/api";
import type { AnalysisResult, ReviewAcquisition, ReviewArchive } from "@/types/analysis";

export type ComparisonEntry = Pick<AnalysisResult,
  "productName" | "productId" | "marketplace" | "inputSource" | "analysisSource" | "isDemoDataset" | "provenance" |
  "analysisDate" | "modelName" | "modelDataset" | "datasetDigest" | "scoringVersion" | "screening" |
  "totalReviews" | "trustScore" | "originalRating" | "adjustedRating" | "languageCoverage"
> & {
  id: string;
  reviewArchive?: ReviewArchive;
  reviewAcquisition?: Pick<ReviewAcquisition, "sourceName" | "productUrl" | "retrievedAt" | "acquisitionMode" | "providerFinishedAt" |
    "listingReviewCount" | "listingImageUrl" | "sampleScope" | "partial">;
  classificationCounts?: Pick<AnalysisResult["classificationCounts"], "suspicious">;
  sentimentCounts?: AnalysisResult["sentimentCounts"];
  suspiciousPatternCounts?: AnalysisResult["suspiciousPatternCounts"];
  positiveTopics?: AnalysisResult["positiveTopics"];
  negativeTopics?: AnalysisResult["negativeTopics"];
};

interface ComparisonOptions {
  entries: ComparisonEntry[];
  included: ComparisonEntry[];
  nextOffset: number | null;
}

export const comparisonId = (value: string | null) => value && /^[a-f0-9]{32}$/.test(value) ? value : "";

export async function getComparisonOptions(offset: number, include: string[], signal?: AbortSignal): Promise<ComparisonOptions> {
  const query = new URLSearchParams({ offset: String(offset) });
  for (const id of include) query.append("include", id);
  return (await request(`analyses/comparison/options?${query}`, { signal })).json();
}

export async function downloadComparison(left: string, right: string, format: "pdf" | "csv") {
  const query = new URLSearchParams({ left, right, format_name: format });
  await saveDownload(await request(`analyses/comparison/report?${query}`), `reviewtrust-comparison.${format}`);
}

export function sourceKind(item: ComparisonEntry) {
  if (item.reviewArchive) return "Historical archive";
  if (item.reviewAcquisition?.acquisitionMode === "completed-run") return "Completed Apify run";
  if (item.reviewAcquisition) return "Marketplace retrieval";
  return item.isDemoDataset ? "Demonstration" : item.inputSource || "Unknown";
}

export const interpretation = "These experimental indicators describe the reviewed samples. Product quality requires separate evidence.";

// Keep the validation and report messages aligned with backend/comparison.py.
export function comparisonNotes(a: ComparisonEntry, b: ComparisonEntry) {
  const warnings = [];
  if (!a.modelName || !a.datasetDigest || a.modelName !== b.modelName || a.datasetDigest !== b.datasetDigest) {
    warnings.push("The model versions differ or could not be confirmed.");
  }
  if (!a.scoringVersion || a.scoringVersion !== b.scoringVersion || a.screening?.method !== b.screening?.method ||
      a.screening?.threshold !== b.screening?.threshold) {
    warnings.push("The scoring methods or screening cutoffs differ or could not be confirmed.");
  }
  const sourceKey = (item: ComparisonEntry) =>
    item.reviewArchive?.datasetChecksum || item.reviewAcquisition?.sourceName || item.provenance || undefined;
  if ((a.reviewArchive && b.reviewAcquisition) || (b.reviewArchive && a.reviewAcquisition)) {
    warnings.push("This comparison pairs historical reviews with a marketplace retrieval from a different collection period.");
  } else if (sourceKind(a) !== sourceKind(b) || sourceKey(a) !== sourceKey(b)) {
    warnings.push("The review sources differ. Their collection methods or time periods may differ.");
  }
  const firstCoverage = a.languageCoverage;
  const secondCoverage = b.languageCoverage;
  if (firstCoverage?.received && secondCoverage?.received &&
      (["unassessed", "translated"] as const).some((key) =>
        Math.abs(firstCoverage[key] / firstCoverage.received - secondCoverage[key] / secondCoverage.received) >= 0.25)) {
    warnings.push("Translation or assessment coverage differs by at least 25 percentage points.");
  }

  const small = Math.min(a.totalReviews, b.totalReviews);
  const large = Math.max(a.totalReviews, b.totalReviews);
  if (!small) {
    warnings.push("At least one analysis has no available review sample.");
  } else if (large >= 2 * small && large - small >= 20) {
    warnings.push("Sample coverage differs substantially. One analysis includes at least twice as many reviews.");
  } else if (a.reviewArchive?.datasetChecksum && a.reviewArchive.datasetChecksum === b.reviewArchive?.datasetChecksum &&
             a.reviewArchive.archivedReviewCount > 0 && b.reviewArchive.archivedReviewCount > 0) {
    const first = a.totalReviews / a.reviewArchive.archivedReviewCount;
    const second = b.totalReviews / b.reviewArchive.archivedReviewCount;
    if (Math.max(first, second) >= 2 * Math.min(first, second) && Math.abs(first - second) >= 0.25) {
      warnings.push("Sample coverage differs substantially as a share of the usable reviews in the archive.");
    }
  }
  if (a.productId && a.productId === b.productId && a.marketplace === b.marketplace) {
    warnings.push("Both analyses share a marketplace product identifier. They may describe the same listing.");
  }
  const firstCount = a.classificationCounts?.suspicious;
  const secondCount = b.classificationCounts?.suspicious;
  let insight = "A flagged review count is unavailable for at least one sample.";
  if (small && firstCount != null && secondCount != null) {
    insight = `The screening flagged ${firstCount} of ${a.totalReviews} reviews for Product A and ${secondCount} of ${b.totalReviews} for Product B.`;
    const difference = 100 * (firstCount / a.totalReviews - secondCount / b.totalReviews);
    if (!warnings.length && Math.abs(difference) >= 0.05) {
      const higher = difference > 0 ? "A" : "B";
      insight += ` Product ${higher} had a ${Math.abs(difference).toFixed(1)} percentage point higher flagged share in these samples.`;
    }
  }
  return { insight, warnings };
}

type ProductUrlInput = Extract<AnalysisInput, { url: string }>;

export function comparisonUrl(raw: string, snapshot: boolean, local: boolean): { input: ProductUrlInput; key: string } {
  const url = raw.trim();
  const message = "Enter a full HTTPS link to a supported product.";
  if (url.length > 2048 || /[\x00-\x20\x7f\\]/.test(url) || !/^https:\/\/(?:www\.)?[a-z0-9.]+\//i.test(url)) throw new Error(message);
  const parsed = new URL(url);
  const host = parsed.hostname.replace(/^www\./, "");
  if (/^amazon\.(?:in|com|co\.uk|ca|com\.au|de|fr|it|es|co\.jp)$/.test(host)) {
    const asin = parsed.pathname.match(/^\/(?:[A-Za-z0-9._%~-]+\/)?(?:dp|gp\/product|gp\/aw\/d|product-reviews)\/([A-Za-z0-9]{10})(?:\/[^/]+)*\/?$/)?.[1];
    if (!asin) throw new Error("Use an Amazon product URL containing /dp/ and a 10-character ASIN.");
    const key = `${host}:${asin.toUpperCase()}`;
    if (snapshot) return { input: { kind: "url", url }, key };
    if (local && host === "amazon.com") return { input: { kind: "archive-url", url }, key };
    if (host === "amazon.in") return { input: { kind: "live-url", url }, key };
    throw new Error("Automatic Amazon analysis supports Amazon India and the local Amazon.com research archive. Use a configured snapshot or saved analysis for other listings.");
  }
  if (host === "flipkart.com") {
    const item = parsed.pathname.match(/^\/(?:[A-Za-z0-9._%~-]+\/)?(?:p|product-reviews)\/(itm[a-zA-Z0-9]{5,29})\/?$/)?.[1];
    const pids = parsed.searchParams.getAll("pid");
    if (!item || pids.length > 1 || (pids.length && !/^[a-zA-Z0-9]{8,32}$/.test(pids[0]))) {
      throw new Error("Use a Flipkart product URL containing /p/itm… and optionally one valid pid.");
    }
    return { input: { kind: snapshot ? "url" : "live-url", url }, key: `${host}:${pids[0]?.toUpperCase() || item.toUpperCase()}` };
  }
  if (host === "myntra.com" || host === "aliexpress.com" || host === "m.aliexpress.com") {
    const myntra = host === "myntra.com";
    const id = parsed.pathname.match(myntra
      ? /^\/(?:[A-Za-z0-9._%~-]+\/){1,6}([0-9]{4,12})\/buy\/?$/
      : /^\/item\/([0-9]{8,20})\.html\/?$/)?.[1];
    if (!id) throw new Error(myntra ? "Use a Myntra product URL ending in /<style-id>/buy."
      : "Use an AliExpress product URL containing /item/<product-id>.html.");
    return { input: { kind: snapshot ? "url" : "live-url", url }, key: `${myntra ? "myntra.com" : "aliexpress.com"}:${id}` };
  }
  if (!snapshot && ((host === "amzn.in" && /^\/d\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)) ||
      (["amzn.to", "walmrt.us"].includes(host) && /^\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)) ||
      (host === "dl.flipkart.com" && /^\/s\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)) ||
      (host === "s.click.aliexpress.com" && /^\/e\/_[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)))) {
    return { input: { kind: "live-url", url }, key: `${host}:${parsed.pathname.replace(/\/$/, "")}` };
  }
  const paths: Record<string, [RegExp, string?]> = {
    "walmart.com": [/^\/ip\/(?:[A-Za-z0-9._%~-]+\/)?([0-9]{1,20})\/?$/],
    "target.com": [/^\/p\/(?:[A-Za-z0-9._%~-]+\/)?-\/A-([0-9]{4,12})\/?$/, "preselect"],
    "wayfair.com": [/^\/(?:[A-Za-z0-9_-]+\/)+pdp\/[A-Za-z0-9._%~-]+-([A-Za-z]{1,6}[0-9]{4,15})\.html\/?$/, "piid"],
    "meesho.com": [/^\/[A-Za-z0-9._%~-]+\/p\/([A-Za-z0-9]{4,16})\/?$/],
    "nykaa.com": [/^\/(?:[A-Za-z0-9._%~-]+\/)?p\/([0-9]{4,16})\/?$/, "skuId"],
  };
  const path = Object.hasOwn(paths, host) ? paths[host] : undefined;
  if (path) {
    const [pattern, variantParam] = path;
    const id = parsed.pathname.match(pattern)?.[1];
    const variants = variantParam ? parsed.searchParams.getAll(variantParam) : [];
    if (!id || variants.length > 1 || (variants.length && !/^[0-9]{1,20}$/.test(variants[0]))) throw new Error(message);
    if (host === "target.com" && variants.length && !/^[0-9]{4,12}$/.test(variants[0])) throw new Error(message);
    const key = host === "target.com" ? variants[0] ?? id : [id.toLowerCase(), ...variants].join(":");
    return { input: { kind: snapshot ? "url" : "live-url", url }, key: `${host}:${key}` };
  }
  throw new Error(message);
}
