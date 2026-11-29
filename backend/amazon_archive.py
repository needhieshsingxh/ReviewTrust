"""Process-local, exact ASIN index for the pinned Amazon.com research archive."""

import csv
import hashlib
import heapq
import json
import re
import zlib
from dataclasses import dataclass, field
from datetime import date
from functools import lru_cache
from io import TextIOWrapper
from pathlib import Path
from threading import Lock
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
CATALOG_LIMIT = 25
SITE = "amazon.com"
ASIN = re.compile(r"[A-Z0-9]{10}")
COLUMNS = {"asin", "asin_url", "product_url", "review_id", "review_text", "review_rating", "review_date", "product_title"}


@dataclass
class ProductRows:
    seen: set = field(default_factory=set)
    sample: list = field(default_factory=list)
    first_date: date = date.max
    latest_title: tuple = (date.min, "", "")


@dataclass(frozen=True)
class ArchiveIndex:
    products: dict
    catalog: tuple
    counts: dict


_index_lock = Lock()
_cached_index = None


def file_stamp(path):
    stat = path.stat()
    return stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns


@lru_cache(maxsize=8192)
def us_asin(url):
    try:
        observed = normalize_marketplace_url(url)
    except ValueError:
        return None
    return observed.product_id if observed.site == SITE else None


def build_index(path):
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != ARCHIVE_SHA256:
            raise ValueError("The Amazon archive checksum differs from the documented release.")
        stream.seek(0)
        try:
            return read_archive(stream)
        except (csv.Error, KeyError) as error:
            raise ValueError("The Amazon archive CSV could not be read.") from error


def read_archive(stream):
    groups = {}
    found_asins = set()
    rows = 0
    with ZipFile(stream) as archive, archive.open("public_reviews_dataset_cleaned.csv") as contents:
        reader = csv.reader(TextIOWrapper(contents, encoding="utf-8-sig", newline=""))
        header = next(reader, [])
        positions = {name: index for index, name in enumerate(header)}
        if len(header) != len(positions) or not COLUMNS <= positions.keys():
            raise ValueError("The Amazon archive is missing required columns.")
        for row in reader:
            rows += 1
            if len(row) != len(header):
                continue
            asin = row[positions["asin"]]
            if not ASIN.fullmatch(asin):
                continue
            found_asins.add(asin)
            if asin != us_asin(row[positions["asin_url"]]) and asin != us_asin(row[positions["product_url"]]):
                continue
            group = groups.get(asin)
            if group is None:
                group = groups[asin] = ProductRows()
            identity = row[positions["review_id"]].strip()
            if not identity or identity in group.seen:
                continue
            try:
                record = Review(
                    review_id=identity, product_id=asin, review_text=row[positions["review_text"]],
                    rating=row[positions["review_rating"]], review_date=row[positions["review_date"]],
                )
            except ValidationError:
                continue
            group.seen.add(identity)
            group.first_date = min(group.first_date, record.review_date)
            key = (record.review_date, identity)
            if key > group.latest_title[:2]:
                title = row[positions["product_title"]].strip()[:200]
                if title:
                    group.latest_title = (*key, title)
            if len(group.sample) < SAMPLE_LIMIT or key > group.sample[0][:2]:
                item = (*key, record.review_text, record.rating)
                if len(group.sample) < SAMPLE_LIMIT:
                    heapq.heappush(group.sample, item)
                else:
                    heapq.heapreplace(group.sample, item)
    return pack_index(groups, rows, len(found_asins))


def pack_index(groups, rows, raw_products):
    products = {}
    catalog = []
    distinct_reviews = set()
    for asin, group in groups.items():
        if not group.sample:
            continue
        ordered = sorted(group.sample, reverse=True)
        title = group.latest_title[2] or f"Amazon product {asin}"
        entry = {
            "asin": asin, "name": title, "url": f"https://www.amazon.com/dp/{asin}",
            "reviewCount": len(group.seen), "reviewDateFrom": group.first_date.isoformat(),
            "reviewDateThrough": ordered[0][0].isoformat(),
        }
        payload = [(posted.isoformat(), identity, body, rating) for posted, identity, body, rating in ordered]
        products[asin] = (entry, zlib.compress(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode(), level=1))
        catalog.append(entry)
        distinct_reviews.update(group.seen)
    catalog.sort(key=lambda entry: (-entry["reviewCount"], entry["asin"]))
    return ArchiveIndex(products, tuple(catalog), {
        "archiveRows": rows, "archiveAsins": raw_products, "supportedProducts": len(products),
        "usableReviews": sum(entry["reviewCount"] for entry in catalog), "uniqueReviewIds": len(distinct_reviews),
        "productsWithFullSample": sum(entry["reviewCount"] >= SAMPLE_LIMIT for entry in catalog),
    })


def get_index(path=None):
    global _cached_index
    path = (path or ARCHIVE).resolve()
    with _index_lock:
        stamp = file_stamp(path)
        if _cached_index is not None and _cached_index[:2] == (path, stamp):
            return _cached_index[2]
        index = build_index(path)
        if file_stamp(path) != stamp:
            raise ValueError("The Amazon archive changed while building its index.")
        _cached_index = path, stamp, index
        return index


def catalog(search="", offset=0):
    index = get_index()
    query = search.casefold().strip()
    if "://" in query:
        try:
            product = normalize_marketplace_url(search.strip())
        except ValueError:
            matched = []
        else:
            match = index.products.get(product.product_id) if product.site == SITE else None
            matched = [match[0]] if match else []
    elif query:
        terms = query.split()
        matched = []
        for item in index.catalog:
            text = f"{item['asin']} {item['name']}".casefold()
            if all(term in text for term in terms):
                matched.append(item)
    else:
        matched = index.catalog
    return {
        **index.counts, "sourceName": SOURCE, "collectionPeriod": COLLECTION, "sampleLimit": SAMPLE_LIMIT,
        "entries": matched[offset:offset + CATALOG_LIMIT], "matchedProducts": len(matched),
        "previousOffset": max(0, offset - CATALOG_LIMIT) if offset else None,
        "nextOffset": offset + CATALOG_LIMIT if offset + CATALOG_LIMIT < len(matched) else None,
    }


def lookup(product, path=None):
    if product.site != SITE:
        return None
    match = get_index(path).products.get(product.product_id)
    if match is None:
        return None
    entry, packed = match
    records = [
        Review(review_id=identity, product_id=product.product_id, review_text=body, rating=rating, review_date=posted)
        for posted, identity, body, rating in json.loads(zlib.decompress(packed))
    ]
    return records, entry["name"], {
        "sourceName": SOURCE, "sourceUrl": SOURCE_URL,
        "release": RELEASE, "collectionPeriod": COLLECTION, "datasetChecksum": ARCHIVE_SHA256,
        "productUrl": product.url, "archivedReviewCount": entry["reviewCount"],
        "reviewDateFrom": records[-1].review_date.isoformat(),
        "reviewDateThrough": records[0].review_date.isoformat(),
    }
