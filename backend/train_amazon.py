"""Reproduce the held-out Amazon campaign-proxy study and compare it with Ott."""

import argparse
import hashlib
import json
import logging
import re
import unicodedata
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZipFile

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.calibration import CalibratedClassifierCV
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import make_pipeline
from sklearn.svm import LinearSVC

from .heuristics import batch_signals, heuristic_score
from .pipeline import CLASSIFICATIONS, classification, hybrid_suspicion
from .schemas import MAX_BATCH_TEXT, MAX_REVIEWS
from .train import ARTIFACT as OTT_MODEL
from .train import SEED, corpus_records, deduplicate, metrics, split_by_hotel

LOGGER = logging.getLogger(__name__)
AMAZON_MODEL = OTT_MODEL.with_name("amazon-model.joblib")
DATASET = "Amazon campaign-linked reviews (Hollenbeck, March 2026)"
LABELS = ["Screened comparison reviewer", "Recruitment-linked reviewer"]
CSV_NAME = "public_reviews_dataset_cleaned.csv"
FIELDS = {
    "asin": "product", "review_id": "review", "reviewer_id": "reviewer",
    "review_text": "text", "review_rating": "rating", "review_date": "date",
    "fake_review_campaign_start_date": "campaign",
    "reviewer_labeled_fake": "fake", "reviewer_labeled_honest": "honest",
    "reviewer_classified_honest": "classified_honest", "reviewer_classified_fake": "classified_fake",
}


def read_source(source):
    kwargs = {"usecols": FIELDS.keys(), "dtype": str, "keep_default_na": False}
    if source.suffix.lower() == ".zip":
        with ZipFile(source) as archive, archive.open(CSV_NAME) as stream:
            frame = pd.read_csv(stream, **kwargs)
    else:
        frame = pd.read_csv(source, **kwargs)
    frame = frame.rename(columns=FIELDS)
    frame["rating"] = pd.to_numeric(frame.rating, errors="coerce")
    for field in ("date", "campaign"):
        frame[field] = pd.to_datetime(frame[field], format="mixed", errors="coerce", utc=True).dt.strftime("%Y-%m-%d")
    frame["text"] = frame.text.str.strip()
    return frame


def text_key(text):
    return " ".join(re.findall(r"\w+", unicodedata.normalize("NFKC", text).casefold()))


def valid_inputs(frame):
    return (
        frame["review"].ne("") & frame.reviewer.ne("") & frame["product"].ne("")
        & frame.text.str.len().between(1, 8000) & frame.rating.isin([1, 2, 3, 4, 5])
        & frame.date.notna()
    )


def create_cohort(source):
    """Match recruitment-linked reviewer seeds to author-screened comparison reviewers."""
    campaign = source[valid_inputs(source) & source.rating.eq(5) & source.campaign.notna()]
    fake = pd.to_numeric(campaign.fake, errors="coerce")
    honest = pd.to_numeric(campaign.honest, errors="coerce")
    seed_reviewers = set(source.loc[source.fake.isin(["1", "1.0"]), "reviewer"])
    post_start = campaign.date >= campaign.campaign
    positive = post_start & fake.eq(1) & honest.eq(0)
    comparison = (
        ~post_start & fake.eq(0) & campaign.classified_honest.str.casefold().eq("true")
        & campaign.classified_fake.str.casefold().eq("false")
        & ~campaign.reviewer.isin(seed_reviewers)
    )
    labeled = positive | comparison
    cohort = campaign.loc[labeled].assign(label=positive[labeled].astype("int8"))
    # Stable ordering makes duplicate retention independent of archive row order.
    cohort = cohort.sort_values(["review", "product", "reviewer", "date", "text", "label"])
    before = len(cohort)
    id_conflict = cohort.groupby("review").label.transform("nunique") > 1
    cohort = cohort.loc[~id_conflict].drop_duplicates("review")
    duplicate_ids = before - len(cohort) - int(id_conflict.sum())
    cohort = cohort.assign(key=cohort.text.map(text_key))
    before_text = len(cohort)
    cohort = cohort.loc[cohort.key.ne("")]
    tokenless = before_text - len(cohort)
    conflict = cohort.groupby("key").label.transform("nunique") > 1
    clean = cohort.loc[~conflict].drop_duplicates("key")
    # Compare reviews of the same ASIN and rating, nearest the first observed campaign date.
    counts = clean.groupby(["product", "label"]).size().unstack(fill_value=0).reindex(columns=[0, 1], fill_value=0)
    pairs = clean["product"].map(counts.min(axis=1))
    matched = clean.loc[pairs.gt(0)].assign(
        distance=(pd.to_datetime(clean.date) - pd.to_datetime(clean.campaign)).abs().dt.days,
    )
    matched = matched.sort_values(["product", "label", "distance", "review"])
    ranks = matched.groupby(["product", "label"]).cumcount()
    matched = matched.loc[ranks.lt(matched["product"].map(counts.min(axis=1)))]
    matched = matched.sort_values("review").reset_index(drop=True)
    return matched, {
        "sourceRows": len(source), "validFiveStarCampaignProductRows": len(campaign),
        "labeledRows": before, "positiveRows": int(positive.sum()), "comparisonRows": int(comparison.sum()),
        "postStartScreenedComparisonRows": int((
            post_start & campaign.classified_honest.str.casefold().eq("true")
        ).sum()),
        "preStartHonestSeedRows": int((~post_start & honest.eq(1) & comparison).sum()),
        "duplicateReviewIds": duplicate_ids, "tokenlessRows": tokenless,
        "conflictingLabelRows": int(conflict.sum() + id_conflict.sum()),
        "duplicateTexts": len(cohort) - int(conflict.sum()) - len(clean),
        "matchedRows": len(matched), "unmatchedRows": len(clean) - len(matched),
    }


def assign_splits(cohort):
    """Assign disjoint ASINs, then retain each reviewer in a single partition."""
    outer = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=SEED)
    splits = np.full(len(cohort), "", dtype=object)
    for index, (_, held_out) in enumerate(outer.split(cohort.text, cohort.label, groups=cohort["product"])):
        splits[held_out] = ("test", "validation")[index] if index < 2 else "train"
    assigned = cohort.assign(split=splits)
    counts = assigned.groupby(["reviewer", "split"], sort=False).size().rename("count").reset_index()
    counts["tie"] = [
        hashlib.sha256(f"{SEED}:{reviewer}:{split}".encode()).hexdigest()
        for reviewer, split in zip(counts.reviewer, counts.split)
    ]
    winners = counts.sort_values(["count", "tie"], ascending=[False, True]).drop_duplicates("reviewer")
    owner = winners.set_index("reviewer").split
    accepted = assigned[assigned.reviewer.map(owner) == assigned.split]
    partitions = {
        name: accepted[accepted.split == name].reset_index(drop=True)
        for name in ("train", "validation", "test")
    }
    audit = {}
    for field in ("product", "reviewer", "review", "key"):
        train, validation, test = [set(part[field]) for part in partitions.values()]
        overlap = len((train & validation) | (train & test) | (validation & test))
        if overlap:
            raise ValueError(f"Overlap between partitions for {field}.")
        audit[field] = overlap
    if any(part.label.nunique() != 2 for part in partitions.values()):
        raise ValueError("The Amazon cohort needs both labels in every partition.")
    return partitions, owner, audit, {
        name: int((assigned.split == name).sum() - len(part)) for name, part in partitions.items()
    }


def group_calibration_folds(training):
    splitter = StratifiedGroupKFold(n_splits=4, shuffle=True, random_state=SEED)
    folds, removed = [], []
    for fit, calibrate in splitter.split(training.text, training.label, groups=training["product"]):
        reviewers = set(training.iloc[calibrate].reviewer)
        purged = fit[~training.iloc[fit].reviewer.isin(reviewers).to_numpy()]
        if training.iloc[purged].label.nunique() != 2 or training.iloc[calibrate].label.nunique() != 2:
            raise ValueError("Both classes are required in each author-purged calibration fold.")
        folds.append((purged, calibrate))
        removed.append(int(len(fit) - len(purged)))
    return folds, removed


def score_model(model, frame):
    return model.predict_proba(frame.text)[:, list(model.classes_).index(1)]


def probability_metrics(labels, probabilities):
    return {
        **metrics(labels, probabilities > 0.5),
        "averagePrecision": float(average_precision_score(labels, probabilities)),
        "brier": float(brier_score_loss(labels, probabilities)),
    }


def ranking_metrics(labels, scores, threshold):
    return {
        **metrics(labels, scores >= threshold),
        "averagePrecision": float(average_precision_score(labels, scores)),
    }


def fit_candidates(training, validation):
    folds, fold_purges = group_calibration_folds(training)
    candidates = {
        "Dummy": DummyClassifier(strategy="most_frequent", random_state=SEED),
        "Naive Bayes": MultinomialNB(),
        "Logistic Regression": LogisticRegression(max_iter=2000, random_state=SEED),
        "Linear SVM": LinearSVC(random_state=SEED),
        "Random Forest": RandomForestClassifier(
            n_estimators=120, max_depth=24, min_samples_leaf=2, n_jobs=2, random_state=SEED,
        ),
    }
    models, validation_results = {}, {}
    for name, estimator in candidates.items():
        LOGGER.info("Fitting %s", name)
        pipeline = make_pipeline(
            TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, max_features=20000),
            estimator,
        )
        model = CalibratedClassifierCV(pipeline, method="sigmoid", cv=folds, ensemble=False)
        model.fit(training.text, training.label)
        models[name] = model
        validation_results[name] = probability_metrics(validation.label, score_model(model, validation))
    return models, validation_results, fold_purges


def cross_domain(ott, product, ott_rows, partitions):
    clean_ott, _ = deduplicate(ott_rows)
    ott_train, _, ott_test = split_by_hotel(clean_ott)
    product_train, product_test = partitions["train"], partitions["test"]
    product_intersection = product_test.key.isin(set(ott_train.text.map(text_key)))
    hotel_intersection = ott_test.text.map(text_key).isin(set(product_train.key))
    product_holdout = product_test[~product_intersection]
    hotel_holdout = ott_test[~hotel_intersection]
    if product_holdout.label.nunique() != 2 or hotel_holdout.label.nunique() != 2:
        raise ValueError("Cross-domain comparisons require both labels in each test set.")

    return [
        {
            "trainDomain": train_domain, "testDomain": test_domain, "model": model_name,
            "positiveLabel": positive_label, "reviews": len(holdout),
            "excludedOverlappingTexts": excluded,
            "metrics": probability_metrics(holdout.label, score_model(model, holdout)),
        }
        for train_domain, test_domain, model_name, model, holdout, positive_label, excluded in (
            ("Ott hotels", "Ott hotels", ott["evaluation"]["selectedModel"], ott["model"],
             hotel_holdout, "Deceptive", int(hotel_intersection.sum())),
            ("Amazon products", "Ott hotels", product["name"], product["model"],
             hotel_holdout, "Deceptive", int(hotel_intersection.sum())),
            ("Ott hotels", "Amazon products", ott["evaluation"]["selectedModel"], ott["model"],
             product_holdout, LABELS[1], int(product_intersection.sum())),
            ("Amazon products", "Amazon products", product["name"], product["model"],
             product_holdout, LABELS[1], int(product_intersection.sum())),
        )
    ]


def product_batches(frame):
    """Use date-ordered, bounded batches so the runtime heuristics see valid inputs."""
    for _, product in frame.groupby("product", sort=True):
        batch = []
        characters = 0
        for asin, review, reviewer, text, rating, date in product.itertuples(index=False, name=None):
            if len(batch) == MAX_REVIEWS or characters + len(text) > MAX_BATCH_TEXT:
                yield batch
                batch, characters = [], 0
            batch.append({
                "product_id": asin, "review_id": review, "reviewer_id": reviewer,
                "review_text": text, "rating": int(rating), "review_date": date,
            })
            characters += len(text)
        if batch:
            yield batch


def evaluate_hybrid(source, partitions, owner, model):
    test = partitions["test"]
    columns = ["product", "review", "reviewer", "text", "rating", "date"]
    known = pd.concat([part for name, part in partitions.items() if name != "test"])
    context = source.loc[valid_inputs(source) & source["product"].isin(test["product"]), columns]
    context = context[context.reviewer.map(owner).fillna("test") == "test"]
    context = context[~context.text.map(text_key).isin(set(known.key))]
    # Give the exact held-out row precedence when the source has repeated IDs.
    context = pd.concat([test[columns], context]).drop_duplicates("review")
    context = context.sort_values(["product", "date", "review"])
    expected = set(test["review"])
    points = {}
    batch_count = 0
    for batch in product_batches(context[columns]):
        batch_count += 1
        signals, _ = batch_signals(batch)
        for row, signal in zip(batch, signals):
            if row["review_id"] in expected:
                points[row["review_id"]] = heuristic_score(signal)[0]
    heuristic = test["review"].map(points).to_numpy()
    if pd.isna(heuristic).any():
        raise ValueError("A held-out review is missing from its heuristic context.")
    ml = 100 * score_model(model, test)
    hybrid = np.array([hybrid_suspicion(score, points) for score, points in zip(ml, heuristic)])
    return {
        "status": "Exploratory proxy evaluation",
        "reviews": len(test), "contextReviews": len(context), "batches": batch_count,
        "threshold": 70,
        "methods": [
            {"name": name, "metrics": ranking_metrics(test.label, scores, 70)}
            for name, scores in (("ML only", ml), ("Heuristics only", heuristic), ("65/35 hybrid", hybrid))
        ],
        "hybridAt50": ranking_metrics(test.label, hybrid, 50),
        "bandsByLabel": {
            label: {band: sum(classification(score) == band for score in hybrid[test.label == index])
                    for band in CLASSIFICATIONS}
            for index, label in enumerate(LABELS)
        },
        "limitations": (
            "Reviewer screening and campaign timing helped define the proxies. Their association with "
            "heuristic scores can be circular. The release lacks review-level payment confirmations and "
            "verified purchase flags."
        ),
    }


def file_digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def train(source, output, ott_source, ott_model):
    ott_rows = corpus_records(ott_source)
    ott = joblib.load(ott_model)
    ott_digest = hashlib.sha256(ott_rows.to_json(orient="records", force_ascii=False).encode("utf-8")).hexdigest()
    if ott["evaluation"]["datasetDigest"] != ott_digest:
        raise ValueError("The provided Ott bundle does not match the Ott corpus.")
    LOGGER.info("Reading Amazon dataset")
    raw = read_source(source)
    cohort, counts = create_cohort(raw)
    LOGGER.info("Amazon cohort contains %s matched, deduplicated reviews", len(cohort))
    partitions, owner, audit, outer_purges = assign_splits(cohort)
    training, validation, test = partitions.values()
    LOGGER.info("Train, validation and test counts are %s", [len(part) for part in partitions.values()])

    models, validation_results, fold_purges = fit_candidates(training, validation)
    best = max((name for name in models if name != "Dummy"), key=lambda name: (
        validation_results[name]["averagePrecision"],
        validation_results[name]["f1"],
        validation_results[name]["accuracy"],
    ))
    baseline_validation = probability_metrics(validation.label, score_model(ott["model"], validation))
    best_ap = validation_results[best]["averagePrecision"]
    recommended = best_ap > max(validation_results["Dummy"]["averagePrecision"], baseline_validation["averagePrecision"])
    model = models[best]
    test_results = {name: probability_metrics(test.label, score_model(candidate, test))
                    for name, candidate in models.items()}

    LOGGER.info("Auditing cross-domain transfer and hybrid scores for %s", best)
    transfer = cross_domain(ott, {"name": best, "model": model}, ott_rows, partitions)
    hybrid = evaluate_hybrid(raw, partitions, owner, model)
    report = {
        "study": "amazon", "dataset": DATASET, "datasetDigest": file_digest(source),
        "datasetSource": "https://github.com/bretthollenbeck/fake-reviews-data",
        "seed": SEED, "sklearnVersion": sklearn.__version__, "selectedModel": best,
        "selectionMetric": "Validation average precision",
        "recommendedForDeployment": bool(recommended),
        "ottOnAmazonValidation": baseline_validation,
        "labelOrder": LABELS, "positiveLabel": LABELS[1],
        "removedRows": counts["duplicateReviewIds"] + counts["duplicateTexts"] + counts["conflictingLabelRows"] + counts["tokenlessRows"],
        "conflictingLabelRows": counts["conflictingLabelRows"],
        "sourceCounts": counts, "outerReviewerPurges": outer_purges,
        "calibrationReviewerPurges": fold_purges, "leakageChecks": audit,
        "splits": {
            name: {
                "reviews": len(part), "productCount": int(part["product"].nunique()),
                "reviewerCount": int(part.reviewer.nunique()),
                "negative": int((part.label == 0).sum()), "positive": int((part.label == 1).sum()),
                "membershipDigest": hashlib.sha256("\n".join(sorted(part["review"])).encode()).hexdigest(),
            }
            for name, part in partitions.items()
        },
        "models": [{"name": name, "validation": validation_results[name], "test": test_results[name]} for name in models],
        "crossDomain": transfer, "hybrid": hybrid,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=output.parent, prefix=".amazon-training-", delete=False) as temporary:
        path = Path(temporary.name)
    try:
        joblib.dump({"model": model, "evaluation": report}, path, compress=3)
        path.replace(output)
    finally:
        path.unlink(missing_ok=True)
    output.with_suffix(".json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, required=True, help="Author-hosted March 2026 Amazon CSV ZIP or CSV")
    parser.add_argument("--ott-dataset", type=Path, required=True, help="Original Ott v1.4 ZIP or directory")
    parser.add_argument("--ott-model", type=Path, default=OTT_MODEL)
    parser.add_argument("--output", type=Path, default=AMAZON_MODEL)
    args = parser.parse_args()
    if args.output.resolve() in {args.ott_model.resolve(), OTT_MODEL.resolve()}:
        parser.error("Use a separate --output path to preserve the Ott baseline.")
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    print(json.dumps(train(args.dataset, args.output, args.ott_dataset, args.ott_model), indent=2))
