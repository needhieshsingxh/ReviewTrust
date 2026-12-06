"""Owner-scoped progress and conservative spend reservations for live reviews."""

import json
import logging
import time
from dataclasses import replace
from datetime import datetime, timedelta, timezone

from pymongo.errors import DuplicateKeyError, PyMongoError

from .apify_reviews import (
    AcquisitionError, ApifyClient, MAX_RESPONSE_BYTES, PILOT_OUTPUT_ALLOWANCE, PILOT_RESPONSE_BYTES,
    nonnegative_int, normalize_reviews, number, require_pilot_source,
)
from .enrichednow_reviews import MONTHLY_FREE_UNITS, EnrichedClient, normalize_records
from .multilingual import analyze_multilingual
from .schemas import Review, prepare_reviews

LOGGER = logging.getLogger(__name__)
RECONCILIATION_FIELDS = (
    "providerRunId", "providerStatus", "providerCostUsd", "providerUnits", "providerReason", "retrievedCount",
)


class JobCancelled(Exception):
    """Raised when an active marketplace job is cancelled or its history is cleared."""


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
    reserve_units(ledger, day, settings.daily_budget, run_budget, now + timedelta(days=7),
                  f"The deployment's daily {provider} spending allowance is reserved. Try again after the UTC date changes.")
    if enriched_units is not None:
        # Keep the daily reservation on failure. Each counter is atomic and neither can overspend.
        month = f"enrichednow:month:{now:%Y-%m}"
        reserve_units(ledger, month, MONTHLY_FREE_UNITS, run_budget, now + timedelta(days=40),
                      "The deployment's monthly EnrichedNow allowance is reserved. Try again next UTC month.")


def reserve_units(ledger, key, limit, units, expires, error):
    try:
        ledger.update_one(
            {"_id": key}, {"$setOnInsert": {"reserved": 0, "expiresAt": expires}},
            upsert=True,
        )
    except DuplicateKeyError:
        # Another worker created this date's counter first.
        pass
    result = ledger.update_one(
        {"_id": key, "reserved": {"$lte": limit - units}},
        {"$inc": {"reserved": units}},
    )
    if not result.modified_count:
        raise AcquisitionError(429, error)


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


def run_marketplace_job(state, job_id, owner, product, plan, settings, cached, *, provider_name="Apify",
                        start_epoch=None):
    collection = state.collection
    db = collection.database
    jobs, ledger = stores(collection)
    persisted_job = jobs.find_one({"_id": job_id, "owner": owner}, {"analysisSource": 1})
    analysis_source = persisted_job.get("analysisSource", "website") if persisted_job else "website"
    reconciliation = {}
    provider = None
    paid_started = False
    source_reviews = {}

    def record_fields(data):
        for key in RECONCILIATION_FIELDS:
            if key in data and data[key] is not None:
                reconciliation[key] = data[key]

    def is_cancelled():
        job = jobs.find_one({"_id": job_id, "owner": owner}, {"cancelled": 1})
        if job and job.get("cancelled"):
            return True
        if db.cancelled_analyses.find_one({"_id": f"{owner}:{job_id}"}, {"_id": 1}):
            return True
        if start_epoch is not None:
            history_state = db.history_state.find_one({"_id": owner}, {"epoch": 1})
            if (history_state["epoch"] if history_state else 0) != start_epoch:
                return True
        return False

    def update(stage, *, retain_lock=False, check_cancel=True, **data):
        record_fields(data)
        if check_cancel and stage not in {"complete", "failed", "cancelled"} and is_cancelled():
            raise JobCancelled()
        changes = {"$set": {"stage": stage, **data}}
        if stage in {"complete", "failed", "cancelled"} and not retain_lock:
            changes["$unset"] = {"active": ""}
        jobs.update_one({"_id": job_id, "owner": owner}, changes)

    def mark_paid_started():
        nonlocal paid_started
        paid_started = True
        try:
            jobs.update_one({"_id": job_id, "owner": owner}, {"$set": {"paidStarted": True}})
        except PyMongoError:
            pass

    def record_apify_run(run):
        info = {"providerRunId": run.get("id"), "providerStatus": run.get("status")}
        cost = number(run.get("usageTotalUsd"), 0, 1000)
        if cost is not None:
            info["providerCostUsd"] = cost
        info = {key: value for key, value in info.items() if value is not None}
        record_fields(info)
        if info:
            try:
                jobs.update_one({"_id": job_id, "owner": owner}, {"$set": info})
            except PyMongoError:
                pass

    def record_enriched_run(run):
        info = {"providerRunId": run.get("id"), "providerStatus": run.get("status")}
        units = nonnegative_int(run.get("units"))
        if units is not None:
            info["providerUnits"] = units
        info = {key: value for key, value in info.items() if value is not None}
        record_fields(info)
        if info:
            try:
                jobs.update_one({"_id": job_id, "owner": owner}, {"$set": info})
            except PyMongoError:
                pass

    def persist_terminal(stage, *, retain_lock, detail, error_status, reconciliation_required=False):
        payload = {**reconciliation, "detail": detail, "errorStatus": error_status, "paidStarted": paid_started}
        if reconciliation_required:
            payload["reconciliationRequired"] = True
        try:
            update(stage, retain_lock=retain_lock, check_cancel=False, **payload)
        except PyMongoError as db_error:
            LOGGER.error("Could not persist marketplace job status (%s).", type(db_error).__name__)
            try:
                fallback = {"$set": {"stage": stage, **payload}}
                if not retain_lock:
                    fallback["$unset"] = {"active": ""}
                jobs.update_one({"_id": job_id, "owner": owner}, fallback)
            except PyMongoError:
                LOGGER.error("Fallback marketplace status write failed.")

    try:
        if is_cancelled():
            raise JobCancelled()
        if cached is not None:
            records, title, provenance = cached
            update("cached", retrievedCount=len(records))
        elif provider_name == "EnrichedNow":
            provider = EnrichedClient(settings.token)
            rows, run = provider.collect(
                plan, settings, update, job_id, on_paid_start=mark_paid_started, on_run=record_enriched_run,
            )
            try:
                records, title, listing, source_reviews = normalize_records(
                    rows, product, plan.limit, run["providerFinishedAt"],
                )
            except AcquisitionError as error:
                if paid_started and error.status != 404:
                    raise AcquisitionError(error.status, error.detail, uncertain=True) from error
                raise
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
                if is_cancelled():
                    raise JobCancelled()
                reserve_budget(ledger, settings, apify_read_only=True)
                rows, run = provider.collect_completed(plan, settings, product, update)
            else:
                if settings.local_pilot:
                    provider.preflight_pilot(settings)
                    if is_cancelled():
                        raise JobCancelled()
                    reserve_budget(ledger, settings)
                rows, run = provider.collect(
                    plan, settings, update, on_paid_start=mark_paid_started, on_run=record_apify_run,
                )
            try:
                records, title, listing = normalize_reviews(rows, product, plan.limit, redact_reviewers=settings.local_pilot)
            except AcquisitionError as error:
                if paid_started and error.status != 404:
                    raise AcquisitionError(error.status, error.detail, uncertain=True) from error
                raise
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
        result["analysisSource"] = analysis_source
        if source_reviews:
            for review in [*result["analyzedReviews"], *result.get("unassessedReviews", [])]:
                review["sourceReview"] = source_reviews[review["review_id"]]
        result.update(id=job_id, reviewAcquisition=provenance)
        update("saving")
        if is_cancelled():
            raise JobCancelled()
        collection.insert_one({"_id": job_id, "owner": owner, **result})
        if is_cancelled():
            collection.delete_one({"_id": job_id, "owner": owner})
            db.ai_summaries.delete_many({"owner": owner, "analysisIds": job_id})
            raise JobCancelled()
        update("complete", analysisId=job_id, check_cancel=False)
    except JobCancelled:
        detail = (
            "This retrieval was cancelled after starting a provider request. Check the provider run history before retrying."
            if paid_started
            else "This retrieval was cancelled before starting a provider request."
        )
        persist_terminal("cancelled", retain_lock=paid_started, detail=detail, error_status=409,
                         reconciliation_required=paid_started)
    except AcquisitionError as error:
        uncertain = paid_started and (error.uncertain or error.status == 504)
        detail = f"{error.detail} Check the provider run history before retrying." if uncertain else error.detail
        persist_terminal("failed", retain_lock=uncertain, detail=detail, error_status=error.status,
                         reconciliation_required=uncertain)
    except Exception as error:
        # Provider exceptions may carry request or response objects with private headers.
        LOGGER.error("Marketplace acquisition failed (%s).", type(error).__name__)
        detail = (
            "ReviewTrust could not finish the marketplace analysis after starting the provider request. "
            "Check the provider run history before retrying."
            if paid_started
            else "ReviewTrust could not save the marketplace analysis."
        )
        persist_terminal("failed", retain_lock=paid_started, detail=detail, error_status=503,
                         reconciliation_required=paid_started)
    finally:
        if provider is not None:
            provider.close()


def job_document(job_id, owner, product, plan, timeout, provider_name="Apify", *, start_epoch=0,
                 analysis_source="website"):
    return {
        "_id": job_id, "owner": owner, "stage": "queued", "provider": provider_name, "active": True,
        "marketplace": product.marketplace, "productId": product.product_id, "productKey": product_key(product),
        "reviewLimit": plan.limit, "historyEpoch": start_epoch, "analysisSource": analysis_source,
        "deadline": time.time() + timeout + 90,
        "expiresAt": datetime.now(timezone.utc) + timedelta(days=1),
    }


def product_key(product):
    return f"{product.site}:{product.product_id}"


def pilot_settings_for_product(settings, product):
    if settings.completed_asin and settings.completed_asin != product.product_id:
        return replace(settings, completed_run_id=None)
    return settings
