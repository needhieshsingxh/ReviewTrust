import csv
import json
import unicodedata
from io import BytesIO, StringIO
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from .languages import language_label
from .screening import decision_label


def safe_cell(value):
    if isinstance(value, str):
        for char in unicodedata.normalize("NFKC", value):
            if char in "\t\r\n" or char in "=+-@":
                return "'" + value
            if not char.isspace() and unicodedata.category(char) not in {"Cc", "Cf"}:
                break
    return value


def analysis_source_label(result):
    return "Browser Extension" if result.get("analysisSource") == "browser_extension" else "Website"


COVERAGE_FIELDS = {
    "similarity": "text similarity", "temporal": "temporal cadence",
    "reviewerRatings": "reviewer rating concentration", "reviewerVelocity": "reviewer posting velocity",
}
LANGUAGE_COLUMNS = (
    "detected_language", "language_detector", "translation_status", "translation_provider",
    "translation_model_version", "translated_review_text", "unassessed_reason", "received_reviews",
    "directly_assessed", "translated_and_assessed", "unassessed_reviews",
)


def language_rows(coverage):
    if coverage is None:
        return []
    return [
        ("Received reviews", coverage["received"]),
        ("Directly assessed", coverage["direct"]),
        ("Translated and assessed", coverage["translated"]),
        ("Unassessed reviews", coverage["unassessed"]),
        ("Detected languages", ", ".join(f"{language_label(key)} ({count})" for key, count in coverage["languages"].items())),
        ("Translation provenance", ", ".join(f"{key} ({count})" for key, count in coverage["translators"].items())),
    ]


def ai_summary_rows(summary):
    rows = [("Summary source", summary.get("provider", "Gemini")), ("Summary model", summary["model"]),
            ("Summary generated (UTC)", summary["generatedAt"])]
    for key, label in (
        ("overall", "Overall customer feedback"), ("highlights", "Supporting review references"),
        ("advantages", "Advantages"), ("disadvantages", "Disadvantages"), ("screening", "Screening context"),
        ("belowCutoff", "Feedback below the screening cutoff"), ("patterns", "Observed pattern explanations"),
        ("observations", "Comparison observations"), ("considerations", "Purchasing considerations"),
    ):
        values = summary.get(key) or []
        if isinstance(values, str):
            values = [values]
        for value in values:
            rows.append((label, f'{value["excerpt"]} (review {value["reviewId"]})' if isinstance(value, dict) else value))
    return rows


def ai_summary_paragraphs(summary, styles):
    return [Paragraph("Review summary", styles["Heading2"]), *[
        Paragraph(f"<b>{escape(label)}</b> — {escape(value)}", styles["BodyText"])
        for label, value in ai_summary_rows(summary)
    ]]


def enriched_sample_rows(retrieval):
    return [
        ("Marketplace product URL", retrieval["productUrl"]),
        ("Review provider", f'{retrieval["provider"]} · {retrieval["sourceName"]}'),
        ("Provider run ID", retrieval["providerRunId"]),
        ("Provider run status", retrieval["providerStatus"]),
        ("Units consumed", retrieval["providerUnits"]),
        ("Retrieved at (UTC)", retrieval["retrievedAt"]),
        ("Review rows supplied", retrieval["providerReviewRows"]),
        ("Usable reviews collected", retrieval["retrievedCount"]),
        ("Marketplace listing review count", retrieval.get("listingReviewCount")),
        ("Partial retrieval", "Yes" if retrieval["partial"] else "No"),
        ("Provider reason", retrieval.get("providerReason")),
        ("Sample scope", retrieval["sampleScope"]),
    ]


def csv_report(result):
    screening = result.get("screening")
    retrieval = result.get("reviewAcquisition", {})
    output = StringIO(newline="")
    writer = csv.writer(output)
    if retrieval.get("provider") == "EnrichedNow":
        rows = [
            ("Product name", result["productName"]), ("Marketplace", result["marketplace"]),
            ("Analysis source", analysis_source_label(result)),
            *enriched_sample_rows(retrieval),
            ("Analysis date (UTC)", result["analysisDate"]), ("Screening model", result["modelName"]),
            ("Screening cutoff", screening["threshold"]), ("Analyzed reviews", result["totalReviews"]),
            ("Flagged for review", result["classificationCounts"]["suspicious"]),
            ("Experimental Product Trust Score", result["trustScore"]),
            ("Original sample rating", result["originalRating"]),
            ("Experimental adjusted rating", result["adjustedRating"]),
            *language_rows(result.get("languageCoverage")),
        ]
        writer.writerow(key.lower().replace(" ", "_") for key, _ in rows)
        writer.writerow(safe_cell(value) for _, value in rows)
        return output.getvalue().encode("utf-8-sig")
    if archive := result.get("reviewArchive"):
        language = language_rows(result.get("languageCoverage"))
        writer.writerow((
            "input_source", "analysis_source", "product_url", "product_name", "archive_source", "archive_source_url",
            "archive_release", "collection_period", "archive_sha256", "archived_reviews", "sample_reviews",
            "first_review_date", "last_review_date", "screening_cutoff", "below_threshold", "flagged_for_review",
            "experimental_trust_score", "mean_rating", "experimental_adjusted_rating",
            *(key.lower().replace(" ", "_") for key, _ in language),
        ))
        counts = result["classificationCounts"]
        writer.writerow(map(safe_cell, (
            result["inputSource"], analysis_source_label(result), archive["productUrl"], result["productName"], archive["sourceName"],
            archive["sourceUrl"], archive["release"], archive["collectionPeriod"], archive["datasetChecksum"],
            archive["archivedReviewCount"], result["totalReviews"], archive["reviewDateFrom"],
            archive["reviewDateThrough"], screening["threshold"], counts["likelyGenuine"], counts["suspicious"],
            result["trustScore"], result["originalRating"], result["adjustedRating"], *(value for _, value in language),
        )))
        return output.getvalue().encode("utf-8-sig")
    columns = [
        "review_id", "review_text", "rating", "review_date", "classification",
        "suspicion_score", "ml_score", "heuristic_score", "sentiment", "heuristic_reasons",
        "model_evidence", "product_trust_score", "original_rating", "adjusted_rating", "analysis_source",
        "model_name", "dataset_sha256", "review_source",
        "scoring_version", "screening_method", "screening_cutoff", "screening_decision",
        "indicator_status", "unavailable_heuristics",
    ]
    if retrieval:
        columns.extend(("marketplace_url", "review_provider", "retrieved_at", "provider_review_rows",
                        "retrieved_review_count", "cache_hit", "verified_purchase", "helpful_votes"))
        if retrieval.get("acquisitionMode") == "completed-run":
            columns.extend(("acquisition_mode", "original_collection_finished_at"))
    ai_summary = result.get("aiSummary")
    if ai_summary:
        columns.append("ai_summary_json")
    has_language = "languageCoverage" in result
    if has_language:
        columns.extend(LANGUAGE_COLUMNS)
    writer.writerow(columns)
    for index, review in enumerate(result["analyzedReviews"]):
        coverage = review.get("heuristicCoverage")
        unavailable = " | ".join(label for key, label in COVERAGE_FIELDS.items() if not coverage.get(key)) \
            if coverage is not None else None
        fields = (
            review["review_id"], review["review_text"], review["rating"], review.get("review_date"),
            review["classification"], review["suspicionScore"], review["mlScore"], review["heuristicScore"],
            review["sentiment"], " | ".join(review["mainReasons"]), " | ".join(
                f"{item['term']} ({item['direction']})" for item in review["modelEvidence"]
            ), result["trustScore"], result["originalRating"], result["adjustedRating"],
            result["modelName"], result["datasetDigest"], result["provenance"] or result["inputSource"],
            analysis_source_label(result),
            result.get("scoringVersion", "hybrid-v1"), screening["method"] if screening else "legacy 65/35 hybrid",
            screening["threshold"] if screening else 70, decision_label(review["classification"], screening),
            "Experimental", unavailable,
        )
        if retrieval:
            fields += (
                retrieval["productUrl"], retrieval["sourceName"], retrieval["retrievedAt"], retrieval["providerRows"],
                retrieval["retrievedCount"], retrieval["cacheHit"], review.get("verified_purchase"), review.get("helpful_votes"),
            )
            if retrieval.get("acquisitionMode") == "completed-run":
                fields += ("completed-run", retrieval["providerFinishedAt"])
        if ai_summary:
            fields += (json.dumps(ai_summary, ensure_ascii=False) if index == 0 else "",)
        if has_language:
            fields += language_fields(result, review)
        writer.writerow(map(safe_cell, fields))
    for review in result.get("unassessedReviews", []):
        fields = dict(zip(LANGUAGE_COLUMNS, language_fields(result, review), strict=True))
        fields.update(review_id=review["review_id"], review_text=review["review_text"], rating=review["rating"],
                      review_date=review.get("review_date"), screening_decision="Unassessed",
                      analysis_source=analysis_source_label(result))
        if retrieval.get("acquisitionMode") == "completed-run":
            fields.update(acquisition_mode="completed-run", original_collection_finished_at=retrieval["providerFinishedAt"],
                          review_provider=retrieval["sourceName"], retrieved_at=retrieval["retrievedAt"])
        writer.writerow(safe_cell(fields.get(column)) for column in columns)
    return output.getvalue().encode("utf-8-sig")


def language_fields(result, review):
    info = review.get("languageProcessing") or {}
    coverage = result["languageCoverage"]
    return (info.get("language"), info.get("detector"), info.get("status"), info.get("provider"), info.get("modelVersion"),
            review.get("translatedText"), info.get("reason"), coverage["received"], coverage["direct"],
            coverage["translated"], coverage["unassessed"])


def pdf_report(result):
    def display(value, suffix="", places=0):
        return "Unavailable" if value is None else f"{value:.{places}f}{suffix}"

    screening = result.get("screening")
    output = BytesIO()
    styles = getSampleStyleSheet()
    document = SimpleDocTemplate(output, title="ReviewTrust Analysis Report", author="ReviewTrust")
    rows = [
        ("Product", result["productName"]),
        ("Marketplace", result["marketplace"]),
        ("Analysis source", analysis_source_label(result)),
        ("Review source", result["provenance"] or result["inputSource"]),
        ("Analysis timestamp (UTC)", result["analysisDate"]),
        ("Reviews", result["totalReviews"]),
        ("Experimental product trust score", display(result["trustScore"], "/100", 2)),
        ("Original mean rating", display(result["originalRating"], "/5", 2)),
        ("Experimental adjusted rating", display(result["adjustedRating"], "/5", 2)),
        ("Model", result["modelName"]),
    ]
    if archive := result.get("reviewArchive"):
        rows.extend((
            ("Historical archive release", archive["release"]),
            ("Archive publisher", archive["sourceUrl"]),
            ("Collection period", archive["collectionPeriod"]),
            ("Sample review dates", f"{archive['reviewDateFrom']} to {archive['reviewDateThrough']}"),
            ("Product URL", archive["productUrl"]),
            ("Usable archived reviews", archive["archivedReviewCount"]),
        ))
    cutoff = f"{screening['threshold']}/100 ({screening['source']})" if screening else "70/100"
    rows.append(("Screening rule", f"ML only, cutoff {cutoff}" if screening else f"Historical 65/35 hybrid, cutoff {cutoff}"))
    if retrieval := result.get("reviewAcquisition"):
        if retrieval.get("provider") == "EnrichedNow":
            rows.extend(enriched_sample_rows(retrieval))
        else:
            rows.extend((
                ("Marketplace product URL", retrieval["productUrl"]),
                ("Review provider", retrieval["sourceName"]),
                ("Retrieved at (UTC)", retrieval["retrievedAt"]),
                ("Usable reviews from provider", f"{retrieval['retrievedCount']} of {retrieval['providerRows']}"
                                                 + (" (authorized cache)" if retrieval["cacheHit"] else "")),
            ))
            if retrieval.get("acquisitionMode") == "completed-run":
                rows.extend((("Acquisition mode", "Read from a completed Apify run"),
                             ("Original collection finished (UTC)", retrieval["providerFinishedAt"])))
    if result.get("modelDataset"):
        rows.append(("Training corpus", result["modelDataset"]))
    if result.get("modelPositiveLabel"):
        rows.append(("Model positive label", result["modelPositiveLabel"]))
    rows.extend(language_rows(result.get("languageCoverage")))
    contents = [Paragraph("ReviewTrust Analysis Report", styles["Title"])]
    summary = Table(
        [[Paragraph(escape(str(value)), styles["BodyText"]) for value in row] for row in rows],
        colWidths=(160, 280), hAlign="LEFT",
    )
    summary.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                                 ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.whitesmoke, colors.white])]))
    if screening:
        method_note = (
            "The experimental trust score is 100 minus the mean ML score. The adjusted rating is "
            "the mean rating below the cutoff. Heuristics are supplementary and missing observations "
            "do not change the ML decision. These screening outputs do not establish review authenticity."
        )
    else:
        method_note = (
            "This historical analysis used the provisional 65% model / 35% heuristic fusion. "
            "Its adjusted rating used the historical Likely Genuine band."
        )
    contents.extend((summary, Spacer(1, 14), Paragraph(method_note, styles["BodyText"])))
    if result.get("languageCoverage"):
        contents.append(Paragraph(
            "Indicators use assessed reviews only. Translations are screened by an English-trained classifier. "
            "Multilingual generalization remains experimentally unvalidated.", styles["BodyText"],
        ))
    if result["isDemoDataset"]:
        contents.append(Paragraph("This analysis uses the bundled synthetic demonstration dataset.", styles["BodyText"]))
    if archive:
        contents.append(Paragraph(
            "This report uses a historical research sample. Some reviews may overlap training data. "
            "The report presents aggregate screening results.", styles["BodyText"],
        ))

    counts = result["classificationCounts"]
    if screening:
        count_text = f"Below threshold {counts['likelyGenuine']} | Flagged for review {counts['suspicious']}"
    else:
        count_text = f"Likely Genuine {counts['likelyGenuine']} | Uncertain {counts['uncertain']} | Suspicious {counts['suspicious']}"
    contents.append(Paragraph(count_text, styles["BodyText"]))
    if retrieval and retrieval.get("provider") == "EnrichedNow":
        document.build(contents)
        return output.getvalue()
    if ai_summary := result.get("aiSummary"):
        contents.extend(ai_summary_paragraphs(ai_summary, styles))
    for review in result["analyzedReviews"]:
        label = decision_label(review["classification"], screening)
        heading = f"{review['review_id']} | {label} | {review['suspicionScore']:.2f}/100"
        contents.append(Paragraph(escape(heading), styles["Heading3"]))
        if info := review.get("languageProcessing"):
            label = f"{language_label(info['language'])} · {info['status']} · {info['detector']}"
            if "provider" in info:
                label += f" · {info['provider']} · {info['modelVersion']}"
            contents.append(Paragraph(escape(label), styles["BodyText"]))
        if text := review.get("translatedText"):
            contents.append(Paragraph(escape("English translation — " + text), styles["BodyText"]))
        contents.append(Paragraph(
            f"Rating {review['rating']}/5 | ML score {review['mlScore']:.2f}/100 | "
            f"Heuristic points {review['heuristicScore']}/100", styles["BodyText"],
        ))
        coverage = review.get("heuristicCoverage")
        if coverage is not None:
            unavailable = [label for key, label in COVERAGE_FIELDS.items() if not coverage.get(key)]
            if unavailable:
                contents.append(Paragraph(escape(f"Insufficient observations for {', '.join(unavailable)}."), styles["BodyText"]))
        contents.append(Paragraph(escape(" ".join(review["mainReasons"])), styles["BodyText"]))
        evidence = ", ".join(f"{item['term']} ({item['direction']})" for item in review["modelEvidence"])
        if evidence:
            contents.append(Paragraph(escape(f"Model terms — {evidence}"), styles["BodyText"]))
    for review in result.get("unassessedReviews", []):
        info = review["languageProcessing"]
        contents.append(Paragraph(escape(f"{review['review_id']} | Unassessed | {language_label(info['language'])}"), styles["Heading3"]))
        contents.append(Paragraph(escape(info["reason"]), styles["BodyText"]))
    document.build(contents)
    return output.getvalue()
