import csv
import io
import json
import re
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

from pydantic import ValidationError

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


def normalize_marketplace_url(raw_url):
    """Canonicalize known product paths without fetching the submitted URL."""
    message = "Enter a full HTTPS Amazon or Flipkart product URL."
    if len(raw_url) > 2048 or re.search(r"[\x00-\x20\x7f\\]", raw_url):
        raise ValueError(message)
    try:
        url = urlsplit(raw_url)
        host = url.hostname
        if url.scheme != "https" or url.username is not None or url.password is not None or url.port is not None:
            raise ValueError(message)
    except ValueError as error:
        raise ValueError(message) from error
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
