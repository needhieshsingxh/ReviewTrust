"""ReviewTrust's prototype rules, with explicit handling for missing metadata."""

import re
from collections import Counter, defaultdict
from decimal import Decimal, ROUND_HALF_UP
from itertools import combinations
from math import floor
from statistics import mean, pstdev

from .lexicons import (
    INTENSIFIER_WORDS, NEGATION_WORDS, NEGATIVE_WORDS, POSITIVE_WORDS,
    PROMOTIONAL_KEYWORDS, STOPWORDS,
)


def rounded(value):
    """Match JavaScript Math.round for nonnegative scores and percentages."""
    return floor(value + 0.5)


def fixed(value, places):
    """Match JavaScript toFixed rather than Python's ties-to-even formatting."""
    return float(Decimal.from_float(float(value)).quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP))


def normalize_text(text):
    return " ".join(re.sub(r"[^a-z0-9_\s]", " ", text.lower()).split())


def analyze_sentiment(text):
    words = normalize_text(text).split()
    positive_score = negative_score = positive_count = negative_count = 0
    for previous, word in zip(["", *words], words):
        multiplier = 1.5 if previous in INTENSIFIER_WORDS else 1
        negated = previous in NEGATION_WORDS
        if word in POSITIVE_WORDS:
            if negated:
                negative_score += multiplier
                negative_count += 1
            else:
                positive_score += multiplier
                positive_count += 1
        elif word in NEGATIVE_WORDS:
            if negated:
                positive_score += 0.8 * multiplier
                positive_count += 1
            else:
                negative_score += multiplier
                negative_count += 1

    hits = positive_score + negative_score
    score = fixed((positive_score - negative_score) / hits, 2) if hits else 0
    return {
        "type": "positive" if score >= 0.15 else "negative" if score <= -0.15 else "neutral",
        "score": score,
        "positiveWordCount": positive_count,
        "negativeWordCount": negative_count,
        "isExtremelyPolar": (score >= 0.75 and positive_count >= 3)
        or (score <= -0.75 and negative_count >= 3),
    }


def rating_mismatch(rating, sentiment):
    score = sentiment["score"]
    positive = sentiment["positiveWordCount"]
    negative = sentiment["negativeWordCount"]
    if rating == 5 and (score <= -0.15 or negative >= 2):
        severity, reason = "High", "5-star rating conflicts strongly with negative review language."
    elif rating == 4 and score <= -0.4 and negative >= 2:
        severity, reason = "Medium", "4-star rating conflicts with critical review language."
    elif rating == 1 and (score >= 0.15 or positive >= 2):
        severity, reason = "High", "1-star rating conflicts strongly with glowing positive review language."
    elif rating == 2 and score >= 0.4 and positive >= 2:
        severity, reason = "Medium", "2-star rating conflicts with predominantly positive review language."
    else:
        return {"isMismatch": False, "severity": "None"}

    return {"isMismatch": True, "severity": severity, "reason": reason}


def length_and_repetition(text):
    words = text.lower().split()
    count = len(words)
    cleaned = (re.sub(r"[^a-z0-9_]", "", word) for word in words)
    frequencies = Counter(word for word in cleaned if len(word) > 1)
    repetitive = count >= 4 and max(frequencies.values(), default=0) / count > 0.35
    promotional = any(keyword in text.lower() for keyword in PROMOTIONAL_KEYWORDS)
    status = "Unusually Short" if count <= 4 else "Unusually Long" if count > 220 else "Normal"
    reasons = []
    if count <= 4:
        reasons.append(f"Unusually brief review ({count} words) providing minimal descriptive detail.")
    if repetitive:
        reasons.append("Excessive token repetition detected in review copy.")
    if promotional:
        reasons.append("Contains promotional vocabulary or discount coupon solicitations.")
    result = {
        "status": status, "wordCount": count,
        "hasPromotionalLanguage": promotional, "hasRepetitivePhrases": repetitive,
    }
    if reasons:
        result["reason"] = " ".join(reasons)
    return result


def similarity(reviews):
    features = {}
    matches = defaultdict(list)
    scores = defaultdict(float)
    for review in reviews:
        words = normalize_text(review["review_text"]).split()
        features[review["review_id"]] = set(words) | {
            f"{left}_{right}" for left, right in zip(words, words[1:])
        }

    for (left_id, left), (right_id, right) in combinations(features.items(), 2):
        intersection = len(left & right)
        union = len(left) + len(right) - intersection
        score = fixed(intersection / union, 3) if union else 0
        scores[left_id] = max(score, scores[left_id])
        scores[right_id] = max(score, scores[right_id])
        if score >= 0.85:
            matches[left_id].append(right_id)
            matches[right_id].append(left_id)

    results = {}
    for key in features:
        score = scores[key]
        results[key] = {
            "score": score,
            "level": "High" if score >= 0.85 else "Medium" if score >= 0.55 else "Low",
            "similarReviewIds": matches[key][:20],
            "clusterSize": len(matches[key]) + 1,
            "duplicateFlag": score >= 0.92,
        }
    return results


def temporal_patterns(reviews):
    counts = Counter(review["review_date"] for review in reviews if review.get("review_date"))
    baseline = mean(counts.values()) if counts else None
    sufficient = len(counts) >= 2 and sum(counts.values()) >= 6
    anomalies = set()
    if sufficient:
        threshold = max(5, rounded(baseline + 1.8 * pstdev(counts.values())))
        anomalies = {day for day, count in counts.items() if count >= threshold}

    results = {}
    for review in reviews:
        day = review.get("review_date")
        anomaly = day in anomalies
        available = bool(day and sufficient)
        status = "Insufficient temporal data"
        if available:
            status = "Burst-associated" if anomaly else "Normal"
        result = {
            "status": status, "isAnomaly": anomaly,
            "dateReviewCount": counts[day] if day else None,
            "dailyBaseline": fixed(baseline, 1) if day and counts else None,
            "isSufficientData": available,
        }
        if anomaly:
            result["reason"] = (
                f"Temporal Anomaly: Submitted during a review burst ({counts[day]} reviews on "
                f"{day} vs daily baseline of {result['dailyBaseline']:.1f})."
            )
        results[review["review_id"]] = result

    timeline = [
        {"date": day, "count": count, "isAnomaly": day in anomalies}
        for day, count in sorted(counts.items())
    ]
    return results, timeline


def reviewer_activity(reviews):
    profiles = defaultdict(list)
    for review in reviews:
        if review.get("reviewer_id"):
            profiles[review["reviewer_id"]].append(review)

    results = {}
    for review in reviews:
        key = review["review_id"]
        profile = profiles.get(review.get("reviewer_id"))
        if not profile:
            results[key] = {
                "status": "Unavailable",
                "reason": "Reviewer profile metadata unavailable for this record.",
            }
            continue
        total = len(profile)
        ratings = [item["rating"] for item in profile]
        dates = {item.get("review_date") for item in profile}
        velocity = fixed(total / len(dates), 2) if None not in dates and "" not in dates else None
        concentration = fixed(ratings.count(review["rating"]) / total, 2)
        uniform = total >= 5 and concentration >= 0.85
        rapid = total >= 4 and velocity is not None and velocity >= 3
        result = {
            "status": "Unusual" if uniform or rapid else "Normal",
            "totalReviewsByUser": total, "avgUserRating": fixed(mean(ratings), 2),
            "ratingConcentration": concentration,
        }
        if velocity is not None:
            result["reviewsPerDay"] = velocity
        if uniform or rapid:
            evidence = []
            if uniform:
                evidence.append(f"{rounded(concentration * 100)}% identical ratings")
            if rapid:
                evidence.append(f"{velocity:g} reviews per active date in this batch")
            result["reason"] = f"This reviewer has {total} reviews in the batch ({', '.join(evidence)})."
        results[key] = result
    return results


def heuristic_score(signals):
    score = 0
    reasons = []
    similarity_signal = signals["textSimilarity"]
    overlap = similarity_signal["score"]
    matches = similarity_signal["clusterSize"] - 1
    if similarity_signal["duplicateFlag"]:
        score += 72
        reasons.append(f"Near-identical wording matches {matches} other review(s).")
    elif similarity_signal["level"] == "High":
        score += 45
        reasons.append(f"High textual similarity ({rounded(overlap * 100)}% token overlap).")
    elif similarity_signal["level"] == "Medium" and overlap >= 0.60:
        score += 25
        reasons.append(f"Moderate textual similarity ({rounded(overlap * 100)}% token overlap).")

    mismatch = signals["ratingMismatch"]
    if mismatch["isMismatch"]:
        score += 72 if mismatch["severity"] == "High" else 38
        reasons.append(mismatch["reason"])

    reviewer = signals["reviewerActivity"]
    if reviewer["status"] == "Unusual":
        score += 40
        reasons.append(reviewer["reason"])

    temporal = signals["temporalPattern"]
    if temporal["isAnomaly"]:
        score += 20
        reasons.append(temporal["reason"])

    length = signals["reviewLength"]
    if length["hasPromotionalLanguage"]:
        score += 25
        reasons.append("Contains promotional coupon solicitations or external referral language.")
    if length["hasRepetitivePhrases"]:
        score += 20
        reasons.append("Excessive token or phrase repetition detected in review body.")

    if score:
        if signals["sentiment"]["isExtremelyPolar"]:
            score += 8
            reasons.append("Strong sentiment amplified the triggered heuristic signals.")
        if length["status"] == "Unusually Short":
            score += 5
            reasons.append("A very short review amplified the triggered heuristic signals.")
    else:
        reasons.append("The available fields triggered no heuristic points.")
    return min(score, 100), reasons


def topics(reviews):
    positive = Counter()
    negative = Counter()
    for review in reviews:
        if review["rating"] == 3:
            continue
        counts = positive if review["rating"] >= 4 else negative
        words = [
            word for word in normalize_text(review["review_text"]).split()
            if len(word) > 2 and word not in STOPWORDS and not word.isdigit()
        ]
        for index, word in enumerate(words):
            counts[word] += 1
            if index + 1 < len(words):
                counts[f"{word} {words[index + 1]}"] += 1
    return tuple(
        [{"word": word, "count": count} for word, count in counts.most_common(8)]
        for counts in (positive, negative)
    )


def batch_signals(reviews):
    similarity_by_id = similarity(reviews)
    temporal_by_id, timeline = temporal_patterns(reviews)
    activity_by_id = reviewer_activity(reviews)
    results = []
    for review in reviews:
        key = review["review_id"]
        sentiment = analyze_sentiment(review["review_text"])
        results.append({
            "textSimilarity": similarity_by_id[key],
            "sentiment": sentiment,
            "ratingMismatch": rating_mismatch(review["rating"], sentiment),
            "reviewLength": length_and_repetition(review["review_text"]),
            "temporalPattern": temporal_by_id[key],
            "reviewerActivity": activity_by_id[key],
        })
    return results, timeline


def evidence_coverage(review, signals, comparable_count):
    """Say which checks had enough observations to look for a trigger."""
    activity = signals["reviewerActivity"]
    count = activity.get("totalReviewsByUser", 0)
    return {
        "similarity": comparable_count > 1 and bool(normalize_text(review["review_text"])),
        "temporal": bool(signals["temporalPattern"].get("isSufficientData")),
        "reviewerRatings": count >= 5,
        "reviewerVelocity": count >= 4 and "reviewsPerDay" in activity,
    }


def positive_evidence(signals):
    """Rule strengths for fusion research. An unavailable rule contributes no evidence."""
    similarity_signal = signals["textSimilarity"]
    mismatch = signals["ratingMismatch"]
    length = signals["reviewLength"]
    return (
        similarity_signal["score"] if similarity_signal["score"] >= 0.60 else 0,
        {"High": 1.0, "Medium": 0.5}.get(mismatch.get("severity"), 0),
        float(length["hasPromotionalLanguage"] or length["hasRepetitivePhrases"]),
        float(signals["reviewerActivity"]["status"] == "Unusual"),
        float(signals["temporalPattern"]["isAnomaly"]),
    )
