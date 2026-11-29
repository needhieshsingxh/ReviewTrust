from collections import Counter
from datetime import datetime, timezone
from statistics import mean

import numpy as np

from .heuristics import batch_signals, evidence_coverage, heuristic_score, normalize_text, rounded, topics
from .screening import DEFAULT_POLICY, VERSION

CLASSIFICATIONS = ("Likely Genuine", "Uncertain", "Suspicious")
MODEL_WEIGHT = 0.65
HEURISTIC_WEIGHT = 0.35


def hybrid_suspicion(ml_score, heuristic):
    return rounded(MODEL_WEIGHT * ml_score + HEURISTIC_WEIGHT * heuristic)


def classification(score):
    if score >= 70:
        return CLASSIFICATIONS[2]
    if score >= 40:
        return CLASSIFICATIONS[1]
    return CLASSIFICATIONS[0]


def explain_model(model, texts):
    """Return model probabilities and local unigram/bigram evidence."""
    pipeline = model.calibrated_classifiers_[0].estimator
    vectorizer, estimator = (step for _, step in pipeline.steps)
    features = vectorizer.transform(texts)
    vocabulary = vectorizer.get_feature_names_out()
    probabilities = model.predict_proba(texts)[:, list(model.classes_).index(1)]
    if hasattr(estimator, "coef_"):
        weights = estimator.coef_[0]
    elif hasattr(estimator, "feature_log_prob_"):
        weights = estimator.feature_log_prob_[1] - estimator.feature_log_prob_[0]
    else:
        weights = None

    results = []
    for row, probability in zip(features, probabilities):
        evidence = []
        if weights is not None:
            effects = weights[row.indices] * row.data
            evidence = zip(row.indices, effects)
        elif hasattr(estimator, "feature_importances_"):
            # For the forest, measure how removing each high-importance active term changes its output.
            selected = sorted(row.indices, key=lambda term: -estimator.feature_importances_[term])[:12]
            if selected:
                masked = row.toarray().repeat(len(selected), axis=0)
                masked[np.arange(len(selected)), selected] = 0
                changes = estimator.predict_proba(row)[0, 1] - estimator.predict_proba(masked)[:, 1]
                evidence = zip(selected, changes)
        strongest = sorted(evidence, key=lambda item: (-abs(item[1]), int(item[0])))[:5]
        results.append((float(probability) * 100, [
            {"term": str(vocabulary[index]), "direction": "raises" if effect > 0 else "lowers"}
            for index, effect in strongest if abs(effect) > 1e-9
        ]))
    return results


def analyze(reviews, bundle, *, source, marketplace, product_name, product_id=None, is_demo=False,
            provenance=None, screening=None):
    model_info = bundle["evaluation"]
    screening = screening or DEFAULT_POLICY
    signals, timeline = batch_signals(reviews)
    comparable_count = sum(bool(normalize_text(review["review_text"])) for review in reviews)
    predictions = explain_model(bundle["model"], [review["review_text"] for review in reviews]) if reviews else []

    results = []
    for review, available, (ml_score, evidence) in zip(reviews, signals, predictions, strict=True):
        heuristic, reasons = heuristic_score(available)
        flagged = ml_score >= screening["threshold"]
        results.append({
            **review, "mlScore": ml_score, "heuristicScore": heuristic,
            "heuristicCoverage": evidence_coverage(review, available, comparable_count),
            "suspicionScore": ml_score, "classification": CLASSIFICATIONS[2 if flagged else 0],
            "sentiment": available["sentiment"]["type"], "sentimentScore": available["sentiment"]["score"],
            "mainReasons": reasons, "signals": available, "modelEvidence": evidence,
        })

    total = len(results)
    classes = Counter(review["classification"] for review in results)
    sentiments = Counter(review["sentiment"] for review in results)
    below_threshold = [review for review in results if review["classification"] == CLASSIFICATIONS[0]]

    def percent(count):
        return rounded(count * 100 / total) if total else 0

    def distribution(keys, labels, counts):
        return {
            **{key: counts[label] for key, label in zip(keys, labels)},
            **{f"{key}Pct": percent(counts[label]) for key, label in zip(keys, labels)},
        }

    trust = 100 - mean(review["suspicionScore"] for review in results) if total else None
    trust_status = "Experimental indicator" if total else "Unavailable"
    raw_ratings = Counter(review["rating"] for review in results)
    adjusted = Counter(review["rating"] for review in below_threshold)
    positive, negative = topics(reviews)
    return {
        "productName": product_name, "productId": product_id, "marketplace": marketplace,
        "inputSource": source, "isDemoDataset": is_demo, "provenance": provenance,
        "analysisDate": datetime.now(timezone.utc).isoformat(),
        "modelName": model_info["selectedModel"], "datasetDigest": model_info["datasetDigest"],
        "modelDataset": model_info["dataset"], "modelPositiveLabel": model_info["positiveLabel"],
        "totalReviews": total, "trustScore": trust, "trustStatus": trust_status,
        "screening": screening, "scoringVersion": VERSION,
        "originalRating": mean(review["rating"] for review in results) if results else None,
        "adjustedRating": mean(review["rating"] for review in below_threshold) if below_threshold else None,
        "classificationCounts": distribution(("likelyGenuine", "uncertain", "suspicious"), CLASSIFICATIONS, classes),
        "sentimentCounts": distribution(("positive", "neutral", "negative"), ("positive", "neutral", "negative"), sentiments),
        "suspiciousPatternCounts": {
            "duplicateCount": sum(item["textSimilarity"]["duplicateFlag"] for item in signals),
            "ratingMismatchCount": sum(item["ratingMismatch"]["isMismatch"] for item in signals),
            "burstCount": sum(item["temporalPattern"]["isAnomaly"] for item in signals),
            "unusualReviewerCount": sum(item["reviewerActivity"]["status"] == "Unusual" for item in signals),
            "extremeSentimentCount": sum(item["sentiment"]["isExtremelyPolar"] for item in signals),
            "promotionalLanguageCount": sum(
                item["reviewLength"]["hasPromotionalLanguage"] or item["reviewLength"]["hasRepetitivePhrases"]
                for item in signals
            ),
        },
        "ratingDistribution": [
            {"star": star, "count": raw_ratings[star], "percentage": percent(raw_ratings[star]),
             "adjustedCount": adjusted[star]} for star in range(5, 0, -1)
        ],
        "timeline": timeline, "positiveTopics": positive, "negativeTopics": negative,
        "analyzedReviews": results,
    }
