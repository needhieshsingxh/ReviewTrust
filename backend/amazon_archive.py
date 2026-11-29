"""Exact product lookup in the locally installed, pinned Amazon research archive."""

import csv
import hashlib
import heapq
from functools import lru_cache
from io import TextIOWrapper
from pathlib import Path
from zipfile import ZipFile

from pydantic import ValidationError

from .intake import normalize_marketplace_url
from .schemas import Review

ARCHIVE = Path(__file__).resolve().parent / "datasets" / "amazon-2026.csv.zip"
ARCHIVE_SHA256 = "d8021fa8adb8664324eee2645d14a740e182ec778ef2be423f804a5fa4c5e7a8"
SOURCE = "Hollenbeck Amazon review research archive"
SOURCE_URL = "https://github.com/bretthollenbeck/fake-reviews-data"
RELEASE = "March 2026"
COLLECTION = "2019–2020 (last main scrape June 15, 2020)"
SAMPLE_LIMIT = 50
SITE = "amazon.com"


@lru_cache(maxsize=2)
def file_digest(path, stat):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def matches_site(row, positions, product):
    for column in ("asin_url", "product_url"):
        url = row[positions[column]]
        try:
            observed = normalize_marketplace_url(url)
        except ValueError:
            continue
        if observed.product_id == product.product_id and observed.site == product.site:
            return True
    return False


def matching_rows(reader, positions, product, match):
    seen = set()
    for row in reader:
        if len(row) != len(positions) or row[positions["asin"]] != product.product_id:
            continue
        identity = row[positions["review_id"]].strip()
        if not identity or identity in seen or not matches_site(row, positions, product):
            continue
        try:
            record = Review(
                review_id=identity,
                product_id=product.product_id,
                review_text=row[positions["review_text"]],
                rating=row[positions["review_rating"]],
                review_date=row[positions["review_date"]],
            )
        except ValidationError:
            continue
        seen.add(identity)
        match["count"] += 1
        yield record, row[positions["product_title"]].strip()[:200]


def lookup(product, path=None):
    path = path or ARCHIVE
    if file_digest(path, path.stat()) != ARCHIVE_SHA256:
        raise ValueError("The Amazon archive checksum differs from the documented release.")
    match = {"count": 0}
    with ZipFile(path) as archive, archive.open("public_reviews_dataset_cleaned.csv") as stream:
        reader = csv.reader(TextIOWrapper(stream, encoding="utf-8-sig", newline=""))
        positions = {name: index for index, name in enumerate(next(reader, []))}
        sample = heapq.nlargest(
            SAMPLE_LIMIT, matching_rows(reader, positions, product, match),
            key=lambda pair: (pair[0].review_date, pair[0].review_id),
        )
    if not sample:
        return None
    records = [review for review, _ in sample]
    title = next((title for _, title in sample if title), f"Amazon product {product.product_id}")
    return records, title, {
        "sourceName": SOURCE, "sourceUrl": SOURCE_URL,
        "release": RELEASE, "collectionPeriod": COLLECTION, "datasetChecksum": ARCHIVE_SHA256,
        "productUrl": product.url, "archivedReviewCount": match["count"],
        "reviewDateFrom": records[-1].review_date.isoformat(),
        "reviewDateThrough": records[0].review_date.isoformat(),
    }
