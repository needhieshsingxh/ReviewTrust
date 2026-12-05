"""Apify client and provider-to-review mapping for authorized marketplace feeds."""

import hashlib
import json
import logging
import os
import re
import time
import unicodedata
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from math import isfinite
from urllib.parse import urlsplit

import httpx
from pydantic import ValidationError

from .intake import normalize_marketplace_url
from .schemas import MAX_BATCH_TEXT, MAX_REVIEWS, Review

LOGGER = logging.getLogger(__name__)
API_ROOT = "https://api.apify.com/v2/"
IMAGE_HOSTS = {
    "m.media-amazon.com", "images-na.ssl-images-amazon.com", "images-eu.ssl-images-amazon.com",
    "rukminim1.flixcart.com", "rukminim2.flixcart.com", "rukminim3.flixcart.com", "rukminim4.flixcart.com",
}
AMAZON_ACTOR = "codingfrontend~amazon-reviews-scraper"
AMAZON_BUILD = "1.1.9"
PILOT_AMAZON_ACTOR = "w3crawler~amazon-reviews-scraper"
PILOT_AMAZON_ACTOR_ID = "ZwOleOagtkPhTucGV"
PILOT_AMAZON_BUILD = "0.1.16"
PILOT_REVIEW_LIMIT = 5
PILOT_BUDGET = 100_000  # $0.10 in microdollars
PILOT_OUTPUT_ALLOWANCE = 10_000  # Hold $0.01 back for provider API reads.
PILOT_RESPONSE_BYTES = 256_000
PILOT_DATASET_FIELDS = ",".join((
    "reviewId", "reviewText", "rating", "reviewDate", "reviewDateIso", "reviewDatePrecision",
    "verifiedPurchase", "helpfulVotes", "productAsin", "productTitle", "totalReviews",
    "productRatingValue", "productImageUrl", "reviewerIdentityRedacted",
))
APIFY_ID = re.compile(r"[A-Za-z0-9]{5,80}")
RUNNING = {"READY", "RUNNING", "TIMING-OUT", "ABORTING"}
MAX_RESPONSE_BYTES = 8_000_000
MICRO_USD = 1_000_000


class AcquisitionError(Exception):
    def __init__(self, status, detail, *, uncertain=False):
        super().__init__(detail)
        self.status = status
        self.detail = detail
        self.uncertain = uncertain


def env_int(name, default, low, high):
    value = int(os.environ.get(name, str(default)))
    if not low <= value <= high:
        raise ValueError(f"Set {name} between {low} and {high}.")
    return value


def env_usd(name, default):
    value = Decimal(os.environ.get(name, default))
    if not value.is_finite() or not 0 < value <= 1000 or value * MICRO_USD != int(value * MICRO_USD):
        raise ValueError(f"Set {name} to a positive USD amount, at most 1000, with up to six decimal places.")
    return int(value * MICRO_USD)


def local_pilot_enabled(origin, peer):
    return (os.environ.get("APIFY_LOCAL_PILOT", "").strip().lower() == "true"
            and urlsplit(origin).hostname in {"127.0.0.1", "::1", "localhost"}
            and peer in {"127.0.0.1", "::1"})


# Actor IDs identify the reviewed input and output contracts.
NATIVE_APIFY_ACTORS = {
    "meesho.com": "QO7hbu61KRnoghxNr",
    "nykaa.com": "p74dSzab0oNfe9hrU",
}
NATIVE_DATASET_FIELDS = (
    "type,productId,productName,productUrl,shadeId,reviewId,rating,comment,text,"
    "reviewDate,reviewedAt,helpfulCount,likeCount,isVerifiedBuyer"
)


@dataclass(frozen=True)
class ApifySettings:
    token: str = field(repr=False)
    review_limit: int
    run_budget: int
    daily_budget: int
    run_timeout: int
    cache_seconds: int
    amazon_task: str | None
    flipkart_task: str | None
    myntra_task: str | None = None
    local_pilot: bool = False
    pilot_source_basis: str = field(default="", repr=False)
    completed_run_id: str | None = field(default=None, repr=False)
    completed_asin: str | None = None
    meesho_task: str | None = None
    nykaa_task: str | None = None

    @property
    def actor_charge_limit(self):
        return self.run_budget - PILOT_OUTPUT_ALLOWANCE if self.local_pilot else self.run_budget

    @classmethod
    def from_env(cls, *, local_pilot=False):
        try:
            tasks = [os.environ.get(key, "").strip() or None for key in (
                "APIFY_AMAZON_TASK_ID", "APIFY_FLIPKART_TASK_ID", "APIFY_MYNTRA_TASK_ID",
                "APIFY_MEESHO_TASK_ID", "APIFY_NYKAA_TASK_ID",
            )]
            if any(task and not APIFY_ID.fullmatch(task) for task in tasks):
                raise ValueError("Configure licensed Apify tasks by their task ID.")
            limit = min(env_int("APIFY_REVIEW_LIMIT", 5, 1, MAX_REVIEWS), 5)
            run_budget = env_usd("APIFY_MAX_RUN_USD", "0.50")
            daily_budget = env_usd("APIFY_DAILY_BUDGET_USD", "2.00")
            timeout = env_int("APIFY_RUN_TIMEOUT_SECONDS", 160, 15, 300)
            cache_seconds = env_int("APIFY_CACHE_TTL_SECONDS", 0, 0, 86400)
            completed = os.environ.get("APIFY_LOCAL_PILOT_COMPLETED_RUN_ID", "").strip() if local_pilot else ""
            if completed and not APIFY_ID.fullmatch(completed):
                raise ValueError("Use a valid Apify completed run ID.")
            completed_asin = os.environ.get("APIFY_LOCAL_PILOT_COMPLETED_ASIN", "").strip().upper() if local_pilot else ""
            if completed_asin and (not completed or not re.fullmatch(r"[A-Z0-9]{10}", completed_asin)):
                raise ValueError("Configure a completed run ID and a matching ten-character ASIN.")
            return cls(
                token=os.environ.get("APIFY_API_TOKEN", "").strip(),
                review_limit=min(limit, PILOT_REVIEW_LIMIT) if local_pilot else limit,
                run_budget=min(run_budget, daily_budget, PILOT_BUDGET) if local_pilot else run_budget,
                daily_budget=min(daily_budget, PILOT_BUDGET) if local_pilot else daily_budget,
                run_timeout=min(timeout, 45) if local_pilot else timeout,
                cache_seconds=0 if local_pilot else cache_seconds,
                amazon_task=tasks[0],
                flipkart_task=tasks[1],
                myntra_task=tasks[2],
                local_pilot=local_pilot,
                pilot_source_basis=os.environ.get("APIFY_LOCAL_PILOT_SOURCE_BASIS", "").strip() if local_pilot else "",
                completed_run_id=completed or None,
                completed_asin=completed_asin or None,
                meesho_task=tasks[3],
                nykaa_task=tasks[4],
            )
        except (ValueError, InvalidOperation) as error:
            raise AcquisitionError(503, "Live retrieval has invalid Apify configuration. Check the backend settings.") from error


@dataclass(frozen=True)
class ProviderPlan:
    reference: str
    endpoint: str
    build: str | None
    limit: int
    actor_input: dict
    native_site: str | None = None


def choose_provider(settings, product):
    if not settings.token:
        raise AcquisitionError(503, "Live retrieval requires APIFY_API_TOKEN in the backend environment.")
    if product.site in NATIVE_APIFY_ACTORS:
        meesho = product.site == "meesho.com"
        task = settings.meesho_task if meesho else settings.nykaa_task
        if not task:
            raise AcquisitionError(503, f"{product.marketplace} review retrieval requires a configured Apify task.")
        limit = settings.review_limit
        actor_input = {"maxReviewsPerProduct": limit}
        if meesho:
            actor_input.update(productUrls=[product.url], maxItems=limit, maxConcurrency=1,
                               searchQueries=[], proxyConfiguration={"useApifyProxy": False})
        else:
            actor_input.update(startUrls=[{"url": product.url}], includeReviews=True, maxItems=1,
                               searchTerms=[], productIds=[], categories=[])
        return ProviderPlan(
            f"Apify {product.marketplace} task {task}", f"actor-tasks/{task}/runs",
            None, limit, actor_input, native_site=product.site,
        )
    if product.site not in {"amazon.in", "flipkart.com", "myntra.com"}:
        raise AcquisitionError(503, "Apify review retrieval is unavailable for this marketplace.")
    site = {"amazon.in": "amazon-in", "flipkart.com": "flipkart", "myntra.com": "myntra"}[product.site]
    if settings.local_pilot:
        if site == "flipkart":
            raise AcquisitionError(503, "No permitted public Flipkart Actor is configured for the local pilot. "
                                   "Use the authorized Flipkart task workflow for licensed feeds.")
        return ProviderPlan(
            reference=f"{PILOT_AMAZON_ACTOR.replace('~', '/')} (local pilot)",
            endpoint=f"actors/{PILOT_AMAZON_ACTOR}/runs",
            build=PILOT_AMAZON_BUILD, limit=settings.review_limit,
            actor_input={"productUrls": [product.url], "maxReviewsPerProduct": settings.review_limit,
                         "maxPages": 1, "requestTimeoutMs": 20000, "requestDelayMs": 1000,
                         "proxyConfiguration": {"useApifyProxy": False}, "redactReviewerIdentity": True},
        )
    task = {"amazon-in": settings.amazon_task, "flipkart": settings.flipkart_task, "myntra": settings.myntra_task}[site]
    if task:
        return ProviderPlan(
            reference=f"Apify {product.marketplace} task {task}", endpoint=f"actor-tasks/{task}/runs",
            build=None, limit=settings.review_limit,
            actor_input={"productUrl": product.url, "productId": product.product_id, "marketplace": site,
                         "maxReviews": settings.review_limit},
        )
    if site == "flipkart":
        raise AcquisitionError(
            503, "Flipkart live retrieval requires APIFY_FLIPKART_TASK_ID for a configured review feed. "
            "The public Actor uses a review-list route restricted by Flipkart.",
        )
    if site == "myntra":
        raise AcquisitionError(503, "Myntra review retrieval requires a configured Apify review task.")
    limit = settings.review_limit
    return ProviderPlan(
        reference=AMAZON_ACTOR.replace("~", "/"), endpoint=f"actors/{AMAZON_ACTOR}/runs",
        build=AMAZON_BUILD, limit=limit,
        actor_input={"productUrls": [product.url], "maxReviewsPerProduct": limit, "maxPages": 10,
                     "requestTimeoutMs": 20000, "requestDelayMs": 1000,
                     "proxyConfiguration": {"useApifyProxy": False}},
    )


def provider_id(value):
    if not isinstance(value, str) or not APIFY_ID.fullmatch(value):
        raise AcquisitionError(502, "Apify returned incomplete run information.")
    return value


class ApifyClient:
    def __init__(self, token, *, transport=None, response_limit=MAX_RESPONSE_BYTES):
        self.response_limit = response_limit
        self.http = httpx.Client(
            base_url=API_ROOT, headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
            timeout=12, follow_redirects=False, trust_env=False, transport=transport,
        )

    def close(self):
        self.http.close()

    def request(self, method, path, **options):
        submitting = method == "POST" and path.endswith("/runs")
        try:
            with self.http.stream(method, path, **options) as response:
                code = response.status_code
                if code in (401, 403):
                    raise AcquisitionError(502, "Apify refused access. Check token permissions and the Actor or task availability.")
                if code == 429:
                    raise AcquisitionError(429, "Apify is rate limiting requests. Try again later.")
                if code == 402:
                    raise AcquisitionError(503, "Apify declined the run because of account or billing limits.")
                if code == 404:
                    raise AcquisitionError(502, "The configured Apify Actor, task or output is unavailable.")
                if not response.is_success:
                    raise AcquisitionError(502, "Apify could not complete the review request.",
                                           uncertain=submitting and (code == 409 or code >= 500))
                data = bytearray()
                for chunk in response.iter_bytes():
                    if len(data) + len(chunk) > self.response_limit:
                        raise AcquisitionError(502, "Apify returned more data than the configured response limit.",
                                               uncertain=submitting)
                    data.extend(chunk)
                return json.loads(data)
        except httpx.TimeoutException as error:
            raise AcquisitionError(504, "Apify timed out. A submitted run may remain visible in Apify Console.",
                                   uncertain=submitting) from error
        except (httpx.HTTPError, ValueError) as error:
            raise AcquisitionError(502, "The Apify response could not be read.", uncertain=submitting) from error

    def get_run(self, payload):
        run = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(run, dict):
            raise AcquisitionError(502, "Apify returned an invalid run response.")
        return run

    def check_pilot_billing(self, settings):
        if settings.actor_charge_limit <= 0:
            raise AcquisitionError(503, "The pilot budget must leave room for the Actor and its output reads.")
        actor = self.get_run(self.request("GET", f"actors/{PILOT_AMAZON_ACTOR}"))
        prices = actor.get("pricingInfos")
        pricing = prices[-1] if isinstance(prices, list) and prices else None
        if (actor.get("isDeprecated") is True or actor.get("isUnderMaintenance") is True
                or not isinstance(pricing, dict) or pricing.get("pricingModel") != "PAY_PER_EVENT"):
            raise AcquisitionError(503, "The local pilot requires an available Apify Actor with pay-per-event pricing.")
        minimum = pricing.get("minimalMaxTotalChargeUsd")
        if minimum is not None and number(minimum, 0, settings.actor_charge_limit / MICRO_USD) is None:
            raise AcquisitionError(503, "The Actor's minimum allowed run budget exceeds the local pilot cap or is invalid.")

    def preflight_pilot(self, settings):
        self.check_pilot_billing(settings)
        require_pilot_source(settings)

    def collect_completed(self, plan, settings, product, update):
        require_pilot_source(settings)
        run_id = settings.completed_run_id
        run = self.get_run(self.request("GET", f"actor-runs/{run_id}"))
        if (run.get("id") != run_id or run.get("actId") != PILOT_AMAZON_ACTOR_ID
                or run.get("buildNumber") != plan.build or run.get("status") != "SUCCEEDED"):
            raise AcquisitionError(422, "Select a successful completed run of the configured Amazon India pilot build.")
        finished_at = utc_timestamp(run.get("finishedAt"))
        if finished_at is None:
            raise AcquisitionError(502, "Apify did not supply a valid collection time for the completed run.")
        store = provider_id(run.get("defaultKeyValueStoreId"))
        actor_input = self.request("GET", f"key-value-stores/{store}/records/INPUT")
        try:
            urls = actor_input.get("productUrls") if isinstance(actor_input, dict) else None
            if not isinstance(urls, list) or len(urls) != 1 or not isinstance(urls[0], str):
                raise ValueError
            original = normalize_marketplace_url(urls[0])
        except ValueError as error:
            raise AcquisitionError(422, "The completed run must contain exactly one supported product URL.") from error
        if original.site != product.site or original.product_id != product.product_id:
            raise AcquisitionError(422, "The URL does not match the configured completed Apify run.")
        cost = number(run.get("usageTotalUsd"), 0, 1000)
        update("retrieving", providerStatus="SUCCEEDED", providerRunId=run_id, providerCostUsd=cost)
        rows, provenance = self.review_output(run, run_id, plan, settings, cost, completed=True)
        return rows, {**provenance, "acquisitionMode": "completed-run", "providerFinishedAt": finished_at}

    def collect(self, plan, settings, update, *, on_paid_start=None, on_run=None):
        options = {
            "timeout": settings.run_timeout,
            "maxTotalChargeUsd": format(Decimal(settings.actor_charge_limit) / MICRO_USD, "f"),
            "restartOnError": "false",
        }
        if plan.build:
            options["build"] = plan.build
            options["forcePermissionLevel"] = "LIMITED_PERMISSIONS"
        if plan.native_site:
            actor_id = NATIVE_APIFY_ACTORS[plan.native_site]
            task = self.get_run(self.request("GET", plan.endpoint.removesuffix("/runs")))
            if task.get("actId") != actor_id:
                raise AcquisitionError(503, "The configured task uses a different review Actor.")
            actor = self.get_run(self.request("GET", f"acts/{actor_id}"))
            pricing = actor.get("pricingInfos")
            current = pricing[-1] if isinstance(pricing, list) and pricing and isinstance(pricing[-1], dict) else {}
            if current.get("pricingModel") != "PAY_PER_EVENT":
                raise AcquisitionError(503, "The Apify Actor no longer supports a per-run charge limit.")
            options["forcePermissionLevel"] = "LIMITED_PERMISSIONS"
        update("starting")
        if on_paid_start is not None:
            on_paid_start()
        # A timeout can happen after Apify accepts a POST. Never repeat the start request automatically.
        response = self.request("POST", plan.endpoint, params=options, json=plan.actor_input)
        try:
            run = self.get_run(response)
            run_id = provider_id(run.get("id"))
        except AcquisitionError as error:
            raise AcquisitionError(error.status, error.detail, uncertain=True) from error
        if on_run is not None:
            on_run(run)
        deadline = time.monotonic() + settings.run_timeout + 15
        try:
            while run.get("status") in RUNNING:
                update("running", providerStatus=run["status"], providerRunId=run_id)
                if time.monotonic() >= deadline:
                    raise AcquisitionError(504, "The provider exceeded the allowed retrieval time.", uncertain=True)
                time.sleep(2)
                run = self.get_run(self.request("GET", f"actor-runs/{run_id}"))
        except BaseException as error:
            # A known unfinished run can be cancelled without starting any additional work.
            if isinstance(error, AcquisitionError) or type(error).__name__ == "JobCancelled":
                try:
                    self.request("POST", f"actor-runs/{run_id}/abort")
                except AcquisitionError:
                    LOGGER.warning("Could not confirm Apify run abort.")
            if isinstance(error, AcquisitionError):
                raise AcquisitionError(error.status, error.detail, uncertain=True) from error
            raise
        status = run.get("status")
        cost = number(run.get("usageTotalUsd"), 0, 1000)
        progress = {"providerRunId": run_id, "providerCostUsd": cost}
        if status in {"FAILED", "ABORTED", "TIMED-OUT", "SUCCEEDED"}:
            update("retrieving", providerStatus=status, **progress)
        if status in {"TIMED-OUT", "TIMING-OUT"}:
            raise AcquisitionError(504, "The Apify Actor exceeded the retrieval time limit.", uncertain=True)
        if status != "SUCCEEDED":
            raise AcquisitionError(502, "The Apify Actor ended without a successful review result.")
        if settings.local_pilot and (cost is None or cost > settings.actor_charge_limit / MICRO_USD):
            raise AcquisitionError(502, "Apify did not confirm a run cost within the pilot's Actor cap. "
                                   "No output was fetched.", uncertain=True)
        if plan.native_site:
            return self.native_review_output(run, run_id, plan, settings, cost)
        return self.review_output(run, run_id, plan, settings, cost)

    def native_review_output(self, run, run_id, plan, settings, cost):
        if cost is None or cost > settings.actor_charge_limit / MICRO_USD:
            raise AcquisitionError(502, "Apify did not confirm a run cost within the configured cap.", uncertain=True)
        try:
            dataset = provider_id(run.get("defaultDatasetId"))
            metadata = self.get_run(self.request("GET", f"datasets/{dataset}"))
            if (metadata.get("id") != dataset or metadata.get("actRunId") != run_id
                    or metadata.get("actId") != NATIVE_APIFY_ACTORS[plan.native_site]):
                raise AcquisitionError(502, "Apify's review dataset did not match the requested Actor run.")
            max_rows = plan.limit + (plan.native_site == "nykaa.com")
            count = nonnegative_int(metadata.get("cleanItemCount"))
            if count is None or count > max_rows:
                raise AcquisitionError(502, "The provider returned more rows than the configured review sample.")
            rows = self.request("GET", f"datasets/{dataset}/items", params={
                "clean": "true", "limit": max_rows, "fields": NATIVE_DATASET_FIELDS,
            })
            if not isinstance(rows, list) or len(rows) != count:
                raise AcquisitionError(502, "The provider dataset was incomplete.")
        except AcquisitionError as error:
            raise AcquisitionError(error.status, error.detail, uncertain=True) from error
        finished = optional_text(run.get("finishedAt"), 60)
        try:
            collected = datetime.fromisoformat(finished.replace("Z", "+00:00")) if finished else None
        except ValueError:
            collected = None
        if not collected or collected.tzinfo is None:
            raise AcquisitionError(502, "Apify omitted the collection time.", uncertain=True)
        return rows, {
            "runId": run_id, "providerCostUsd": cost, "actorBuild": optional_text(run.get("buildNumber"), 40),
            "providerStatus": "SUCCEEDED", "retrievedAt": collected.astimezone(timezone.utc).isoformat(),
            "sampleScope": "A bounded sample of individual reviews returned by the provider.",
        }

    def review_output(self, run, run_id, plan, settings, cost, *, completed=False):
        try:
            store = provider_id(run.get("defaultKeyValueStoreId"))
            summary = self.request("GET", f"key-value-stores/{store}/records/OUTPUT_SUMMARY")
            if not isinstance(summary, dict):
                raise AcquisitionError(502, "The Apify Actor did not supply a review summary.")
            count = pilot_review_count(summary, 50 if completed else plan.limit) if settings.local_pilot else production_review_count(summary)
            dataset = provider_id(run.get("defaultDatasetId"))
            if completed:
                metadata = self.get_run(self.request("GET", f"datasets/{dataset}"))
                if (metadata.get("id") != dataset or metadata.get("actRunId") != run_id
                        or metadata.get("actId") != run.get("actId")
                        or nonnegative_int(metadata.get("cleanItemCount")) != count):
                    raise AcquisitionError(502, "The completed Apify dataset does not match its run or reported count.")
            params = {"clean": "true", "limit": plan.limit}
            if settings.local_pilot:
                params["fields"] = PILOT_DATASET_FIELDS
            rows = self.request("GET", f"datasets/{dataset}/items", params=params)
            if not isinstance(rows, list):
                raise AcquisitionError(502, "The Apify review dataset returned an unexpected format.")
            if len(rows) != min(count, plan.limit):
                raise AcquisitionError(502, "Apify's dataset rows do not match its reported count.")
            if settings.local_pilot and not completed and any(
                not isinstance(row, dict) or row.get("reviewerIdentityRedacted") is not True for row in rows
            ):
                raise AcquisitionError(502, "Apify did not confirm reviewer identity redaction for every row.")
        except AcquisitionError as error:
            if not completed and error.status != 404:
                raise AcquisitionError(error.status, error.detail, uncertain=True) from error
            raise
        build = optional_text(run.get("buildNumber"), 40) or plan.build
        provenance = {
            "runId": run_id, "providerCostUsd": cost,
            "actorBuild": build, "providerStatus": "SUCCEEDED", "retrievedAt": datetime.now(timezone.utc).isoformat(),
        }
        if completed:
            provenance["providerReviewRows"] = count
        return rows[:plan.limit], provenance


def require_pilot_source(settings):
    if not settings.pilot_source_basis:
        raise AcquisitionError(503, "Record the applicable permission for this Amazon India review source "
                               "in APIFY_LOCAL_PILOT_SOURCE_BASIS before running the pilot.")


def utc_timestamp(value):
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed.astimezone(timezone.utc).isoformat() if parsed.tzinfo else None


def pilot_review_count(summary, limit):
    if summary.get("directTransport") is not True or summary.get("usedProxy") is not False:
        raise AcquisitionError(502, "The Actor did not confirm direct collection without a proxy.")
    blocked = nonnegative_int(summary.get("blockedCount"))
    if blocked:
        raise AcquisitionError(502, "Amazon denied at least one source request. The pilot discarded the result.")
    if blocked != 0 or nonnegative_int(summary.get("requestErrorCount")) != 0 or summary.get("status") != "SUCCEEDED":
        raise AcquisitionError(502, "The Actor reported failed or incomplete source requests.")
    count = nonnegative_int(summary.get("successfulItems"))
    data_status = summary.get("dataStatus")
    if count == 0 and data_status == "NO_RESULTS":
        raise AcquisitionError(404, "The Actor found no accessible reviews in the bounded pilot sample.")
    if not count or count > limit or data_status != "COMPLETE":
        raise AcquisitionError(502, "The Actor returned an incomplete or out-of-bounds pilot sample.")
    return count


def production_review_count(summary):
    if summary.get("isPartial") is True or summary.get("status") == "PARTIAL":
        raise AcquisitionError(502, "The provider reported incomplete collection. Check the run summary in Apify before retrying.")
    count = nonnegative_int(summary.get("itemsStored"))
    if count == 0 and summary.get("isPartial") is False and summary.get("status") in {"SUCCEEDED", "FAILED"}:
        raise AcquisitionError(404, "The provider returned no accessible reviews for this product. Apify Console may show an access restriction.")
    if summary.get("status") != "SUCCEEDED":
        raise AcquisitionError(502, "The provider could not access the reviews. Check the run summary in Apify.")
    if not count or summary.get("isPartial") is not False:
        raise AcquisitionError(502, "The Apify summary did not include a valid review count and completion status.")
    return count


def nonnegative_int(value):
    return value if type(value) is int and 0 <= value <= 2_147_483_647 else None


def number(value, low, high):
    if type(value) in (int, float) and low <= value <= high and isfinite(value):
        return float(value)
    return None


def optional_text(value, max_length):
    return value.strip()[:max_length] if isinstance(value, str) and value.strip() else None


def review_date(value):
    value = optional_text(value, 120)
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).date().isoformat()
    except ValueError:
        pass
    label = re.sub(r"^Reviewed in [^\n]+ on ", "", value, flags=re.I)
    for style in ("%d %B %Y", "%d %b %Y", "%B %d, %Y", "%d %B, %Y"):
        try:
            return datetime.strptime(label, style).date().isoformat()
        except ValueError:
            continue
    return None


def stable_reviewer(row, product):
    if product.site != "amazon.in":
        return None
    url = optional_text(row.get("reviewerProfileUrl"), 2048)
    if not url:
        return None
    try:
        parsed = urlsplit(url)
        if parsed.scheme != "https" or parsed.hostname not in {"amazon.in", "www.amazon.in"}:
            return None
    except ValueError:
        return None
    match = re.fullmatch(r"/(?:gp/)?profile/(amzn1\.account\.[A-Za-z0-9_-]+)(?:/.*)?", parsed.path)
    return "profile-" + hashlib.sha256(match[1].encode()).hexdigest()[:24] if match else None


def matches_product(row, product):
    provider_product = row.get("productAsin") if product.site == "amazon.in" else row.get("productId")
    # The licensed task contract uses productId for either marketplace.
    provider_product = provider_product or row.get("productId")
    if not isinstance(provider_product, str):
        return False
    observed = provider_product.upper()
    if product.site == "amazon.in":
        return observed == product.product_id
    if observed == product.product_id.upper():
        return True
    # An item-level row only proves the request's selected variant if the URL also contains that PID.
    url = row.get("productUrl")
    if not isinstance(url, str):
        return False
    try:
        source = normalize_marketplace_url(url)
    except ValueError:
        return False
    return (source.site == product.site and source.item_id == product.item_id
            and source.product_id == product.product_id and
            (observed == product.item_id or product.item_id == product.product_id))


def listing_image(value):
    if not isinstance(value, str) or len(value) > 2048 or re.search(r"[\x00-\x20\x7f\\]", value):
        return None
    try:
        url = urlsplit(value)
        if (url.scheme == "https" and url.hostname in IMAGE_HOSTS and url.netloc == url.hostname
                and url.path.startswith("/")):
            return value
    except ValueError:
        pass
    return None


def native_review_rows(rows, product):
    """Convert public Actor records without retaining reviewer names or profile fields."""
    meesho = product.site == "meesho.com"
    for row in rows:
        if not isinstance(row, dict) or (not meesho and row.get("type") != "review"):
            continue
        product_id = row.get("productId")
        if not isinstance(product_id, str) or product_id.lower() != product.item_id.lower():
            continue
        url = row.get("productUrl")
        try:
            source = normalize_marketplace_url(url) if isinstance(url, str) else None
        except ValueError:
            continue
        if not source or source.site != product.site or source.item_id != product.item_id:
            continue
        if product.product_id != product.item_id and str(row.get("shadeId")) != product.product_id.split(":", 1)[1]:
            continue
        identity = row.get("reviewId")
        yield {
            "productId": product.product_id, "productTitle": row.get("productName"),
            "reviewId": str(identity) if type(identity) in (int, str) else None,
            "reviewText": row.get("comment" if meesho else "text"),
            "rating": row.get("rating"), "reviewDate": row.get("reviewDate" if meesho else "reviewedAt"),
            "helpfulVotes": row.get("helpfulCount" if meesho else "likeCount"),
            "verifiedPurchase": row.get("isVerifiedBuyer") if not meesho else None,
        }


def normalize_reviews(rows, product, limit, *, redact_reviewers=False):
    records, ids, duplicates = [], set(), set()
    size = 0
    title = None
    metadata = {}
    native = product.site in NATIVE_APIFY_ACTORS
    candidates = native_review_rows(rows, product) if native else rows[:limit]
    for row in candidates:
        if len(records) >= limit:
            break
        if not isinstance(row, dict) or not matches_product(row, product):
            continue
        if row.get("recordType", "review") != "review" or row.get("ratingOutOf", 5) != 5:
            continue
        text = row.get("reviewText")
        stars = number(row.get("rating"), 1, 5)
        if not isinstance(text, str) or not text.strip() or len(text.strip()) > 8000:
            continue
        if stars is None or not stars.is_integer():
            continue
        text = text.strip()
        if size + len(text) > MAX_BATCH_TEXT:
            continue
        posted = review_date(row.get("reviewDate"))
        precision = row.get("reviewDatePrecision")
        if precision is not None:
            posted = posted if precision == "day" else None
            iso = row.get("reviewDateIso")
            if precision == "day" and isinstance(iso, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", iso):
                try:
                    posted = date.fromisoformat(iso).isoformat()
                except ValueError:
                    pass
        reviewer = None if redact_reviewers else stable_reviewer(row, product)
        identity = optional_text(row.get("reviewId") or row.get("recordId"), 160)
        normalized = " ".join(unicodedata.normalize("NFKC", text).casefold().split())
        # De-duplicate the same text/rating/date only if there is also a stable reviewer.
        signature = (normalized, int(stars), posted, reviewer)
        if not identity and not redact_reviewers:
            # Without an ID, use the available visible fields to reject repeated dataset rows.
            signature += (optional_text(row.get("reviewerName"), 160),)
        key = identity or json.dumps(signature, ensure_ascii=False)
        if key in ids or ((reviewer or not identity) and signature in duplicates):
            continue
        badge = row.get("verifiedPurchase")
        if product.site == "flipkart.com" and row.get("certifiedBuyer") is True:
            badge = True
        try:
            records.append(Review(
                review_id="apify-" + hashlib.sha256(key.encode("utf-8")).hexdigest()[:32],
                review_text=text, rating=int(stars), review_date=posted, reviewer_id=reviewer,
                helpful_votes=nonnegative_int(row.get("helpfulVotes")), product_id=product.product_id,
                verified_purchase=badge if type(badge) is bool else None,
            ))
        except (ValidationError, UnicodeError):
            continue
        size += len(text)
        ids.add(key)
        duplicates.add(signature)
        title = title or optional_text(row.get("productTitle"), 200)
        listing_rating = number(row.get("productRating", row.get("overallRating")), 0, 5)
        if listing_rating is None:
            listing_rating = number(row.get("productRatingValue"), 0, 5)
        values = {
            "listingRating": listing_rating,
            "listingReviewCount": nonnegative_int(row.get("totalReviews")),
            "listingPrice": optional_text(row.get("productPrice"), 100),
            "listingImageUrl": listing_image(row.get("productImageUrl")) or listing_image(row.get("productImage")),
        }
        for name, value in values.items():
            if value is not None:
                metadata.setdefault(name, value)
    if not records:
        if native and not any(isinstance(row, dict) and (
                product.site == "meesho.com" or row.get("type") == "review") for row in rows):
            raise AcquisitionError(404, "The provider returned no accessible reviews for this product.")
        detail = ("The provider returned rows, but none had usable review text and ratings for this product."
                  if rows else "The provider returned no accessible reviews for this product.")
        raise AcquisitionError(502 if rows else 404, detail)
    return records, title, metadata
