import type { AnalysisResult, AnalyzedReview, ModelEvidence, ScreeningPolicy } from "@/types/analysis";
import type { Review } from "@/types/review";

export type AnalysisInput =
  | { kind: "manual"; reviews: Review[]; allowExternalTranslation?: boolean }
  | { kind: "csv"; file: File; allowExternalTranslation?: boolean }
  | { kind: "url"; url: string; file?: File }
  | { kind: "live-url"; url: string }
  | { kind: "historical-url"; url: string }
  | { kind: "archive-url"; url: string }
  | { kind: "demo" };

type ApiReview = AnalyzedReview & { mlScore: number; heuristicScore: number; modelEvidence: ModelEvidence[] };

type ApiAnalysisResult = Omit<AnalysisResult,
  "productId" | "provenance" | "analyzedReviews" | "topSuspiciousReviews" | "reliabilityStatus" |
  "topPositiveTopics" | "topNegativeTopics" | "likelyGenuineCount" | "likelyGenuinePct" |
  "uncertainCount" | "uncertainPct" | "suspiciousCount" | "suspiciousPct" | "sentimentDistribution" |
  "patterns" | "reviews"
> & {
  id: string;
  productId: string | null;
  provenance: string | null;
  modelName: string;
  datasetDigest: string;
  scoringVersion: string;
  analyzedReviews: ApiReview[];
};

export interface HistoryPage {
  entries: (Pick<AnalysisResult,
    "analysisDate" | "productName" | "marketplace" | "inputSource" | "analysisSource" | "trustScore" | "totalReviews"
  > & { id: string })[];
  nextOffset: number | null;
}

export interface HistoryFilters {
  search?: string;
  marketplace?: string;
  start?: string;
  end?: string;
}

export interface Metrics {
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  confusionMatrix: [[number, number], [number, number]];
  averagePrecision?: number;
  brier?: number;
}

interface ScreeningPoint {
  threshold: number;
  metrics: Metrics;
}

interface ScreeningMethod extends ScreeningPoint {
  method: string;
  name: string;
}

export interface ScreeningStudy {
  validation: { reviews: number };
  selectionRule: string;
  precisionFloor: number;
  selected: ScreeningMethod;
  methods: ScreeningMethod[];
  legacyAt70: Metrics;
  mlTradeoff: ScreeningPoint[];
  external?: ScreeningPoint & {
    dataset: string;
    source: string;
    scope: string;
    reviews: number;
    positiveLabel: string;
    referenceMlAt50: Metrics;
  };
}

export type EvaluationStudy = "active" | "ott" | "amazon";

export interface Evaluation {
  study?: "amazon";
  availableStudies?: Exclude<EvaluationStudy, "active">[];
  activeScreening?: ScreeningPolicy;
  screeningStudy?: ScreeningStudy | null;
  dataset: string;
  datasetSource?: string;
  datasetDigest: string;
  selectedModel: string;
  labelOrder: [string, string];
  positiveLabel: string;
  seed: number;
  sklearnVersion: string;
  removedRows: number;
  splits: Record<"train" | "validation" | "test", {
    reviews: number;
    hotels?: string[];
    productCount?: number;
    reviewerCount?: number;
  }>;
  models: { name: string; validation: Metrics; test: Metrics }[];
  recommendedForDeployment?: boolean;
  ottOnAmazonValidation?: Metrics;
  crossDomain?: {
    trainDomain: string;
    testDomain: string;
    model: string;
    positiveLabel: string;
    reviews: number;
    metrics: Metrics;
  }[];
  hybrid?: {
    status: string;
    reviews: number;
    contextReviews: number;
    batches: number;
    threshold: number;
    methods: { name: string; metrics: Metrics }[];
    hybridAt50: Metrics;
    limitations: string;
  };
}

export function mapAnalysis(result: ApiAnalysisResult): AnalysisResult {
  const { classificationCounts: counts, analyzedReviews: reviews } = result;
  return {
    ...result,
    productId: result.productId ?? undefined,
    provenance: result.provenance ?? undefined,
    reliabilityStatus: result.trustStatus,
    topPositiveTopics: result.positiveTopics,
    topNegativeTopics: result.negativeTopics,
    topSuspiciousReviews: reviews.filter((review) => review.classification === "Suspicious")
      .sort((left, right) => right.suspicionScore - left.suspicionScore).slice(0, 5),
    likelyGenuineCount: counts.likelyGenuine,
    likelyGenuinePct: counts.likelyGenuinePct,
    uncertainCount: counts.uncertain,
    uncertainPct: counts.uncertainPct,
    suspiciousCount: counts.suspicious,
    suspiciousPct: counts.suspiciousPct,
    sentimentDistribution: result.sentimentCounts,
    patterns: result.suspiciousPatternCounts,
    reviews,
  };
}

export const SESSION_EXPIRED = "reviewtrust:session-expired";

class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function requestFailureMessage(status: number) {
  if (status === 401) return "Sign in to continue.";
  if (status === 429) return "Too many requests. Wait a moment and try again.";
  if (status === 504) return "ReviewTrust took too long to respond. Try again shortly.";
  if (status >= 500) return "ReviewTrust is temporarily unavailable. Try again shortly.";
  return "ReviewTrust could not complete this request. Check your input and try again.";
}

export async function request(path: string, init?: RequestInit, privateRequest = true) {
  let response: Response;
  try {
    response = await fetch(`/api/reviewtrust/${path}`, { ...init, credentials: "same-origin", cache: "no-store" });
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new Error("Could not reach ReviewTrust. Check your connection and try again.");
  }
  if (!response.ok) {
    if (response.status === 401 && privateRequest) window.dispatchEvent(new Event(SESSION_EXPIRED));
    const payload = await response.json().catch(() => null);
    const message = typeof payload?.detail === "string" ? payload.detail : requestFailureMessage(response.status);
    throw new RequestError(response.status, message);
  }
  return response;
}

interface ProcessingProgress {
  stage: "validating" | "archive-lookup" | "detecting" | "translating" | "screening-model" | "saving" | "saved" | "cancelled";
}

export interface RetrievalProgress {
  id: string;
  stage: "queued" | "starting" | "running" | "retrieving" | "cached" | "screening" | "complete" | "failed" | "cancelled" | ProcessingProgress["stage"];
  marketplace: string;
  productId: string;
  reviewLimit: number;
  retrievedCount?: number;
  provider?: string;
  providerStatus?: string;
  analysisId?: string;
  detail?: string;
  errorStatus?: number;
  reconciliationRequired?: boolean;
}

export type AnalysisProgress = RetrievalProgress | ProcessingProgress;

export function retrievalMessage(progress: AnalysisProgress) {
  switch (progress.stage) {
    case "queued": return `Request queued for ${progress.marketplace}.`;
    case "starting": return `Preparing the retrieval request with ${progress.provider ?? "the review provider"}.`;
    case "running": return `${progress.provider ?? "The review provider"} is retrieving the review sample.`;
    case "retrieving": return "Reading the provider’s review sample.";
    case "cached": return `Loaded ${progress.retrievedCount} reviews from a recent authorized retrieval.`;
    case "screening": return `Screening ${progress.retrievedCount} usable reviews and saving the result.`;
    case "validating": return "Checking the review input.";
    case "archive-lookup": return "Finding historical reviews for this exact product.";
    case "detecting": return "Detecting review languages.";
    case "translating": return "Translating eligible reviews into English before screening.";
    case "screening-model": return "Running the English screening model and calculating review indicators.";
    case "saving": return "Saving the analysis to your history.";
    case "saved": return "Analysis saved.";
    case "complete": return "Review retrieval and screening completed.";
    case "cancelled": return ("detail" in progress && progress.detail) || "This analysis was cancelled.";
    case "failed": {
      if (progress.reconciliationRequired) {
        return "The previous retrieval may still be running. Check History later before submitting this product again.";
      }
      if (progress.errorStatus === 404) return "No readable reviews were available for this product.";
      if (progress.errorStatus === 422) return "The review provider could not access this product’s reviews. Try a different product link.";
      if (progress.errorStatus === 429) return "Live retrieval has reached a usage limit. Try again later.";
      if (progress.errorStatus === 504) return "The review provider took too long. Check History before trying again.";
      return "The review provider could not return a usable sample. Try a different product link, or use Manual Reviews or CSV Upload.";
    }
  }
}

async function submitLiveUrl(url: string, onProgress?: (progress: RetrievalProgress) => void, signal?: AbortSignal) {
  const form = new FormData();
  form.append("url", url);
  let start: Response;
  try {
    start = await request("analyze/url/live", { method: "POST", body: form, signal });
  } catch (error) {
    if (error instanceof RequestError) {
      if (error.status === 429) throw new Error("Live retrieval has reached a usage limit. Try again later.");
      if (error.status === 503) throw new Error("Live retrieval is unavailable for this marketplace right now. Try Manual Reviews or CSV Upload.");
    }
    throw error;
  }
  let job = await start.json() as RetrievalProgress;
  const deadline = Date.now() + 7 * 60 * 1000;

  for (;;) {
    onProgress?.(job);
    if (job.stage === "complete" && job.analysisId) return getAnalysis(job.analysisId, signal);
    if (job.stage === "failed" || job.stage === "cancelled") throw new Error(retrievalMessage(job));
    if (Date.now() > deadline) {
      throw new Error("Retrieval is taking longer than expected. Check History before trying again.");
    }
    await new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
        return;
      }
      const onAbort = () => {
        window.clearTimeout(handle);
        reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
      };
      const handle = window.setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, 1500);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
    const response = await request(`marketplace/jobs/${encodeURIComponent(job.id)}`, { signal });
    job = await response.json() as RetrievalProgress;
  }
}

export async function submitAnalysis(input: AnalysisInput, onProgress?: (progress: AnalysisProgress) => void, signal?: AbortSignal) {
  if (input.kind === "live-url") return submitLiveUrl(input.url, onProgress, signal);
  const init: RequestInit = { method: "POST", signal };
  if (input.kind === "manual") {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify({ allowExternalTranslation: input.allowExternalTranslation ?? false, reviews: input.reviews.map((review) => ({
      ...review, review_date: review.review_date || undefined, reviewer_id: review.reviewer_id?.trim() || undefined,
    })) });
  } else if (input.kind === "csv" || "url" in input) {
    const form = new FormData();
    if (input.kind !== "csv") form.append("url", input.url);
    if (input.kind === "csv" && input.allowExternalTranslation) form.append("allowExternalTranslation", "true");
    if ("file" in input && input.file) form.append("file", input.file);
    init.body = form;
  }
  const stage = new AbortController();
  const stopStage = () => stage.abort();
  signal?.addEventListener("abort", stopStage, { once: true });
  let timer: number | undefined;
  if (onProgress && typeof crypto.randomUUID === "function") {
    const id = crypto.randomUUID().replaceAll("-", "");
    const headers = new Headers(init.headers);
    headers.set("X-ReviewTrust-Progress", id);
    init.headers = headers;
    onProgress({ stage: "validating" });
    const poll = async () => {
      try {
        const response = await request(`analysis-progress/${id}`, { signal: stage.signal });
        const progress = await response.json() as ProcessingProgress;
        if (!stage.signal.aborted) onProgress(progress);
      } catch {
        // Progress is supplementary. The submission response carries errors and results.
      } finally {
        if (!stage.signal.aborted) timer = window.setTimeout(poll, 1200);
      }
    };
    timer = window.setTimeout(poll, 700);
  }
  try {
    const paths = { "archive-url": "analyze/url/archive", "historical-url": "analyze/url/historical" };
    const path = input.kind === "archive-url" || input.kind === "historical-url" ? paths[input.kind] : `analyze/${input.kind}`;
    const response = await request(path, init);
    return mapAnalysis(await response.json() as ApiAnalysisResult);
  } finally {
    signal?.removeEventListener("abort", stopStage);
    stage.abort();
    window.clearTimeout(timer);
  }
}

export async function getAnalysis(id: string, signal?: AbortSignal) {
  return mapAnalysis(await (await request(`analyses/${encodeURIComponent(id)}`, { signal })).json() as ApiAnalysisResult);
}

export async function getHistory(offset: number, filters: HistoryFilters, signal?: AbortSignal): Promise<HistoryPage> {
  const query = new URLSearchParams({ offset: String(offset) });
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  return (await request(`analyses?${query}`, { signal })).json();
}

export async function deleteHistory(target: "all" | string[]): Promise<{ deleted: number }> {
  if (target === "all") return (await request("analyses", { method: "DELETE" })).json();
  if (target.length === 1) {
    return (await request(`analyses/${encodeURIComponent(target[0])}`, { method: "DELETE" })).json();
  }
  return (await request("analyses/delete", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: target }),
  })).json();
}

export async function getEvaluation(study: EvaluationStudy, signal?: AbortSignal): Promise<Evaluation> {
  return (await request(`evaluation?study=${study}`, { signal }, false)).json();
}

export async function downloadReport(id: string, format: "csv" | "pdf") {
  const response = await request(`analyses/${encodeURIComponent(id)}/report/${format}`);
  await saveDownload(response, `reviewtrust-${id}.${format}`);
}

export async function saveDownload(response: Response, filename: string) {
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "ReviewTrust could not complete the request.";
}
