import csv
import hashlib
import io
import json
import re
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit

import httpx
from pydantic import ValidationError

from .marketplaces import SHORT_LINKS
from .schemas import MAX_FILE_BYTES, MAX_REVIEWS, Review

COLUMNS = {
    "reviewtext": "review_text", "text": "review_text", "review": "review_text",
    "rating": "rating", "stars": "rating", "score": "rating",
    "reviewid": "review_id", "id": "review_id",
    "reviewdate": "review_date", "date": "review_date",
    "reviewerid": "reviewer_id", "userid": "reviewer_id", "author": "reviewer_id",
    "productid": "product_id", "helpfulvotes": "helpful_votes",
    "verifiedpurchase": "verified_purchase",
}
AMAZON_HOSTS = {
    f"{prefix}amazon.{domain}"
    for prefix in ("", "www.")
    for domain in ("in", "com", "co.uk", "ca", "com.au", "de", "fr", "it", "es", "co.jp")
}
FLIPKART_HOSTS = {"flipkart.com", "www.flipkart.com"}
FLIPKART_ID = re.compile(r"[A-Za-z0-9]{8,32}")

# Only retailer product paths are eligible for provider requests.
NEW_PRODUCT_PATHS = {
    "walmart.com": ("Walmart", r"/ip/(?:[A-Za-z0-9._%~-]+/)?([0-9]{1,20})/?", None),
    "target.com": ("Target", r"/p/(?:[A-Za-z0-9._%~-]+/)?-/A-([0-9]{4,12})/?", "preselect"),
    "wayfair.com": ("Wayfair", r"/(?:[A-Za-z0-9_-]+/)+pdp/[A-Za-z0-9._%~-]+-([a-zA-Z]{1,6}[0-9]{4,15})\.html/?", "piid"),
    "meesho.com": ("Meesho", r"/[A-Za-z0-9._%~-]+/p/([A-Za-z0-9]{4,16})/?", None),
    "nykaa.com": ("Nykaa", r"/(?:[A-Za-z0-9._%~-]+/)?p/([0-9]{4,16})/?", "skuId"),
}



def read_csv(content):
    if len(content) > MAX_FILE_BYTES:
        raise ValueError("Upload a CSV of 2 MB or less.")
    try:
        reader = csv.reader(io.StringIO(content.decode("utf-8-sig"), newline=""), strict=True)
        header = next(reader, [])
        columns = [COLUMNS.get(re.sub(r"[\s_-]", "", name.lower())) for name in header]
        recognized = [name for name in columns if name]
        if len(recognized) != len(set(recognized)):
            raise ValueError("Use a single column for each review field.")
        if not {"review_text", "rating"}.issubset(recognized):
            raise ValueError("CSV requires review_text and rating columns.")

        reviews = []
        for row in reader:
            if not any(field.strip() for field in row):
                continue
            if len(reviews) >= MAX_REVIEWS:
                raise ValueError(f"CSV may contain at most {MAX_REVIEWS} reviews.")
            if len(row) != len(header):
                raise ValueError(f"CSV line {reader.line_num} has a different number of fields than the header.")
            fields = {key: field.strip() for key, field in zip(columns, row) if key and field.strip()}
            try:
                reviews.append(Review.model_validate(fields))
            except ValidationError as error:
                issue = error.errors(include_input=False)[0]
                raise ValueError(f"CSV line {reader.line_num}, {issue['loc'][0]}: {issue['msg']}") from error
        return reviews
    except UnicodeDecodeError as error:
        raise ValueError("Save the CSV as UTF-8 and try again.") from error
    except csv.Error as error:
        raise ValueError(f"Malformed CSV near line {reader.line_num}. Check field quoting and length.") from error


@dataclass(frozen=True)
class MarketplaceProduct:
    marketplace: str
    product_id: str
    url: str
    site: str
    item_id: str


def marketplace_url_parts(raw_url):
    message = "Enter a full HTTPS link to a supported product."
    if len(raw_url) > 2048 or re.search(r"[\x00-\x20\x7f\\]", raw_url):
        raise ValueError(message)
    try:
        url = urlsplit(raw_url)
        if url.scheme != "https" or url.username is not None or url.password is not None or url.port is not None:
            raise ValueError(message)
    except ValueError as error:
        raise ValueError(message) from error
    return url


def normalize_marketplace_url(raw_url):
    """Canonicalize known product paths without fetching the submitted URL."""
    url = marketplace_url_parts(raw_url)
    host = url.hostname
    if host in AMAZON_HOSTS:
        match = re.fullmatch(
            r"/(?:[A-Za-z0-9._%~-]+/)?(?:dp|gp/product|gp/aw/d|product-reviews)/([A-Za-z0-9]{10})(?:/[^/]+)*/?",
            url.path,
        )
        if match:
            asin = match[1].upper()
            domain = host.removeprefix("www.")
            return MarketplaceProduct("Amazon", asin, f"https://www.{domain}/dp/{asin}", domain, asin)
        raise ValueError("Use a full Amazon product URL with a 10-character ASIN, such as /dp/ASIN.")
    if host in FLIPKART_HOSTS:
        pids = parse_qs(url.query, keep_blank_values=True).get("pid", [])
        match = re.fullmatch(r"/(?:([A-Za-z0-9._%~-]+)/)?(?:p|product-reviews)/(itm[A-Za-z0-9]{5,29})/?", url.path)
        if not match or len(pids) > 1 or (pids and not FLIPKART_ID.fullmatch(pids[0])):
            raise ValueError("Use a Flipkart product URL containing /p/itm… and optionally one valid pid.")
        item = match[2].lower()
        pid = pids[0].upper() if pids else None
        slug = match[1] if match[1] and re.fullmatch(r"[A-Za-z0-9_-]+", match[1]) else "product"
        canonical = f"https://www.flipkart.com/{slug}/p/{item}"
        if pid:
            canonical += "?" + urlencode({"pid": pid})
        return MarketplaceProduct("Flipkart", pid or item.upper(), canonical, "flipkart.com", item.upper())
    if host in {"myntra.com", "www.myntra.com"}:
        match = re.fullmatch(r"(/(?:[A-Za-z0-9._%~-]+/){1,6}([0-9]{4,12})/buy)/?", url.path)
        if match:
            return MarketplaceProduct("Myntra", match[2], f"https://www.myntra.com{match[1]}", "myntra.com", match[2])
        raise ValueError("Use a Myntra product URL ending in /<style-id>/buy.")
    if host in {"aliexpress.com", "www.aliexpress.com", "m.aliexpress.com"}:
        match = re.fullmatch(r"/item/([0-9]{8,20})\.html/?", url.path)
        if match:
            ident = match[1]
            return MarketplaceProduct("AliExpress", ident, f"https://www.aliexpress.com/item/{ident}.html",
                                      "aliexpress.com", ident)
        raise ValueError("Use an AliExpress product URL containing /item/<product-id>.html.")
    site = host.removeprefix("www.") if host else ""
    if site in NEW_PRODUCT_PATHS:
        marketplace, pattern, variant_key = NEW_PRODUCT_PATHS[site]
        match = re.fullmatch(pattern, url.path, re.ASCII)
        variants = parse_qs(url.query, keep_blank_values=True).get(variant_key, []) if variant_key else []
        if not match or len(variants) > 1 or (variants and not re.fullmatch(r"[0-9]{1,20}", variants[0])):
            raise ValueError(f"Open the product page on {marketplace} and paste its full link.")
        item = match[1].upper() if site == "wayfair.com" else match[1].lower()
        if site == "target.com" and variants:
            if not re.fullmatch(r"[0-9]{4,12}", variants[0]):
                raise ValueError("Use a Target product link with a valid selected item number.")
            item = variants[0]
        suffix = "?" + urlencode({variant_key: variants[0]}) if variants else ""
        product_id = f"{item}:{variants[0]}" if variants and site != "target.com" else item
        return MarketplaceProduct(
            marketplace, product_id,
            f"https://www.{site}{url.path.rstrip('/')}{suffix}", site, item,
        )
    raise ValueError("Enter a full HTTPS link to a supported product.")


def resolve_marketplace_url(raw_url, *, before_redirect=lambda: None, transport=None):
    """Expand recognized share links using redirect headers from fixed hosts only."""
    parsed = marketplace_url_parts(raw_url)
    if parsed.hostname not in SHORT_LINKS:
        return normalize_marketplace_url(raw_url)
    site, _ = SHORT_LINKS[parsed.hostname]
    message = "Could not open this share link. Open it in your browser and paste the full product URL."
    before_redirect()
    with httpx.Client(timeout=httpx.Timeout(3, connect=2), follow_redirects=False,
                      trust_env=False, transport=transport) as client:
        for _ in range(3):
            rule = SHORT_LINKS.get(parsed.hostname)
            if rule is None or rule[0] != site or not re.fullmatch(rule[1], parsed.path):
                raise ValueError(message)
            try:
                with client.stream("GET", f"https://{parsed.hostname}{parsed.path}") as response:
                    if response.status_code not in {301, 302, 303, 307, 308} or not response.headers.get("location"):
                        raise ValueError(message)
                    target = urljoin(parsed.geturl(), response.headers["location"])
            except httpx.HTTPError as error:
                raise ValueError(message) from error
            parsed = marketplace_url_parts(target)
            if parsed.hostname not in SHORT_LINKS:
                product = normalize_marketplace_url(target)
                if product.site != site:
                    raise ValueError(message)
                return product
    raise ValueError(message)


def marketplace_product(raw_url):
    product = normalize_marketplace_url(raw_url)
    return product.marketplace, product.product_id


def load_snapshot(root: Path, marketplace, product_id):
    directory = root / marketplace.lower()
    metadata_path = directory / f"{product_id}.json"
    reviews_path = directory / f"{product_id}.csv"
    if not metadata_path.is_file() or not reviews_path.is_file():
        raise FileNotFoundError(
            f"No permitted review snapshot is configured for {marketplace} product {product_id}. "
            "Attach an authorized review CSV or use manual entry."
        )
    with metadata_path.open(encoding="utf-8") as stream:
        metadata = json.load(stream)
    if not isinstance(metadata, dict):
        raise ValueError("Snapshot metadata must be a JSON object.")
    name = metadata.get("source")
    if not isinstance(name, str) or not name.strip() or len(name) > 200:
        raise ValueError("Snapshot metadata must identify its source.")
    with reviews_path.open("rb") as stream:
        reviews = read_csv(stream.read(MAX_FILE_BYTES + 1))
    return reviews, name.strip()


def load_historical_snapshot(root: Path, product: MarketplaceProduct):
    """Load one operator-installed, exact-listing historical sample without network access."""
    entry = root / product.site / product.item_id / product.product_id
    manifest = entry / "manifest.json"
    if not manifest.is_file():
        raise LookupError("No licensed historical reviews are installed for this exact product or variant.")
    with manifest.open("rb") as stream:
        content = stream.read(8193)
    metadata = json.loads(content) if len(content) <= 8192 else None
    required = ("productUrl", "source", "sourceUrl", "licenseUrl", "release", "collectedOn", "sha256")
    if not isinstance(metadata, dict) or any(
        not isinstance(metadata.get(key), str) or not metadata[key].strip() for key in required
    ):
        raise ValueError("Incomplete historical review manifest.")
    if any(len(metadata[key]) > 200 or not metadata[key].isprintable() for key in ("source", "release")):
        raise ValueError("Invalid historical source or release.")
    for key in ("sourceUrl", "licenseUrl"):
        doc = urlsplit(metadata[key])
        if doc.scheme != "https" or not doc.hostname or doc.username is not None or doc.password is not None:
            raise ValueError("Historical source and license references must be HTTPS URLs.")
    source_product = normalize_marketplace_url(metadata["productUrl"])
    if (source_product.site, source_product.item_id, source_product.product_id) != (
        product.site, product.item_id, product.product_id
    ):
        raise ValueError("Historical manifest identifies a different listing or variant.")
    collected = date.fromisoformat(metadata["collectedOn"])
    if collected.isoformat() != metadata["collectedOn"] or collected > date.today():
        raise ValueError("Historical collection date must be an ISO date on or before today.")
    with (entry / "reviews.csv").open("rb") as stream:
        content = stream.read(MAX_FILE_BYTES + 1)
    if len(content) > MAX_FILE_BYTES or hashlib.sha256(content).hexdigest() != metadata["sha256"]:
        raise ValueError("Historical review content did not match its manifest.")
    reviews = read_csv(content)
    if not reviews or any(
        not review.product_id or review.product_id.upper() != product.product_id
        or not review.review_date or review.review_date > collected for review in reviews
    ):
        raise ValueError("Historical review rows must match the listing and have valid dates through collection.")
    dates = [review.review_date for review in reviews]
    return reviews, {
        "sourceName": metadata["source"], "sourceUrl": metadata["sourceUrl"], "licenseUrl": metadata["licenseUrl"],
        "release": metadata["release"], "collectionPeriod": collected.isoformat(),
        "datasetChecksum": metadata["sha256"], "productUrl": product.url, "archivedReviewCount": len(reviews),
        "reviewDateFrom": min(dates).isoformat(), "reviewDateThrough": max(dates).isoformat(),
    }
