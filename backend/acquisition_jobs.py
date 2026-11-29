"""Owner-scoped progress and conservative spend reservations for live reviews."""

import json
import logging
import time
from dataclasses import replace
from datetime import datetime, timedelta, timezone

from pymongo.errors import DuplicateKeyError

from .apify_reviews import (
    AcquisitionError, ApifyClient, MAX_RESPONSE_BYTES, PILOT_OUTPUT_ALLOWANCE, PILOT_RESPONSE_BYTES,
    normalize_reviews, require_pilot_source,
)
from .enrichednow_reviews import EnrichedClient, normalize_records
from .multilingual import analyze_multilingual
from .schemas import Review, prepare_reviews

LOGGER = logging.getLogger(__name__)


def stores(collection):
    db = collection.database
    return db["marketplace_jobs"], db["marketplace_budget"]


def reserve_budget(ledger, settings, now=None, *, enriched_units=None, apify_read_only=False):
    """Reserve the full per-run cap before starting any paid work."""
    now = now or datetime.now(timezone.utc)
    day = now.date().isoformat()
    provider = "Apify" if enriched_units is None else "EnrichedNow"
    run_budget = settings.run_budget if enriched_units is None else enriched_units
    if apify_read_only:
        if run_budget < PILOT_OUTPUT_ALLOWANCE:
            raise AcquisitionError(503, "The pilot budget must cover the completed run's output reads.")
        run_budget = PILOT_OUTPUT_ALLOWANCE
    if enriched_units is not None:
        day = f"enrichednow:{day}"
    try:
        ledger.update_one(
            {"_id": day}, {"$setOnInsert": {"reserved": 0, "expiresAt": now + timedelta(days=7)}},
            upsert=True,
        )
    except DuplicateKeyError:
        # Another worker created this date's counter first.
        pass
    result = ledger.update_one(
        {"_id": day, "reserved": {"$lte": settings.daily_budget - run_budget}},
        {"$inc": {"reserved": run_budget}},
    )
    if not result.modified_count:
        raise AcquisitionError(429, f"The deployment's daily {provider} spending allowance is reserved. Try again after the UTC date changes.")


def cache_key(product, plan):
    return json.dumps([product.site, product.item_id, product.product_id,
                       plan.reference, plan.build, plan.limit], separators=(",", ":"))


def cached_reviews(collection, owner, product, plan, settings):
    completed = getattr(settings, "completed_run_id", None)
    if completed:
        if not settings.pilot_source_basis:
            return None
        query = {"owner": owner, "productId": product.product_id, "reviewAcquisition.runId": completed,
                 "reviewAcquisition.acquisitionMode": "completed-run",
                 "reviewAcquisition.reviewLimit": plan.limit}
    elif settings.cache_seconds:
        recent = (datetime.now(timezone.utc) - timedelta(seconds=settings.cache_seconds)).isoformat()
        query = {"owner": owner, "reviewAcquisition.cacheKey": cache_key(product, plan),
                 "reviewAcquisition.retrievedAt": {"$gte": recent}}
    else:
        return None
    previous = collection.find_one(
        query,
        {"analyzedReviews": 1, "unassessedReviews": 1, "reviewAcquisition": 1, "productName": 1},
        sort=[("analysisDate", -1)],
    )
    if previous is None:
        return None
    reviews = [
        Review.model_validate({key: row[key] for key in Review.model_fields if key in row})
        for row in [*previous["analyzedReviews"], *previous.get("unassessedReviews", [])]
    ]
    provenance = {**previous["reviewAcquisition"], "cacheHit": True, "requestCostUsd": 0.0}
    return reviews, previous["productName"], provenance


def run_marketplace_job(state, job_id, owner, product, plan, settings, cached, *, provider_name="Apify"):
    collection = state.collection
    jobs, ledger = stores(collection)

    def update(stage, *, retain_lock=False, **data):
        changes = {"$set": {"stage": stage, **data}}
        if stage in {"complete", "failed"} and not retain_lock:
            changes["$unset"] = {"active": ""}
        jobs.update_one({"_id": job_id, "owner": owner}, changes)

    provider = None
    paid_started = False
    source_reviews = {}
    try:
        if cached is not None:
            records, title, provenance = cached
            update("cached", retrievedCount=len(records))
        elif provider_name == "EnrichedNow":
            provider = EnrichedClient(settings.token)
            paid_started = True
            rows, run = provider.collect(plan, settings, update, job_id)
            records, title, listing, source_reviews = normalize_records(
                rows, product, plan.limit, run["providerFinishedAt"],
            )
            provenance = {
                **run, **listing, "provider": provider_name, "sourceName": plan.reference,
                "productUrl": product.url, "reviewLimit": plan.limit, "providerRows": len(rows),
                "retrievedCount": len(records), "cacheHit": False, "requestCostUsd": None,
            }
        else:
            response_limit = PILOT_RESPONSE_BYTES if settings.local_pilot else MAX_RESPONSE_BYTES
            provider = ApifyClient(settings.token, response_limit=response_limit)
            if settings.completed_run_id:
                require_pilot_source(settings)
                reserve_budget(ledger, settings, apify_read_only=True)
                rows, run = provider.collect_completed(plan, settings, product, update)
            else:
                if settings.local_pilot:
                    provider.preflight_pilot(settings)
                    reserve_budget(ledger, settings)
                paid_started = True
                rows, run = provider.collect(plan, settings, update)
            records, title, listing = normalize_reviews(rows, product, plan.limit, redact_reviewers=settings.local_pilot)
            provenance = {
                **run, **listing,
                "provider": "Apify", "sourceName": plan.reference,
                "productUrl": product.url, "reviewLimit": plan.limit, "providerRows": len(rows),
                "retrievedCount": len(records),
                "cacheHit": False, "requestCostUsd": None if settings.local_pilot else run["providerCostUsd"],
            }
            if settings.completed_run_id:
                provenance["sampleScope"] = ("Previously collected Apify reviews from the Amazon.in listing. "
                                             "The sample may include international reviews.")
            elif settings.local_pilot:
                provenance["sampleScope"] = ("Local Apify pilot limited to one review page and five reviews. "
                                             "The sample may include international reviews.")
            else:
                provenance["cacheKey"] = cache_key(product, plan)
        update("screening", retrievedCount=len(records))
        result = analyze_multilingual(
            prepare_reviews(records), state.bundle, screening=state.screening,
            progress=update,
            source=f"Marketplace URL ({provider_name})", marketplace=product.marketplace,
            product_name=title or f"{product.marketplace} product {product.product_id}",
            product_id=product.product_id,
            provenance=f"{provider_name} · {plan.reference}",
        )
        if source_reviews:
            for review in [*result["analyzedReviews"], *result.get("unassessedReviews", [])]:
                review["sourceReview"] = source_reviews[review["review_id"]]
        result.update(id=job_id, reviewAcquisition=provenance)
        update("saving")
        collection.insert_one({"_id": job_id, "owner": owner, **result})
        update("complete", analysisId=job_id)
    except AcquisitionError as error:
        uncertain = paid_started and (error.uncertain or error.status == 504)
        detail = f"{error.detail} Check the provider run history before retrying." if uncertain else error.detail
        update("failed", detail=detail, errorStatus=error.status, retain_lock=uncertain)
    except Exception as error:
        # Provider exceptions may carry request or response objects with private headers.
        LOGGER.error("Marketplace acquisition failed (%s).", type(error).__name__)
        update("failed", detail="ReviewTrust could not save the marketplace analysis.", errorStatus=503)
    finally:
        if provider is not None:
            provider.close()


def job_document(job_id, owner, product, plan, timeout, provider_name="Apify"):
    return {
        "_id": job_id, "owner": owner, "stage": "queued", "provider": provider_name, "active": True,
        "marketplace": product.marketplace, "productId": product.product_id, "productKey": product_key(product),
        "reviewLimit": plan.limit,
        "deadline": time.time() + timeout + 90,
        "expiresAt": datetime.now(timezone.utc) + timedelta(days=1),
    }


def product_key(product):
    return f"{product.site}:{product.product_id}"


def pilot_settings_for_product(settings, product):
    if settings.completed_asin and settings.completed_asin != product.product_id:
        return replace(settings, completed_run_id=None)
    return settings
