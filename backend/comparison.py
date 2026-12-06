import csv
from io import BytesIO, StringIO
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from .reports import ai_summary_rows, analysis_source_label, language_rows, safe_cell


FIELDS = (
    "id", "productName", "productId", "marketplace", "inputSource", "analysisSource", "isDemoDataset", "provenance",
    "analysisDate", "modelName", "modelDataset", "datasetDigest", "scoringVersion", "screening",
    "totalReviews", "trustScore", "originalRating", "adjustedRating", "classificationCounts.suspicious", "languageCoverage",
    "sentimentCounts", "suspiciousPatternCounts", "positiveTopics", "negativeTopics",
    "reviewArchive.sourceName", "reviewArchive.sourceUrl", "reviewArchive.productUrl", "reviewArchive.collectionPeriod",
    "reviewArchive.reviewDateFrom", "reviewArchive.reviewDateThrough", "reviewArchive.archivedReviewCount",
    "reviewArchive.datasetChecksum", "reviewArchive.release", "reviewAcquisition.sourceName",
    "reviewAcquisition.productUrl", "reviewAcquisition.retrievedAt", "reviewAcquisition.listingReviewCount",
    "reviewAcquisition.listingImageUrl", "reviewAcquisition.sampleScope", "reviewAcquisition.partial",
    "reviewAcquisition.providerReason",
    "reviewAcquisition.acquisitionMode", "reviewAcquisition.providerFinishedAt",
)
PROJECTION = {"_id": 0, **dict.fromkeys(FIELDS, 1)}

PATTERNS = (
    ("duplicateCount", "Near-duplicate text"),
    ("ratingMismatchCount", "Rating and sentiment mismatch"),
    ("burstCount", "Unusual review timing"),
    ("unusualReviewerCount", "Unusual reviewer activity"),
    ("extremeSentimentCount", "Extreme sentiment"),
    ("promotionalLanguageCount", "Promotional or repetitive language"),
)
INTERPRETATION = "These experimental indicators describe the reviewed samples. Product quality requires separate evidence."


def source_kind(item):
    if item.get("reviewArchive"):
        return "Historical archive"
    if acquisition := item.get("reviewAcquisition"):
        if acquisition.get("acquisitionMode") == "completed-run":
            return "Completed Apify run"
        return "Marketplace retrieval"
    return "Demonstration" if item.get("isDemoDataset") else item.get("inputSource") or "Unknown"


def method(item):
    policy = item.get("screening") or {}
    return item.get("scoringVersion"), policy.get("method"), policy.get("threshold")


def source_signature(item):
    archive = item.get("reviewArchive") or {}
    acquisition = item.get("reviewAcquisition") or {}
    return source_kind(item), archive.get("datasetChecksum") or acquisition.get("sourceName") or item.get("provenance")


def comparison_notes(left, right):
    warnings = []
    left_model, right_model = [(item.get("modelName"), item.get("datasetDigest")) for item in (left, right)]
    if not all(left_model) or not all(right_model) or left_model != right_model:
        warnings.append("The model versions differ or could not be confirmed.")
    if method(left) != method(right) or not method(left)[0] or not method(right)[0]:
        warnings.append("The scoring methods or screening cutoffs differ or could not be confirmed.")
    kinds = {source_kind(left), source_kind(right)}
    if "Historical archive" in kinds and kinds & {"Marketplace retrieval", "Completed Apify run"}:
        warnings.append("This comparison pairs historical reviews with a marketplace retrieval from a different collection period.")
    elif source_signature(left) != source_signature(right):
        warnings.append("The review sources differ. Their collection methods or time periods may differ.")

    coverage = [item.get("languageCoverage") or {} for item in (left, right)]
    if all(item.get("received", 0) > 0 for item in coverage):
        unassessed, translated = (
            abs(coverage[0][key] / coverage[0]["received"] - coverage[1][key] / coverage[1]["received"])
            for key in ("unassessed", "translated")
        )
        if unassessed >= .25 or translated >= .25:
            warnings.append("Translation or assessment coverage differs by at least 25 percentage points.")

    small, large = sorted(item.get("totalReviews") or 0 for item in (left, right))
    if not small:
        warnings.append("At least one analysis has no available review sample.")
    elif large >= 2 * small and large - small >= 20:
        warnings.append("Sample coverage differs substantially. One analysis includes at least twice as many reviews.")
    else:
        archives = [item.get("reviewArchive") or {} for item in (left, right)]
        if (archives[0].get("datasetChecksum") and
                archives[0]["datasetChecksum"] == archives[1].get("datasetChecksum") and
                all((archive.get("archivedReviewCount") or 0) > 0 for archive in archives)):
            low, high = sorted(item["totalReviews"] / archive["archivedReviewCount"]
                               for item, archive in zip((left, right), archives))
            if high >= 2 * low and high - low >= .25:
                warnings.append("Sample coverage differs substantially as a share of the usable reviews in the archive.")

    if (left.get("productId") and left["productId"] == right.get("productId") and
            left.get("marketplace") == right.get("marketplace")):
        warnings.append("Both analyses share a marketplace product identifier. They may describe the same listing.")

    def flagged(item):
        return (item.get("classificationCounts") or {}).get("suspicious")

    if small and all(flagged(item) is not None for item in (left, right)):
        insight = (f"The screening flagged {flagged(left)} of {left['totalReviews']} reviews for Product A "
                   f"and {flagged(right)} of {right['totalReviews']} for Product B.")
        if not warnings:
            difference = 100 * (flagged(left) / left["totalReviews"] - flagged(right) / right["totalReviews"])
            if abs(difference) >= .05:
                higher = "A" if difference > 0 else "B"
                insight += f" Product {higher} had a {abs(difference):.1f} percentage point higher flagged share in these samples."
    else:
        insight = "A flagged review count is unavailable for at least one sample."
    return insight, warnings


def comparison_report(left, right, format_name, ai_summary=None):
    def display(value):
        return "Unavailable" if value is None or value == "" else str(value)

    def metric(value, suffix):
        return f"{value:.2f}{suffix}" if value is not None else None

    language_placeholders = [(label, None) for label, _ in
                             language_rows(left.get("languageCoverage") or right.get("languageCoverage"))]

    def aggregate_rows(item):
        archive = item.get("reviewArchive") or {}
        acquisition = item.get("reviewAcquisition") or {}
        count = (item.get("classificationCounts") or {}).get("suspicious")
        total = item.get("totalReviews")
        sentiment = item.get("sentimentCounts") or {}
        patterns = item.get("suspiciousPatternCounts") or {}
        dates = [archive.get("reviewDateFrom"), archive.get("reviewDateThrough")]
        rows = [
            ("Product", item.get("productName")),
            ("Analysis ID", item.get("id")),
            ("Marketplace", item.get("marketplace")),
            ("Analysis source", analysis_source_label(item)),
            ("Product ID", item.get("productId")),
            ("Product URL", archive.get("productUrl") or acquisition.get("productUrl")),
            ("Experimental Product Trust Score", metric(item.get("trustScore"), "/100")),
            ("Original sample rating", metric(item.get("originalRating"), "/5")),
            ("Experimental adjusted rating", metric(item.get("adjustedRating"), "/5")),
            ("Analyzed reviews", total),
            ("Flagged for review", count),
            ("Flagged percentage", metric(100 * count / total, "%") if total and count is not None else None),
            ("Source type", source_kind(item)),
            ("Review data source", archive.get("sourceName") or acquisition.get("sourceName") or item.get("provenance") or item.get("inputSource")),
            ("Archive source URL", archive.get("sourceUrl")),
            ("Archive release", archive.get("release")),
            ("Reported collection period", archive.get("collectionPeriod")),
            ("Review dates in sample", " to ".join(dates) if all(dates) else None),
            ("Retrieved at (UTC)", acquisition.get("retrievedAt")),
            ("Original collection finished (UTC)", acquisition.get("providerFinishedAt")
             if acquisition.get("acquisitionMode") == "completed-run" else None),
            ("Marketplace sample scope", acquisition.get("sampleScope")),
            ("Partial retrieval", "Yes" if acquisition.get("partial") else None),
            ("Provider reason", acquisition.get("providerReason")),
            ("Usable reviews in archive", archive.get("archivedReviewCount")),
            ("Marketplace listing review count", acquisition.get("listingReviewCount")),
            ("Analysis date (UTC)", item.get("analysisDate")),
            ("Model", item.get("modelName")),
            ("Model training dataset", item.get("modelDataset")),
            ("Model training dataset SHA-256", item.get("datasetDigest")),
            ("Scoring version", method(item)[0]),
            ("Screening method", method(item)[1]),
            ("Screening cutoff (/100)", method(item)[2]),
        ]
        rows.extend(language_rows(item.get("languageCoverage")) or language_placeholders)
        for label in ("positive", "neutral", "negative"):
            value, percentage = sentiment.get(label), sentiment.get(label + "Pct")
            rows.append((f"{label.title()} sentiment", f"{value} ({percentage:g}%)"
                         if total and value is not None and percentage is not None else None))
        for label, key in (("Positive topics", "positiveTopics"), ("Negative topics", "negativeTopics")):
            words = ", ".join(f"{topic['word']} ({topic['count']})" for topic in item.get(key) or [])
            rows.append((label, words or ("Unavailable in aggregate-only archive" if archive else None)))
        rows.extend((label, patterns.get(key) if total else None) for key, label in PATTERNS)
        return rows

    insight, warnings = comparison_notes(left, right)
    rows = [("Metric", "Product A", "Product B")]
    rows.extend((label, display(a), display(b))
                for (label, a), (_, b) in zip(aggregate_rows(left), aggregate_rows(right)))
    notes = [("Comparison insight", insight), ("Interpretation", INTERPRETATION),
             ("Pattern counts", "Counts reflect observed signals. Missing metadata can limit detection.")]
    notes.extend(("Comparability warning", warning) for warning in warnings)
    if ai_summary:
        notes.extend(ai_summary_rows(ai_summary))
    if format_name == "csv":
        output = StringIO(newline="")
        writer = csv.writer(output)
        writer.writerows(map(safe_cell, row) for row in rows)
        writer.writerows((safe_cell(label), safe_cell(message), "") for label, message in notes)
        return output.getvalue().encode("utf-8-sig")

    output = BytesIO()
    styles = getSampleStyleSheet()
    summary = Table(
        [[Paragraph(escape(value), styles["BodyText"]) for value in row] for row in rows],
        colWidths=(123, 151, 151), repeatRows=1, hAlign="LEFT",
    )
    summary.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                                 ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.whitesmoke, colors.white])]))
    document = SimpleDocTemplate(output, title="ReviewTrust Product Comparison", author="ReviewTrust")
    document.build([
        Paragraph("ReviewTrust Product Comparison", styles["Title"]),
        *(Paragraph(f"<b>{label}</b> — {escape(message)}", styles["BodyText"]) for label, message in notes),
        Spacer(1, 12), summary,
    ])
    return output.getvalue()
