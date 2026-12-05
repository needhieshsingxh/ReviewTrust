"""EnrichedNow public product-page samples."""

import hashlib
import json
import os
import re
import time
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timezone

import httpx
from pydantic import ValidationError

from .apify_reviews import (
    MAX_RESPONSE_BYTES, AcquisitionError, env_int, listing_image, nonnegative_int,
    number, optional_text, review_date,
)
from .intake import FLIPKART_ID, normalize_marketplace_url
from .marketplaces import MARKETPLACE_ADAPTERS
from .schemas import MAX_BATCH_TEXT, MAX_REVIEWS, Review

API_ROOT = "https://api.enrichednow.com/v1/"
MONTHLY_FREE_UNITS = 1000
RUN_ID = re.compile(r"run_[a-f0-9]{24}")
REASON = re.compile(r"[a-z][a-z0-9_]{0,63}")
ACTIVE = {"queued", "running"}
TERMINAL = {"ok", "partial", "failed", "unsupported", "cancelled"}
PAGED_REVIEWS = {
    "aliexpress.com": ("product_id", 50, "date"),
    "walmart.com": ("item_id", 10, "submitted"),
    "target.com": ("tcin", 50, "submitted"),
}
SAMPLE_SCOPES = {
    "aliexpress.reviews": "One page of AliExpress product reviews. Product results may include several variants.",
    "walmart.reviews": "The first Walmart review page, up to ten reviews.",
    "target.reviews": "The first Target review page. The listing may include reviews of related variants.",
    "wayfair.product": "The first reviews shown on the Wayfair product page. Some reviews describe other options.",
}
SCOPE = "Reviews visible on the product page at retrieval time. The sample may cover only a small share of all reviews."


@dataclass(frozen=True)
class EnrichedSettings:
    token: str = field(repr=False)
    review_limit: int
    daily_budget: int
    run_timeout: int

    @classmethod
    def from_env(cls):
        try:
            return cls(
                os.environ.get("ENRICHEDNOW_API_KEY", "").strip(),
                env_int("ENRICHEDNOW_REVIEW_LIMIT", 5, 1, 50),
                env_int("ENRICHEDNOW_DAILY_UNITS", 50, 1, 50),
                env_int("ENRICHEDNOW_RUN_TIMEOUT_SECONDS", 120, 75, 300),
            )
        except ValueError as error:
            raise AcquisitionError(503, "Check the EnrichedNow review limit, daily unit allowance and timeout settings.") from error


@dataclass(frozen=True)
class EnrichedPlan:
    reference: str
    limit: int
    run_units: int
    provider_input: dict


def choose_enriched(settings, product):
    adapter = MARKETPLACE_ADAPTERS[product.site]
    if adapter.scraper is None:
        raise AcquisitionError(503, "EnrichedNow does not offer individual reviews for this marketplace.")
    if not settings.token:
        raise AcquisitionError(503, "Set ENRICHEDNOW_API_KEY in the backend environment.")
    if product.site == "amazon.in":
        return EnrichedPlan(adapter.scraper, settings.review_limit, adapter.units, {
            "asin": product.product_id, "marketplace": "in", "max_results": settings.review_limit,
        })
    if product.site in PAGED_REVIEWS:
        field, limit, _ = PAGED_REVIEWS[product.site]
        return EnrichedPlan(adapter.scraper, limit, adapter.units, {field: product.item_id, "page": 1})
    return EnrichedPlan(adapter.scraper, MAX_REVIEWS, adapter.units, {"url": product.url})


class EnrichedClient:
    def __init__(self, token, *, transport=None):
        self.http = httpx.Client(
            base_url=API_ROOT, headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
            follow_redirects=False, trust_env=False, transport=transport,
        )

    def close(self):
        self.http.close()

    def request(self, method, path, deadline, *, read_limit=12, response_headers=None, **options):
        submitting = method == "POST" and path.endswith("/runs")
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise AcquisitionError(504, "EnrichedNow exceeded the retrieval timeout. Check provider runs before retrying.",
                                   uncertain=submitting)
        timeout = httpx.Timeout(min(remaining, read_limit), connect=min(remaining, 5))
        try:
            with self.http.stream(method, path, timeout=timeout, **options) as response:
                code = response.status_code
                if not response.is_success:
                    errors = {
                        401: (502, "EnrichedNow refused the API key. Check backend credentials."),
                        403: (502, "EnrichedNow denied access. Check account and scraper permissions."),
                        402: (503, "EnrichedNow declined the request because of account usage or billing limits."),
                        404: (502, "The EnrichedNow scraper or run is unavailable."),
                        409: (502, "EnrichedNow reported an idempotency conflict. Check provider runs before retrying."),
                        422: (502, "EnrichedNow rejected the scraper input. Check the current scraper schema."),
                        429: (429, "EnrichedNow is rate limiting requests. Try again later."),
                    }
                    status, detail = errors.get(code, (502, f"EnrichedNow returned HTTP {code}."))
                    raise AcquisitionError(status, detail, uncertain=submitting and (code == 409 or code >= 500))
                if response_headers is not None:
                    response_headers.update(response.headers)
                data = bytearray()
                for chunk in response.iter_bytes():
                    if time.monotonic() >= deadline:
                        raise AcquisitionError(504, "EnrichedNow exceeded the retrieval timeout.", uncertain=submitting)
                    if len(data) + len(chunk) > MAX_RESPONSE_BYTES:
                        raise AcquisitionError(502, "EnrichedNow exceeded the response size limit.", uncertain=submitting)
                    data.extend(chunk)
                payload = json.loads(data)
                if not isinstance(payload, dict):
                    raise ValueError("Invalid response shape")
                return payload
        except httpx.TimeoutException as error:
            raise AcquisitionError(504, "EnrichedNow timed out. Check provider runs before retrying.",
                                   uncertain=submitting) from error
        except (httpx.HTTPError, ValueError, RecursionError) as error:
            raise AcquisitionError(502, "The EnrichedNow response could not be read.", uncertain=submitting) from error

    def check_free_allowance(self, units, deadline):
        headers = httpx.Headers()
        self.request("GET", "runs/summary", deadline, response_headers=headers)
        try:
            limit = int(headers["X-Units-Limit"])
            remaining = int(headers["X-Units-Remaining"])
            topup = int(headers["X-Units-Topup"])
        except (KeyError, ValueError) as error:
            raise AcquisitionError(503, "EnrichedNow did not confirm the free monthly allowance.") from error
        if limit != MONTHLY_FREE_UNITS or not 0 <= remaining <= limit or topup != 0:
            raise AcquisitionError(503, "EnrichedNow is not reporting the expected free allowance without top-ups.")
        if remaining < units:
            raise AcquisitionError(429, "The EnrichedNow free monthly allowance is nearly exhausted.")
        return remaining

    def collect(self, plan, settings, update, job_id, *, on_paid_start=None, on_run=None):
        deadline = time.monotonic() + settings.run_timeout
        scraper = self.request("GET", f"scrapers/{plan.reference}", deadline)
        if (scraper.get("id") != plan.reference or scraper.get("version") != 1
                or scraper.get("availability") != "public" or scraper.get("data_class") != "public"
                or scraper.get("billing_unit") != "request"
                or nonnegative_int(scraper.get("units_per_request")) != plan.run_units
                or scraper.get("units_per_record") is not None or scraper.get("units_per_page") is not None):
            raise AcquisitionError(503, "EnrichedNow scraper availability, version or pricing changed. Verify it before running.")
        self.check_free_allowance(plan.run_units, deadline)
        update("starting")
        if on_paid_start is not None:
            on_paid_start()
        endpoint = f"scrapers/{plan.reference}/runs"
        body = {"input": plan.provider_input}
        headers = {"Idempotency-Key": job_id}
        try:
            run = self.request("POST", endpoint, deadline, read_limit=65, params={"wait": 60}, json=body, headers=headers)
        except AcquisitionError as error:
            if not isinstance(error.__cause__, httpx.TimeoutException):
                raise
            # Look up the original submission by replaying the same key. The API starts at most one run.
            run = self.request("POST", endpoint, deadline, params={"wait": 0}, json=body, headers=headers)
        run_id = run.get("id")
        if not isinstance(run_id, str) or not RUN_ID.fullmatch(run_id):
            raise AcquisitionError(502, "EnrichedNow returned an invalid run ID.", uncertain=True)
        if on_run is not None:
            on_run(run)
        path = f"runs/{run_id}"
        while True:
            status = run.get("status")
            units = nonnegative_int(run.get("units"))
            if (run.get("id") != run_id or run.get("scraper_id") != plan.reference
                    or run.get("scraper_version") != 1
                    or not isinstance(status, str) or status not in ACTIVE | TERMINAL or units is None):
                raise AcquisitionError(502, "EnrichedNow returned inconsistent run status.", uncertain=True)
            progress = {"providerRunId": run_id, "providerStatus": status, "providerUnits": units}
            reason = run.get("reason")
            if isinstance(reason, str) and REASON.fullmatch(reason):
                progress["providerReason"] = reason
            update("running" if status in ACTIVE else "retrieving", **progress)
            if units > plan.run_units:
                raise AcquisitionError(502, "EnrichedNow reported more units than reserved. Check account usage.", uncertain=True)
            if status not in ACTIVE:
                break
            time.sleep(min(2, max(0, deadline - time.monotonic())))
            try:
                run = self.request("GET", path, deadline)
            except AcquisitionError as error:
                raise AcquisitionError(error.status, error.detail, uncertain=True) from error
        if status == "unsupported":
            raise AcquisitionError(422, "EnrichedNow could not access a supported public product page for this URL.")
        if status in {"failed", "cancelled"}:
            if reason in {"sign_in_required", "captcha", "blocked", "consent_wall"}:
                raise AcquisitionError(422, "The marketplace restricted access to the reviews. Use another eligible source.")
            raise AcquisitionError(502, f"The EnrichedNow run ended with status {status}. Check provider run details.")

        try:
            page = self.request("GET", f"{path}/records", deadline, params={"limit": 100})
        except AcquisitionError as error:
            raise AcquisitionError(error.status, error.detail, uncertain=True) from error
        rows = page.get("records")
        count = nonnegative_int(run.get("record_count"))
        cursor = page.get("next_cursor")
        if (page.get("expired") or not isinstance(rows, list) or len(rows) > 100 or count is None
                or "next_cursor" not in page or (cursor is not None and (not isinstance(cursor, str) or not cursor))
                or (cursor is None and len(rows) != count) or (cursor is not None and len(rows) >= count)):
            raise AcquisitionError(502, "EnrichedNow returned expired or inconsistent records.", uncertain=True)
        scope = SAMPLE_SCOPES.get(plan.reference, SCOPE)
        if cursor is not None:
            scope += " The analysis covers the first available page of provider records."
        return rows, {
            **progress, "partial": status == "partial" or cursor is not None, "providerRecordCount": count,
            "providerFinishedAt": timestamp(run.get("finished_at")), "sampleScope": scope,
        }


def timestamp(value):
    if not isinstance(value, str) or len(value) > 64:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.astimezone(timezone.utc).isoformat() if parsed.tzinfo else None
    except (ValueError, OverflowError):
        return None


def matches_listing(row, product):
    if product.site in PAGED_REVIEWS:
        field, _, _ = PAGED_REVIEWS[product.site]
        return row.get(field) == product.item_id and nonnegative_int(row.get("page")) == 1
    url = row.get("url")
    if not isinstance(url, str):
        return False
    try:
        observed = normalize_marketplace_url(url)
    except ValueError:
        return False
    if observed.site != product.site or observed.item_id != product.item_id:
        return False
    if product.site == "amazon.in":
        return row.get("asin") == product.product_id and row.get("marketplace") in ("amazon.in", "in")
    if product.site == "wayfair.com":
        sku = row.get("sku")
        return (isinstance(sku, str) and sku.upper() == product.item_id
                and (product.product_id == product.item_id or observed.product_id == product.product_id))
    variant = row.get("product_id")
    return (
        isinstance(variant, str) and FLIPKART_ID.fullmatch(variant)
        and isinstance(row.get("item_id"), str) and row["item_id"].upper() == product.item_id
        and (observed.product_id == observed.item_id or observed.product_id == variant.upper())
        and (product.product_id == product.item_id or product.product_id == variant.upper())
    )


def normalize_records(rows, product, limit, finished_at):
    listings = [row for row in rows if isinstance(row, dict) and matches_listing(row, product)]
    amazon = product.site == "amazon.in"
    aliexpress = product.site == "aliexpress.com"
    wayfair = product.site == "wayfair.com"
    embedded = wayfair or product.site == "flipkart.com"
    if len(listings) > 1 and embedded:
        raise AcquisitionError(502, "EnrichedNow returned multiple matching product records.")
    headline, listing = None, {}
    if listings and embedded:
        row = listings[0]
        headline = optional_text(row.get("title" if wayfair else "name"), 200)
        images = row.get("images")
        image = next((value for url in images if (value := listing_image(url))), None) if isinstance(images, list) else None
        listing = {key: value for key, value in {
            "listingRating": number(row.get("rating"), 0, 5), "listingImageUrl": image,
            "listingRatingCount": nonnegative_int(row.get("rating_count")),
            "listingReviewCount": nonnegative_int(row.get("review_count")),
            "listingProductId": row.get("sku" if wayfair else "product_id"),
            "listingItemId": product.item_id if wayfair else row["item_id"],
        }.items() if value is not None}
    candidates = (listings[0].get("reviews") if listings else []) if embedded else listings
    if not isinstance(candidates, list):
        raise AcquisitionError(502, "EnrichedNow returned an invalid product review list.")
    reviews, sources, signatures, identities = [], {}, set(), set()
    size = 0
    for row in candidates:
        if len(reviews) >= limit:
            break
        if not isinstance(row, dict):
            continue
        body = row.get("text")
        stars = number(row.get("rating"), 1, 5)
        if not isinstance(body, str) or not body.strip() or len(body.strip()) > 8000 or stars is None or not stars.is_integer():
            continue
        body = body.strip()
        if size + len(body) > MAX_BATCH_TEXT:
            continue
        date_field = PAGED_REVIEWS[product.site][2] if product.site in PAGED_REVIEWS else (
            "written" if amazon else "date" if wayfair else "written_on"
        )
        written = row.get(date_field)
        date = review_date(written)
        if wayfair and not date and isinstance(written, str):
            try:
                date = datetime.strptime(written, "%m/%d/%Y").date().isoformat()
            except ValueError:
                pass
        title = optional_text(row.get("title"), 200)
        identity = optional_text(row.get("review_id"), 160) if product.site != "flipkart.com" else None
        normalized = " ".join(unicodedata.normalize("NFKC", body).casefold().split())
        signature = (normalized, int(stars), date, title)
        if (identity and identity in identities) or signature in signatures:
            continue
        key = json.dumps([product.site, product.product_id, identity or signature])
        review_id = "enrichednow-" + hashlib.sha256(key.encode()).hexdigest()[:32]
        badge = row.get("verified_purchase")
        variant = row.get("variant") if aliexpress else (row.get("reviewed_tcin") or row.get("product_version"))
        if wayfair and isinstance(row.get("options"), list):
            variant = ", ".join(option for option in row["options"] if isinstance(option, str))
        try:
            body.encode("utf-8")
            review = Review(review_id=review_id, review_text=body, rating=int(stars), review_date=date,
                            product_id=product.product_id,
                            helpful_votes=nonnegative_int(row.get("helpful_count" if amazon else "helpful_votes")) if not embedded else None,
                            verified_purchase=badge if type(badge) is bool else None)
        except (ValidationError, UnicodeError):
            continue
        reviews.append(review)
        sources[review_id] = {key: value for key, value in {
            "title": title, "language": optional_text(row.get("language"), 40),
            "written": optional_text(written, 120),
            "variant": optional_text(variant, 200),
            "fetchedAt": timestamp(listings[0].get("fetched_at") if embedded else row.get("fetched_at")),
        }.items() if value is not None}
        size += len(body)
        signatures.add(signature)
        if identity:
            identities.add(identity)

    if not reviews:
        if rows and not listings:
            raise AcquisitionError(502, "EnrichedNow returned no records matching the requested marketplace product.")
        if candidates:
            raise AcquisitionError(502, "EnrichedNow returned no usable review text with individual star ratings.")
        raise AcquisitionError(404, "EnrichedNow found no accessible reviews on this product page.")
    fetched = [source["fetchedAt"] for source in sources.values() if "fetchedAt" in source]
    retrieved_at = max(fetched, key=datetime.fromisoformat) if fetched else finished_at
    if retrieved_at is None:
        raise AcquisitionError(502, "EnrichedNow omitted the retrieval timestamp.")
    return reviews, headline, {
        **listing, "retrievedAt": retrieved_at, "retrievedAtSource": "page" if fetched else "run-completed",
        "providerReviewRows": len(candidates),
    }, sources
