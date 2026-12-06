import json
import logging
import os
import re
import sys
import threading
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from threading import BoundedSemaphore, Lock
from typing import Annotated, Callable, Literal
from urllib.parse import urlsplit
from uuid import uuid4
from zipfile import BadZipFile

import joblib
from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from pymongo import DESCENDING, MongoClient, ReturnDocument, timeout as mongo_timeout
from pymongo.errors import DuplicateKeyError, PyMongoError

from .acquisition_jobs import (
    cached_reviews, job_document, pilot_settings_for_product, reserve_budget, run_marketplace_job, stores,
)
from .ai import metadata as ai_metadata
from .ai_cache import cached_summary, create_summary, delete_summaries
from . import amazon_archive
from .apify_reviews import AcquisitionError, ApifySettings, choose_provider, local_pilot_enabled
from .auth import (
    Owner, Settings, account_owner, digest, extension_account, extension_origin_from_env, initialize_indexes,
    rate_limit, require_account, router as auth_router,
)
from .comparison import PROJECTION as COMPARISON_PROJECTION, comparison_report
from .enrichednow_reviews import EnrichedSettings, choose_enriched
from .google_login import router as google_router
from .indic_translation import model_path as indic_model_path
from .intake import load_historical_snapshot, load_snapshot, normalize_marketplace_url, read_csv, resolve_marketplace_url
from .marketplaces import MARKETPLACE_ADAPTERS
from .multilingual import analyze_multilingual, clear_translation_cache, external_configured, warmup_local_translator
from .reports import csv_report, pdf_report
from .schemas import MAX_FILE_BYTES, ManualInput, Review, prepare_reviews
from .screening import load_study, policy_for_artifact

LOGGER = logging.getLogger(__name__)
BACKEND = Path(__file__).resolve().parent
BODY_LIMIT = 4_000_000
ANALYSIS_ID = re.compile(r"[a-f0-9]{32}")
EXTENSION_REQUEST_ID = re.compile(r"^[a-f0-9]{32}$")
EXTENSION_MARKETPLACES = {
    "amazon.in", "flipkart.com", "aliexpress.com", "walmart.com", "target.com", "wayfair.com",
    "meesho.com", "nykaa.com",
}
LOCAL_ANALYSIS_SLOTS = BoundedSemaphore(3)


@dataclass(frozen=True)
class MarketplaceRequester:
    owner: str
    source: str
    extension: bool


def marketplace_requester(request: Request, scope: str):
    if request.headers.get("authorization"):
        user = extension_account(request, scope)
        return MarketplaceRequester(account_owner(user), "browser_extension", True)
    user = require_account(request)
    return MarketplaceRequester(account_owner(user), "website", False)


def marketplace_read_requester(request: Request):
    return marketplace_requester(request, "marketplace:read")


def marketplace_analysis_requester(request: Request):
    return marketplace_requester(request, "marketplace:analyze")


def extension_read_owner(request: Request):
    return account_owner(extension_account(request, "marketplace:read"))


MarketplaceReadRequester = Annotated[MarketplaceRequester, Depends(marketplace_read_requester)]
MarketplaceAnalysisRequester = Annotated[MarketplaceRequester, Depends(marketplace_analysis_requester)]
ExtensionReadOwner = Annotated[str, Depends(extension_read_owner)]


class LimitRequestBody:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] != "POST":
            await self.app(scope, receive, send)
            return

        path = scope["path"]
        if path.startswith("/api/analyze/"):
            limit, detail = BODY_LIMIT, "Request exceeds 4 MB. Reduce the review batch."
        elif path.startswith("/api/auth/") or path == "/api/analyses/delete" or path.endswith("/ai-summary"):
            limit, detail = 16_384, "Request exceeds 16 KB."
        else:
            await self.app(scope, receive, send)
            return

        buffer = bytearray()
        more = True
        while more:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            buffer.extend(message.get("body", b""))
            if len(buffer) > limit:
                response = JSONResponse({"detail": detail}, status_code=413)
                await response(scope, receive, send)
                return
            more = message.get("more_body", False)

        body_delivered = False

        async def replay():
            nonlocal body_delivered
            if body_delivered:
                return await receive()
            body_delivered = True
            return {"type": "http.request", "body": bytes(buffer), "more_body": False}

        await self.app(scope, replay, send)


def load_bundle(artifact):
    if not artifact.is_file():
        return None
    try:
        bundle = joblib.load(artifact)
        if "model" not in bundle or "evaluation" not in bundle:
            raise ValueError("Missing model or evaluation")
        return bundle
    except Exception:
        LOGGER.exception("The trained model artifact %s could not be loaded.", artifact.name)
        return None


@asynccontextmanager
async def lifespan(app):
    app.state.auth = Settings.from_env()
    app.state.auth_ready = False
    app.state.storage_ready = False
    app.state.storage_lock = Lock()
    directory = BACKEND / "artifacts"
    paths = {"ott": directory / "model.joblib", "amazon": directory / "amazon-model.joblib"}
    studies = {name: load_bundle(path) for name, path in paths.items()}
    configured = os.environ.get("REVIEWTRUST_MODEL")
    amazon = studies["amazon"]
    use_amazon = amazon and amazon["evaluation"].get("recommendedForDeployment")
    active_study = "amazon" if use_amazon else "ott"
    bundle = studies[active_study]
    artifact = paths[active_study]

    if configured:
        artifact = Path(configured)
        known_study = next((name for name, known in paths.items() if known.resolve() == artifact.resolve()), None)
        bundle = studies[known_study] if known_study else load_bundle(artifact)
        if bundle is not None:
            study = bundle["evaluation"].get("study", "ott")
            if study in studies:
                studies[study] = bundle
    app.state.bundle = bundle
    app.state.screening_study = load_study()
    app.state.screening = policy_for_artifact(app.state.screening_study, artifact if bundle else None)
    app.state.evaluations = {name: entry["evaluation"] for name, entry in studies.items() if entry is not None}
    client = MongoClient(
        os.environ.get("REVIEWTRUST_MONGO_URI", "mongodb://127.0.0.1:27017"),
        serverSelectionTimeoutMS=2000,
    )
    app.state.collection = client[os.environ.get("REVIEWTRUST_MONGO_DB", "reviewtrust")]["analyses"]
    if not storage_ready(app.state, 5):
        LOGGER.warning("Could not initialize MongoDB at startup. Readiness will retry.")
    warmup_env = os.environ.get("REVIEWTRUST_INDIC_WARMUP")
    should_warm = (
        warmup_env.strip().lower() in {"1", "true", "yes"}
        if warmup_env is not None
        else ("unittest" not in sys.modules and "pytest" not in sys.modules)
    )
    if should_warm and (indic_model_path() / "model.bin").is_file():
        threading.Thread(target=warmup_local_translator, name="indic-warmup", daemon=True).start()
    try:
        yield
    finally:
        client.close()


def storage_ready(state, deadline):
    collection = state.collection
    db = collection.database
    try:
        with mongo_timeout(deadline):
            if not db.client.admin.command("ping").get("ok"):
                return False
            if state.storage_ready:
                return True
            if not state.storage_lock.acquire(blocking=False):
                return False
            try:
                if not state.storage_ready:
                    initialize_indexes(db)
                    collection.create_index([("owner", 1), ("analysisDate", DESCENDING), ("_id", DESCENDING)])
                    jobs, ledger = stores(collection)
                    jobs.create_index([("owner", 1), ("productKey", 1)], unique=True,
                                      partialFilterExpression={"active": True})
                    for temporary in (jobs, ledger, db.ai_summaries, db.analysis_progress, db.cancelled_analyses):
                        temporary.create_index("expiresAt", expireAfterSeconds=0)
                    db.ai_summaries.create_index([("owner", 1), ("analysisIds", 1)])
                    state.auth_ready = True
                    state.storage_ready = True
                return True
            finally:
                state.storage_lock.release()
    except PyMongoError:
        return False


app = FastAPI(title="ReviewTrust", version="1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[extension_origin_from_env()],
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type", "X-ReviewTrust-Request-ID"],
    expose_headers=["Retry-After"],
    max_age=600,
)
app.add_middleware(LimitRequestBody)
app.include_router(auth_router)
app.include_router(google_router)


@app.middleware("http")
async def private_responses(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "private, no-store"
    if request.url.path.startswith("/api/auth/"):
        response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.exception_handler(RequestValidationError)
async def invalid_input(_request, exception):
    errors = []
    for issue in exception.errors()[:5]:
        location = " › ".join(f"row {part + 1}" if isinstance(part, int) else str(part) for part in issue["loc"])
        errors.append(f"{location}: {issue['msg']}")
    return JSONResponse({"detail": " ".join(errors)}, status_code=422)


@app.exception_handler(PyMongoError)
async def database_unavailable(_request, _exception):
    return JSONResponse(
        {"detail": "History storage is unavailable. Check the MongoDB connection and try again."},
        status_code=503,
    )


def require_model(request):
    bundle = request.app.state.bundle
    if bundle is None:
        raise HTTPException(503, "Train the Ott baseline or Amazon research model as documented in the README, then restart FastAPI.")
    return bundle


def begin_analysis(request: Request, owner: Owner):
    rate_limit(request, "analysis-intake", email=owner, limit=60, account_limit=15, per_account_only=True)
    identity = request.headers.get("x-reviewtrust-progress")
    if identity and not ANALYSIS_ID.fullmatch(identity):
        raise HTTPException(422, "Invalid analysis progress identifier.")
    progress = request.app.state.collection.database.analysis_progress
    key = f"{owner}:{identity}"

    def update(stage):
        if identity:
            progress.update_one({"_id": key, "owner": owner}, {"$set": {
                "stage": stage, "expiresAt": datetime.now(timezone.utc) + timedelta(minutes=15),
            }}, upsert=True)

    if not LOCAL_ANALYSIS_SLOTS.acquire(blocking=False):
        raise HTTPException(429, "Local analysis is busy. Wait for an analysis to finish and try again.",
                            headers={"Retry-After": "5"})
    try:
        update("validating")
        yield update
    finally:
        LOCAL_ANALYSIS_SLOTS.release()


LocalProgress = Annotated[Callable[[str], None], Depends(begin_analysis)]


@app.get("/api/analysis-progress/{identity}")
def analysis_progress(request: Request, owner: Owner, identity: str):
    if not ANALYSIS_ID.fullmatch(identity):
        raise HTTPException(404, "Analysis progress is unavailable.")
    progress = request.app.state.collection.database.analysis_progress.find_one(
        {"_id": f"{owner}:{identity}", "owner": owner}, {"_id": 0, "stage": 1},
    )
    if not progress:
        raise HTTPException(404, "Analysis progress is unavailable.")
    return progress


def current_history_epoch(db, owner):
    record = db.history_state.find_one({"_id": owner}, {"epoch": 1})
    return record["epoch"] if record else 0


def bump_history_epoch(db, owner):
    record = db.history_state.find_one_and_update(
        {"_id": owner}, {"$inc": {"epoch": 1}}, upsert=True, return_document=ReturnDocument.AFTER,
    )
    return record["epoch"]


def analysis_cancelled(db, owner, start_epoch, analysis_id=None):
    if current_history_epoch(db, owner) != start_epoch:
        return True
    if analysis_id and db.cancelled_analyses.find_one({"_id": f"{owner}:{analysis_id}"}, {"_id": 1}):
        return True
    return False


def save_analysis(request, owner, records, *, progress, archive=None, allow_external=False, **metadata):
    try:
        reviews = prepare_reviews(records)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    db = request.app.state.collection.database
    start_epoch = current_history_epoch(db, owner)
    raw_identity = request.headers.get("x-reviewtrust-progress")
    progress_id = raw_identity if raw_identity and ANALYSIS_ID.fullmatch(raw_identity) else None

    def guarded_progress(stage):
        if analysis_cancelled(db, owner, start_epoch, progress_id):
            progress("cancelled")
            raise HTTPException(409, "Analysis was cancelled because history was cleared.")
        progress(stage)

    if analysis_cancelled(db, owner, start_epoch, progress_id):
        progress("cancelled")
        raise HTTPException(409, "Analysis was cancelled because history was cleared.")
    analysis_source = metadata.pop("analysis_source", "website")
    result = analyze_multilingual(
        reviews, require_model(request), owner=owner, screening=request.app.state.screening,
        allow_external=allow_external and archive is None,
        progress=guarded_progress,
        remote_budget=lambda: rate_limit(
            request, "external-translation", email=owner, limit=20, account_limit=5, per_account_only=True,
        ),
        **metadata,
    )
    result["analysisSource"] = analysis_source
    if archive:
        # Keep derived results only. The research release does not separately license review-text redistribution.
        result.update(reviewArchive=archive, analyzedReviews=[], unassessedReviews=[], positiveTopics=[], negativeTopics=[])
    result["id"] = uuid4().hex
    guarded_progress("saving")
    request.app.state.collection.insert_one({"_id": result["id"], "owner": owner, **result})
    if analysis_cancelled(db, owner, start_epoch, progress_id):
        request.app.state.collection.delete_one({"_id": result["id"], "owner": owner})
        delete_summaries(request, owner, [result["id"]])
        progress("cancelled")
        raise HTTPException(409, "Analysis was cancelled because history was cleared.")
    progress("saved")
    return result


def load_analysis(request, owner, analysis_id):
    if not ANALYSIS_ID.fullmatch(analysis_id):
        raise HTTPException(404, "Analysis was not found in your history.")
    result = request.app.state.collection.find_one(
        {"_id": analysis_id, "owner": owner}, {"_id": 0, "owner": 0},
    )
    if result is None:
        raise HTTPException(404, "Analysis was not found in your history.")
    return result


def parse_upload(file):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(422, "Upload a file with a .csv extension.")
    try:
        return read_csv(file.file.read(MAX_FILE_BYTES + 1))
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


@app.get("/api/health")
def health(request: Request):
    state = request.app.state
    status = {"modelReady": state.bundle is not None, "mongoReady": storage_ready(state, 2)}
    return JSONResponse(status, status_code=200 if all(status.values()) else 503)


@app.get("/api/evaluation")
def evaluation(request: Request, study: Literal["active", "ott", "amazon"] = "active"):
    evaluations = request.app.state.evaluations
    if study == "active":
        report = require_model(request)["evaluation"]
        return {
            **report, "availableStudies": list(evaluations), "activeScreening": request.app.state.screening,
            "screeningStudy": request.app.state.screening_study,
        }
    report = evaluations.get(study)
    if report is None:
        raise HTTPException(404, "That research artifact is unavailable. Train the corresponding model and restart FastAPI.")
    return report


@app.post("/api/analyze/manual", status_code=201)
def manual(request: Request, body: ManualInput, owner: Owner, progress: LocalProgress):
    return save_analysis(
        request, owner, body.reviews, source="Manual entry", marketplace="Manual Input",
        product_name=body.productName or "Manual Review Analysis",
        allow_external=body.allowExternalTranslation,
        progress=progress,
    )


@app.get("/api/translation/status")
def translation_status(owner: Owner):
    return {"externalTranslationAvailable": external_configured()}


@app.post("/api/analyze/csv", status_code=201)
def csv_upload(request: Request, owner: Owner, progress: LocalProgress, file: Annotated[UploadFile, File()],
               allowExternalTranslation: Annotated[bool, Form()] = False):
    return save_analysis(
        request, owner, parse_upload(file), source="CSV upload", marketplace="Uploaded CSV",
        product_name="CSV Review Analysis", provenance="User-supplied review CSV",
        allow_external=allowExternalTranslation, progress=progress,
    )


@app.post("/api/analyze/demo", status_code=201)
def demo(request: Request, owner: Owner, progress: LocalProgress):
    with (BACKEND.parent / "data" / "demoReviews.json").open(encoding="utf-8") as stream:
        records = [Review.model_validate(review) for review in json.load(stream)]
    return save_analysis(
        request, owner, records, source="Synthetic demo", marketplace="Demonstration",
        product_name="Demo Wireless Headphones X1", is_demo=True, provenance="Bundled synthetic demo dataset",
        progress=progress,
    )


@app.post("/api/analyze/url", status_code=201)
def url_analysis(
    request: Request, owner: Owner, progress: LocalProgress, url: Annotated[str, Form(max_length=2048)],
    file: Annotated[UploadFile | None, File()] = None,
):
    try:
        product = resolve_product(request, owner, url)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error

    marketplace, product_id = product.marketplace, product.product_id
    if file is not None:
        records = parse_upload(file)
        provenance = "User-supplied permitted CSV associated with this URL"
    else:
        root = Path(os.environ.get("REVIEWTRUST_SNAPSHOTS", BACKEND / "snapshots"))
        try:
            records, provenance = load_snapshot(root, marketplace, product_id)
        except FileNotFoundError as error:
            raise HTTPException(404, str(error)) from error
        except (OSError, ValueError):
            LOGGER.exception("Could not read the configured review snapshot")
            raise HTTPException(503, "The configured review snapshot is invalid. Check its CSV and source metadata.")

    if any(record.product_id and record.product_id.upper() != product_id for record in records):
        raise HTTPException(422, "A CSV product_id differs from the ID in the URL. Upload reviews for this product.")
    return save_analysis(
        request, owner, records, source="Marketplace URL", marketplace=marketplace,
        product_name=f"{marketplace} product {product_id}", product_id=product_id, provenance=provenance,
        progress=progress,
    )


def require_local_archive(request):
    if urlsplit(request.app.state.auth.origin).hostname not in {"localhost", "127.0.0.1", "::1"}:
        raise HTTPException(403, "The historical research archive is available for local demonstrations.")


def read_local_archive(operation, *args):
    try:
        return operation(*args)
    except FileNotFoundError as error:
        raise HTTPException(503, "The Amazon research archive is missing. Install the pinned Amazon ZIP as documented in the README.") from error
    except (OSError, ValueError, BadZipFile):
        LOGGER.exception("Could not load the local Amazon research archive")
        raise HTTPException(503, "The Amazon research archive could not be verified or read. Check the ZIP and its checksum in the README.") from None


@app.get("/api/archive/products")
def archive_products(request: Request, owner: Owner, search: Annotated[str, Query(max_length=2048)] = "",
                     offset: Annotated[int, Query(ge=0, le=100_000)] = 0):
    require_local_archive(request)
    return read_local_archive(amazon_archive.catalog, search, offset)


@app.post("/api/analyze/url/archive", status_code=201)
def archived_url_analysis(request: Request, owner: Owner, progress: LocalProgress,
                          url: Annotated[str, Form(max_length=2048)]):
    require_local_archive(request)
    try:
        product = normalize_marketplace_url(url.strip())
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    if product.site != amazon_archive.SITE:
        raise HTTPException(422, "This archive covers Amazon.com listings. Use an Amazon.com example or select a different review source.")

    require_model(request)
    progress("archive-lookup")
    match = read_local_archive(amazon_archive.lookup, product)
    if match is None:
        raise HTTPException(404, f"Historical reviews are unavailable for ASIN {product.product_id}. Search the supported Amazon.com catalog.")
    records, title, archive = match
    return save_analysis(
        request, owner, records, archive=archive, source="Historical Amazon archive",
        marketplace=product.marketplace, product_name=title, product_id=product.product_id,
        provenance=f"{amazon_archive.SOURCE} · {amazon_archive.COLLECTION}",
        progress=progress,
    )


def resolve_product(request, owner, url):
    return resolve_marketplace_url(url.strip(), before_redirect=lambda: rate_limit(
        request, "marketplace-share-link", email=owner, account_limit=15, per_account_only=True,
    ))


def live_retrieval_enabled():
    return os.environ.get("REVIEWTRUST_LIVE_RETRIEVAL_ENABLED", "").strip().lower() == "true"


def select_live_provider(request, site):
    selected = os.environ.get("REVIEWTRUST_LIVE_PROVIDER", "auto").strip().lower()
    if selected not in {"auto", "apify", "enrichednow"}:
        raise AcquisitionError(503, "Set REVIEWTRUST_LIVE_PROVIDER to auto, apify or enrichednow.")
    peer = request.client.host if request.client else None
    pilot = (site == "amazon.in" and selected != "enrichednow"
             and local_pilot_enabled(request.app.state.auth.origin, peer))
    if site == "amazon.com":
        raise AcquisitionError(503, "Amazon US reviews are unavailable. Use Manual Reviews or CSV Upload.")
    scraper = MARKETPLACE_ADAPTERS[site].scraper
    if not pilot and scraper and (selected == "enrichednow" or
            (selected == "auto" and os.environ.get("ENRICHEDNOW_API_KEY", "").strip())):
        settings = EnrichedSettings.from_env()
        if not settings.token:
            raise AcquisitionError(503, "EnrichedNow is missing its backend API key.")
        return "EnrichedNow", settings
    if selected == "enrichednow" or (scraper and site not in {"amazon.in", "flipkart.com"}):
        raise AcquisitionError(503, "The review provider for this marketplace is unavailable.")
    settings = ApifySettings.from_env(local_pilot=pilot)
    if not settings.token:
        raise AcquisitionError(503, "Apify is missing its backend API token.")
    task = {
        "flipkart.com": settings.flipkart_task, "myntra.com": settings.myntra_task,
        "meesho.com": settings.meesho_task, "nykaa.com": settings.nykaa_task,
    }
    if site in task and not task[site]:
        raise AcquisitionError(503, "No Apify review task is configured for this marketplace.")
    return "Apify", settings


def configured_live_source(request, site, product=None, *, check_storage=True):
    if not live_retrieval_enabled():
        raise AcquisitionError(503, "Live review retrieval is currently disabled.")
    provider_name, settings = select_live_provider(request, site)
    product = product or normalize_marketplace_url(_example_url_for_site(site))
    plan = choose_enriched(settings, product) if provider_name == "EnrichedNow" else choose_provider(settings, product)
    model = require_model(request)
    if (model["evaluation"].get("study") != "amazon"
            or model["evaluation"].get("selectedModel") != "Logistic Regression"
            or request.app.state.screening != {"method": "ml-only", "threshold": 49, "source": "Amazon validation"}):
        raise AcquisitionError(503, "Live retrieval requires the released Amazon Logistic Regression artifact at cutoff 49.")
    if check_storage and not request.app.state.storage_ready and not storage_ready(request.app.state, 2):
        raise AcquisitionError(503, "Analysis storage is initializing. Try again in a moment.")
    return provider_name, settings, plan


def _example_url_for_site(site):
    examples = {
        "amazon.in": "https://www.amazon.in/dp/B08N5WRWNW",
        "flipkart.com": "https://www.flipkart.com/product/p/itm12345678",
        "myntra.com": "https://www.myntra.com/tops/brand/product/27950524/buy",
        "meesho.com": "https://www.meesho.com/example/p/1a2b3c",
        "nykaa.com": "https://www.nykaa.com/example/p/1234567",
        "aliexpress.com": "https://www.aliexpress.com/item/1005001234567890.html",
        "walmart.com": "https://www.walmart.com/ip/123456",
        "target.com": "https://www.target.com/p/example/-/A-12345678",
        "wayfair.com": "https://www.wayfair.com/brand/pdp/example-abcd1234.html",
    }
    return examples[site]


@app.get("/api/analyze/url/sources")
def url_sources(request: Request, requester: MarketplaceReadRequester):
    live_sources = {}
    storage_available = request.app.state.storage_ready or storage_ready(request.app.state, 2)
    for site in MARKETPLACE_ADAPTERS:
        if not storage_available:
            live_sources[site] = {"live": False, "reason": "Analysis storage is unavailable."}
        else:
            try:
                provider, settings, plan = configured_live_source(request, site, check_storage=False)
                live_sources[site] = {"live": True, "provider": provider, "reviewLimit": plan.limit}
            except AcquisitionError as error:
                live_sources[site] = {"live": False, "reason": error.detail}
    return JSONResponse({
        "historical": bool(os.environ.get("REVIEWTRUST_HISTORICAL_REVIEWS", "").strip()),
        "marketplaces": [
            {"site": site, "label": adapter.label, "shortHosts": [host for host, _ in adapter.short_links],
             **live_sources[site]}
            for site, adapter in MARKETPLACE_ADAPTERS.items()
        ],
    }, headers={"Cache-Control": "private, no-store"})


@app.get("/api/extension/availability")
def extension_availability(request: Request, owner: ExtensionReadOwner,
                           url: Annotated[str, Query(max_length=2048)]):
    try:
        product = resolve_product(request, owner, url)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    if product.site not in EXTENSION_MARKETPLACES:
        raise HTTPException(422, "This marketplace is not supported by the ReviewTrust extension.")
    try:
        provider, _settings, plan = configured_live_source(request, product.site, product)
        available = True
        detail = None
    except AcquisitionError as error:
        provider, plan, available, detail = None, None, False, error.detail
    return {
        "marketplace": product.marketplace,
        "site": product.site,
        "productId": product.product_id,
        "productUrl": product.url,
        "available": available,
        "provider": provider,
        "reviewLimit": plan.limit if plan else None,
        "detail": detail,
    }


@app.post("/api/analyze/url/historical", status_code=201)
def historical_url_analysis(request: Request, owner: Owner, progress: LocalProgress,
                            url: Annotated[str, Form(max_length=2048)]):
    try:
        product = resolve_product(request, owner, url)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    if product.site not in {"amazon.in", "flipkart.com"}:
        raise HTTPException(422, "Hosted historical lookup supports Amazon India and Flipkart product URLs.")
    root = os.environ.get("REVIEWTRUST_HISTORICAL_REVIEWS", "").strip()
    if not root:
        raise HTTPException(503, "A licensed historical review source has not been installed.")
    progress("archive-lookup")
    try:
        records, archive = load_historical_snapshot(Path(root), product)
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    except (OSError, ValueError, RecursionError) as error:
        LOGGER.warning("Could not verify the installed historical review sample (%s).", type(error).__name__)
        raise HTTPException(503, "The historical review sample could not be verified.") from error
    return save_analysis(
        request, owner, records, archive=archive, source="Hosted historical reviews", marketplace=product.marketplace,
        product_name=f"{product.marketplace} product {product.product_id}", product_id=product.product_id,
        provenance=f"{archive['sourceName']} · {archive['release']} · collected {archive['collectionPeriod']}",
        progress=progress,
    )


@app.post("/api/analyze/url/live", status_code=202)
def start_live_analysis(
    request: Request, background: BackgroundTasks, requester: MarketplaceAnalysisRequester,
    url: Annotated[str, Form(max_length=2048)],
):
    owner = requester.owner
    try:
        product = resolve_product(request, owner, url)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    request_id = request.headers.get("x-reviewtrust-request-id")
    if requester.extension and not EXTENSION_REQUEST_ID.fullmatch(request_id or ""):
        raise HTTPException(422, "The extension analysis request ID is invalid.")

    state = request.app.state
    try:
        if product.site not in MARKETPLACE_ADAPTERS:
            raise AcquisitionError(422, "Use a product link from a supported marketplace.")
        if requester.extension and product.site not in EXTENSION_MARKETPLACES:
            raise AcquisitionError(422, "This marketplace is not supported by the ReviewTrust extension.")
        if request_id:
            request_key = digest(f"{owner}:{request_id}")
            stored_request = state.collection.database.extension_requests.find_one(
                {"_id": request_key, "owner": owner},
            )
            if stored_request:
                if stored_request["productKey"] != f"{product.site}:{product.product_id}":
                    raise AcquisitionError(409, "This extension request ID was already used for a different product.")
                saved_job = stores(state.collection)[0].find_one({"_id": stored_request["jobId"], "owner": owner})
                if saved_job is None:
                    raise AcquisitionError(409, "The previous extension request expired. Start a new analysis.")
                return public_job(saved_job)
        provider_name, settings, plan = configured_live_source(request, product.site, product)
        enriched = provider_name == "EnrichedNow"
        pilot = not enriched and settings.local_pilot
        if pilot:
            settings = pilot_settings_for_product(settings, product)
            plan = choose_provider(settings, product)
        jobs, ledger = stores(state.collection)
        start_epoch = current_history_epoch(state.collection.database, owner)
        job_id = uuid4().hex
        job = job_document(
            job_id, owner, product, plan, settings.run_timeout, provider_name, start_epoch=start_epoch,
            analysis_source=requester.source,
        )
        active = {"owner": owner, "productKey": job["productKey"], "active": True}
        if existing := jobs.find_one(active):
            if request_id:
                remember_extension_request(
                    state.collection.database, owner, request_id, existing["productKey"], existing["_id"],
                )
            return public_job(existing)
        rate_limit(request, "marketplace-intake", email=owner, limit=60, account_limit=15, per_account_only=True)
        if request_id:
            registered = remember_extension_request(
                state.collection.database, owner, request_id, job["productKey"], job_id,
            )
            if registered:
                return public_job(registered)
        try:
            jobs.insert_one(job)
        except DuplicateKeyError:
            existing = jobs.find_one(active)
            if existing is None:
                raise AcquisitionError(409, "A previous retrieval just finished. Check history or submit the product again.") from None
            if request_id:
                state.collection.database.extension_requests.update_one(
                    {"_id": digest(f"{owner}:{request_id}"), "owner": owner, "jobId": job_id},
                    {"$set": {"jobId": existing["_id"]}},
                )
            return public_job(existing)
        try:
            previous = None if enriched else cached_reviews(state.collection, owner, product, plan, settings)
            if previous is None and not pilot:
                reserve_budget(ledger, settings, enriched_units=plan.run_units if enriched else None)
        except AcquisitionError as error:
            jobs.update_one({"_id": job_id, "owner": owner}, {"$set": {
                "stage": "failed", "detail": error.detail, "errorStatus": error.status,
            }, "$unset": {"active": ""}})
            raise
    except AcquisitionError as error:
        raise HTTPException(error.status, error.detail) from error

    background.add_task(run_marketplace_job, state, job_id, owner, product, plan, settings, previous,
                        provider_name=provider_name, start_epoch=start_epoch)
    return queued_job(job)


def remember_extension_request(db, owner, request_id, product_key, job_id):
    record = {
        "_id": digest(f"{owner}:{request_id}"), "owner": owner, "requestId": request_id,
        "productKey": product_key, "jobId": job_id,
        "expiresAt": datetime.now(timezone.utc) + timedelta(days=1),
    }
    try:
        db.extension_requests.insert_one(record)
    except DuplicateKeyError:
        existing = db.extension_requests.find_one({"_id": record["_id"], "owner": owner})
        if existing is None or existing["productKey"] != product_key:
            raise AcquisitionError(409, "This extension request ID was already used for a different product.")
        job = db["marketplace_jobs"].find_one({"_id": existing["jobId"], "owner": owner})
        if job is None:
            raise AcquisitionError(409, "The extension request is already being registered. Retry with the same request ID.")
        return job
    return None


def queued_job(job):
    return {"id": job["_id"], "stage": job.get("stage", "queued"),
            **{key: job[key] for key in ("marketplace", "provider", "productId", "reviewLimit") if key in job}}


def public_job(job):
    public = ("marketplace", "provider", "productId", "reviewLimit", "providerStatus", "retrievedCount",
              "analysisId", "detail", "errorStatus", "reconciliationRequired")
    return {"id": job["_id"], "stage": job.get("stage", "queued"),
            **{key: job[key] for key in public if key in job}}


@app.get("/api/marketplace/jobs/{job_id}")
def live_status(request: Request, requester: MarketplaceReadRequester, job_id: str):
    return live_status_for_owner(request, requester.owner, job_id)


@app.get("/api/extension/requests/{request_id}")
def extension_request_status(request: Request, owner: ExtensionReadOwner, request_id: str):
    if not EXTENSION_REQUEST_ID.fullmatch(request_id):
        raise HTTPException(404, "This extension request was not found.")
    record = request.app.state.collection.database.extension_requests.find_one(
        {"_id": digest(f"{owner}:{request_id}"), "owner": owner},
        {"jobId": 1},
    )
    if record is None:
        raise HTTPException(404, "This extension request was not found.")
    return extension_job_for_owner(request, owner, record["jobId"])


@app.get("/api/extension/jobs/{job_id}")
def extension_live_status(request: Request, owner: ExtensionReadOwner, job_id: str):
    return extension_job_for_owner(request, owner, job_id)


def extension_job_for_owner(request: Request, owner: str, job_id: str):
    job = live_status_for_owner(request, owner, job_id)
    public = (
        "id", "stage", "marketplace", "productId", "reviewLimit", "providerStatus",
        "retrievedCount", "analysisId", "detail", "errorStatus", "reconciliationRequired",
    )
    return {key: job[key] for key in public if key in job}


def live_status_for_owner(request: Request, owner: str, job_id: str):
    if not ANALYSIS_ID.fullmatch(job_id):
        raise HTTPException(404, "This retrieval job was not found.")
    collection = request.app.state.collection
    jobs, _ = stores(collection)
    job = jobs.find_one({"_id": job_id, "owner": owner})
    if job is None:
        raise HTTPException(404, "This retrieval job was not found.")
    public = ("stage", "marketplace", "productId", "reviewLimit", "provider", "providerStatus",
              "providerRunId", "providerCostUsd", "providerUnits", "providerReason",
              "retrievedCount", "analysisId", "detail", "errorStatus", "reconciliationRequired")
    result = {"id": job_id, **{key: job[key] for key in public if key in job}}
    if job["stage"] == "complete" and not collection.find_one({"_id": job_id, "owner": owner}, {"_id": 1}):
        raise HTTPException(404, "This retrieval result was deleted from your history.")
    if job.get("cancelled") and job["stage"] not in {"complete", "failed", "cancelled"}:
        paid = bool(job.get("paidStarted") or job.get("providerRunId"))
        result.update(
            stage="cancelled",
            errorStatus=409,
            reconciliationRequired=paid,
            detail=(
                "This retrieval was cancelled after starting a provider request. Check the provider run history before retrying."
                if paid
                else "This retrieval was cancelled."
            ),
        )
        return result
    if job["stage"] not in {"complete", "failed", "cancelled"} and not job.get("cancelled") and (
        job["stage"] == "screening" or time.time() >= job["deadline"]
    ):
        # Recover a completed analysis even if saving the final progress update failed.
        saved = collection.find_one({"_id": job_id, "owner": owner}, {"totalReviews": 1})
        if saved:
            result.update(stage="complete", analysisId=job_id, retrievedCount=saved["totalReviews"])
        elif time.time() >= job["deadline"]:
            result.update(stage="failed", errorStatus=504,
                          detail="The retrieval exceeded its time limit. Check the provider's runs before retrying.")
    return result


@app.get("/api/extension/session")
def extension_session(request: Request):
    user = extension_account(request, "marketplace:read")
    return {"user": {
        "id": user["_id"], "name": user["name"], "email": user["email"],
        "method": "google" if "googleSub" in user else "password",
    }}


@app.get("/api/extension/analyses/{analysis_id}")
def extension_analysis(request: Request, owner: ExtensionReadOwner, analysis_id: str):
    if not ANALYSIS_ID.fullmatch(analysis_id):
        raise HTTPException(404, "Analysis was not found in your history.")
    fields = (
        "id", "productName", "marketplace", "trustScore", "totalReviews", "classificationCounts",
        "languageCoverage", "reviewAcquisition", "analysisDate", "analysisSource",
    )
    result = request.app.state.collection.find_one(
        {"_id": analysis_id, "owner": owner}, {"_id": 0, **dict.fromkeys(fields, 1)},
    )
    if result is None:
        raise HTTPException(404, "Analysis was not found in your history.")
    return result


@app.post("/api/marketplace/jobs/{job_id}/cancel")
def cancel_live_job(request: Request, owner: Owner, job_id: str):
    if not ANALYSIS_ID.fullmatch(job_id):
        raise HTTPException(404, "This retrieval job was not found.")
    collection = request.app.state.collection
    db = collection.database
    jobs, _ = stores(collection)
    job = jobs.find_one({"_id": job_id, "owner": owner})
    if job is None:
        raise HTTPException(404, "This retrieval job was not found.")
    if job["stage"] == "complete":
        raise HTTPException(409, "This retrieval already finished.")
    if job["stage"] not in {"failed", "cancelled"}:
        mark_cancelled_ids(db, owner, [job_id], reason="user-cancelled")
    return live_status_for_owner(request, owner, job_id)


HistoryMarketplace = Literal["Amazon", "Flipkart", "Myntra", "AliExpress", "Walmart", "Target", "Wayfair", "Meesho", "Nykaa",
                             "Manual Input", "Uploaded CSV", "Demonstration"]


@app.get("/api/analyses")
def history(
    request: Request, owner: Owner, offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
    search: Annotated[str, Query(max_length=100)] = "", marketplace: HistoryMarketplace | None = None,
    start: date | None = None, end: date | None = None,
):
    if start and end and start > end:
        raise HTTPException(422, "The start date must be on or before the end date.")
    filters = {"owner": owner}
    if value := search.strip():
        match = {"$regex": re.escape(value), "$options": "i"}
        filters["$or"] = [{"productName": match}, {"productId": match}]
    if marketplace:
        filters["marketplace"] = marketplace
    if start or end:
        filters["analysisDate"] = {}
        if start:
            filters["analysisDate"]["$gte"] = start.isoformat()
        if end:
            filters["analysisDate"]["$lte"] = end.isoformat() + "\uffff"
    fields = (
        "id", "productName", "marketplace", "inputSource", "analysisSource", "analysisDate", "trustScore",
        "totalReviews",
    )
    projection = {"_id": 0, **dict.fromkeys(fields, 1)}
    cursor = request.app.state.collection.find(filters, projection)
    entries = list(cursor.sort([("analysisDate", DESCENDING), ("_id", DESCENDING)]).skip(offset).limit(26))
    return {"entries": entries[:25], "nextOffset": offset + 25 if len(entries) > 25 else None}


AnalysisId = Annotated[str, Field(pattern=r"^[a-f0-9]{32}$", min_length=32, max_length=32)]


@app.get("/api/analyses/comparison/options")
def comparison_options(
    request: Request, owner: Owner, offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
    include: Annotated[list[AnalysisId] | None, Query(max_length=2)] = None,
):
    collection = request.app.state.collection
    cursor = collection.find({"owner": owner}, COMPARISON_PROJECTION)
    entries = list(cursor.sort([("analysisDate", DESCENDING), ("_id", DESCENDING)]).skip(offset).limit(26))
    remaining = set(include or []) - {entry["id"] for entry in entries[:25]}
    included = list(collection.find({"owner": owner, "_id": {"$in": list(remaining)}}, COMPARISON_PROJECTION)) if remaining else []
    return JSONResponse(
        {"entries": entries[:25], "included": included, "nextOffset": offset + 25 if len(entries) > 25 else None},
        headers={"Cache-Control": "private, no-store"},
    )


def comparison_pair(request, owner, left, right):
    if left == right:
        raise HTTPException(422, "Select two different analyses.")
    records = {item["id"]: item for item in request.app.state.collection.find(
        {"owner": owner, "_id": {"$in": [left, right]}}, COMPARISON_PROJECTION,
    )}
    if len(records) != 2:
        raise HTTPException(404, "At least one analysis was not found in your history.")
    return [records[left], records[right]]


class SummaryConsent(BaseModel):
    consent: Literal[True]


@app.get("/api/analyses/comparison/ai-summary")
def get_comparison_ai_summary(request: Request, owner: Owner, left: AnalysisId, right: AnalysisId):
    items = comparison_pair(request, owner, left, right)
    return ai_metadata(items, cached_summary(request, owner, [left, right]))


@app.post("/api/analyses/comparison/ai-summary")
def generate_comparison_ai_summary(request: Request, owner: Owner, left: AnalysisId, right: AnalysisId, body: SummaryConsent):
    return create_summary(request, owner, comparison_pair(request, owner, left, right))


@app.get("/api/analyses/comparison/report")
def download_comparison(request: Request, owner: Owner, left: AnalysisId, right: AnalysisId, format_name: Literal["csv", "pdf"]):
    first, second = comparison_pair(request, owner, left, right)
    return Response(
        comparison_report(first, second, format_name, cached_summary(request, owner, [left, right])),
        media_type="text/csv" if format_name == "csv" else "application/pdf",
        headers={"Content-Disposition": f'attachment; filename="reviewtrust-comparison.{format_name}"',
                 "Cache-Control": "private, no-store"},
    )


class BulkDelete(BaseModel):
    ids: list[AnalysisId] = Field(min_length=1, max_length=200)


def mark_cancelled_ids(db, owner, ids, *, reason):
    expires = datetime.now(timezone.utc) + timedelta(days=1)
    for analysis_id in ids:
        db.cancelled_analyses.update_one(
            {"_id": f"{owner}:{analysis_id}"},
            {"$set": {"owner": owner, "analysisId": analysis_id, "expiresAt": expires}},
            upsert=True,
        )
    jobs = db["marketplace_jobs"]
    cancelled_jobs = jobs.update_many(
        {"_id": {"$in": ids}, "owner": owner, "stage": {"$nin": ["complete", "failed", "cancelled"]}},
        {"$set": {"cancelled": True, "cancelReason": reason}},
    ).matched_count
    cancelled_progress = db.analysis_progress.update_many(
        {"_id": {"$in": [f"{owner}:{item}" for item in ids]}, "owner": owner, "stage": {"$ne": "saved"}},
        {"$set": {"stage": "cancelled"}},
    ).matched_count
    return cancelled_jobs + cancelled_progress


def delete_history(request, owner, ids=None, *, return_cancelled=False):
    collection = request.app.state.collection
    db = collection.database
    filters = {"owner": owner}
    if ids is not None:
        filters["_id"] = {"$in": ids}
        cancelled = mark_cancelled_ids(db, owner, ids, reason="deleted")
    else:
        bump_history_epoch(db, owner)
        cancelled = db["marketplace_jobs"].update_many(
            {"owner": owner, "stage": {"$nin": ["complete", "failed", "cancelled"]}},
            {"$set": {"cancelled": True, "cancelReason": "history-cleared"}},
        ).matched_count
        cancelled += db.analysis_progress.update_many(
            {"owner": owner, "stage": {"$ne": "saved"}},
            {"$set": {"stage": "cancelled"}},
        ).matched_count
    # Reviews and export inputs are embedded in these documents.
    deleted = collection.delete_many(filters).deleted_count
    delete_summaries(request, owner, ids)
    if deleted or ids is None:
        clear_translation_cache(owner)
    return (deleted, cancelled) if return_cancelled else deleted


@app.delete("/api/analyses")
def clear_history(request: Request, owner: Owner):
    return {"deleted": delete_history(request, owner)}


@app.post("/api/analyses/delete")
def bulk_delete(request: Request, owner: Owner, body: BulkDelete):
    return {"deleted": delete_history(request, owner, list(set(body.ids)))}


@app.delete("/api/analyses/{analysis_id}")
def delete_analysis(request: Request, owner: Owner, analysis_id: str):
    if not ANALYSIS_ID.fullmatch(analysis_id):
        raise HTTPException(404, "Analysis was not found in your history.")
    deleted, cancelled = delete_history(request, owner, [analysis_id], return_cancelled=True)
    if not deleted and not cancelled:
        raise HTTPException(404, "Analysis was not found in your history.")
    return {"deleted": deleted}


@app.get("/api/analyses/{analysis_id}")
def detail(request: Request, owner: Owner, analysis_id: str):
    return load_analysis(request, owner, analysis_id)


@app.get("/api/analyses/{analysis_id}/report/{format_name}")
def download(request: Request, owner: Owner, analysis_id: str, format_name: Literal["csv", "pdf"]):
    result = load_analysis(request, owner, analysis_id)
    if summary := cached_summary(request, owner, [analysis_id]):
        result["aiSummary"] = summary
    content = csv_report(result) if format_name == "csv" else pdf_report(result)
    return Response(
        content, media_type="text/csv" if format_name == "csv" else "application/pdf",
        headers={"Content-Disposition": f'attachment; filename="reviewtrust-{analysis_id}.{format_name}"'},
    )


@app.get("/api/analyses/{analysis_id}/ai-summary")
def get_analysis_ai_summary(request: Request, owner: Owner, analysis_id: AnalysisId):
    item = load_analysis(request, owner, analysis_id)
    return ai_metadata([item], cached_summary(request, owner, [analysis_id]))


@app.post("/api/analyses/{analysis_id}/ai-summary")
def generate_analysis_ai_summary(request: Request, owner: Owner, analysis_id: AnalysisId, body: SummaryConsent):
    return create_summary(request, owner, [load_analysis(request, owner, analysis_id)])
