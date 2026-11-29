"""Select a screening rule using only the locked Amazon train and validation partitions."""

import argparse
import hashlib
import json
import logging
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from scipy.optimize import minimize
from scipy.special import expit, logit
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score
from sklearn.pipeline import make_pipeline

from .heuristics import batch_signals, evidence_coverage, heuristic_score, normalize_text, positive_evidence
from .pipeline import hybrid_suspicion
from .train import SEED, metrics
from .train_amazon import (
    AMAZON_MODEL, assign_splits, create_cohort, file_digest, group_calibration_folds,
    product_batches, ranking_metrics, read_source, score_model, text_key, valid_inputs,
)

LOGGER = logging.getLogger(__name__)
THRESHOLDS = range(5, 96)
REFERENCE_THRESHOLD = 50
WEIGHTS = (90, 75, 65, 50)
FEATURES = ("similarity", "ratingMismatch", "promotionOrRepetition", "reviewerActivity", "temporalBurst")
METADATA_FIELDS = ("similarity", "temporal", "reviewerRatings", "reviewerVelocity")
REGULARIZATION = 0.01


def validation_inputs(source, bundle, digest):
    baseline = bundle["evaluation"]
    if baseline.get("datasetDigest") != digest or baseline.get("selectedModel") != "Logistic Regression":
        raise ValueError("The screening study requires the preserved Amazon Logistic Regression and its source archive.")
    cohort, _ = create_cohort(source)
    splits, owner, _, _ = assign_splits(cohort)
    selected = {}
    for name in ("train", "validation"):
        part = splits[name]
        membership = hashlib.sha256("\n".join(sorted(part["review"])).encode()).hexdigest()
        if membership != baseline["splits"][name]["membershipDigest"]:
            raise ValueError(f"The reconstructed Amazon {name} partition does not match the baseline.")
        selected[name] = part
    return selected, owner


def signals_for_partition(source, part, other, owner, name):
    columns = ["product", "review", "reviewer", "text", "rating", "date"]
    context = source.loc[valid_inputs(source) & source["product"].isin(part["product"]), columns]
    context = context[context.reviewer.map(owner).fillna(name) == name]
    context = context[~context["review"].isin(other["review"]) & ~context.text.map(text_key).isin(set(other.key))]
    context = pd.concat([part[columns], context]).drop_duplicates("review").sort_values(["product", "date", "review"])
    expected = set(part["review"])
    observations = {}
    batches = 0
    for batch in product_batches(context[columns]):
        batches += 1
        signals, _ = batch_signals(batch)
        comparable_count = sum(bool(normalize_text(review["review_text"])) for review in batch)
        for review, signal in zip(batch, signals, strict=True):
            key = review["review_id"]
            if key in expected:
                observations[key] = (
                    heuristic_score(signal)[0], positive_evidence(signal),
                    evidence_coverage(review, signal, comparable_count),
                )
    rows = [observations[key] for key in part["review"]]
    heuristic, features, coverage = zip(*rows, strict=True)
    return np.asarray(heuristic), np.asarray(features), coverage, {"reviews": len(context), "batches": batches}


def cross_fit_probabilities(training):
    """Generate meta-training scores without using that review, product or author in its base fit."""
    outer, purged = group_calibration_folds(training)
    out = np.full(len(training), np.nan)
    for fit, predict in outer:
        subset = training.iloc[fit]
        inner, _ = group_calibration_folds(subset)
        model = CalibratedClassifierCV(
            make_pipeline(
                TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, max_features=20000),
                LogisticRegression(max_iter=2000, random_state=SEED),
            ),
            method="sigmoid", cv=inner, ensemble=False,
        )
        model.fit(subset.text, subset.label)
        out[predict] = score_model(model, training.iloc[predict])
    if not np.isfinite(out).all():
        raise ValueError("An Amazon training row is missing an out-of-fold score.")
    return out, purged


def base_logit(probabilities):
    return logit(np.clip(probabilities, 1e-9, 1 - 1e-9))


def learn_boost(probabilities, evidence, labels):
    offset = base_logit(probabilities)

    def objective(weights):
        logits = offset + evidence @ weights
        loss = np.logaddexp(0, logits).mean() - (labels * logits).mean()
        gradient = evidence.T @ (expit(logits) - labels) / len(labels)
        return (
            loss + REGULARIZATION * (weights @ weights) / 2,
            gradient + REGULARIZATION * weights,
        )

    fit = minimize(objective, np.zeros(evidence.shape[1]), jac=True, method="L-BFGS-B",
                   bounds=[(0, None)] * evidence.shape[1])
    if not fit.success:
        raise ValueError(f"Learned fusion failed to converge: {fit.message}")
    return fit.x


def learned_scores(probabilities, evidence, weights):
    scores = expit(base_logit(probabilities) + evidence @ weights)
    return 100 * np.maximum(probabilities, scores)


def weighted_scores(ml, heuristic, weight):
    return np.maximum(ml, (weight * ml + (100 - weight) * heuristic) / 100)


def select_point(labels, scores, minimum_precision):
    points = [(threshold, metrics(labels, scores >= threshold)) for threshold in THRESHOLDS]
    admissible = [(threshold, result) for threshold, result in points
                  if result["precision"] >= minimum_precision and result["recall"] > 0]
    threshold, result = max(admissible or points, key=lambda entry: (
        entry[1]["f1"], entry[1]["recall"], entry[1]["precision"], entry[0],
    ))
    return threshold, {**result, "averagePrecision": float(average_precision_score(labels, scores))}, bool(admissible)


def paired_deltas(labels, products, scores, threshold, ml, ml_threshold):
    groups = [np.flatnonzero(products == product) for product in sorted(set(products))]
    rng = np.random.default_rng(SEED)
    f1_differences, ap_differences = [], []
    for _ in range(1000):
        indices = np.concatenate([groups[i] for i in rng.integers(len(groups), size=len(groups))])
        truth = labels[indices]
        f1_differences.append(metrics(truth, scores[indices] >= threshold)["f1"]
                              - metrics(truth, ml[indices] >= ml_threshold)["f1"])
        ap_differences.append(average_precision_score(truth, scores[indices])
                              - average_precision_score(truth, ml[indices]))
    return {
        "f1": np.quantile(f1_differences, [0.025, 0.975]).tolist(),
        "averagePrecision": np.quantile(ap_differences, [0.025, 0.975]).tolist(),
    }


def diagnostics(labels, ml, heuristic, legacy, coverage):
    result = {}
    for label, name in ((0, "comparison"), (1, "recruitmentLinked")):
        mask = labels == label
        known = [entry for entry, use in zip(coverage, mask, strict=True) if use]
        result[name] = {
            "reviews": int(mask.sum()),
            "zeroHeuristicPoints": int((heuristic[mask] == 0).sum()),
            "available": {field: sum(entry[field] for entry in known) for field in METADATA_FIELDS},
            "mlQuantiles": np.quantile(ml[mask], [0, 0.25, 0.5, 0.75, 1]).tolist(),
            "legacyQuantiles": np.quantile(legacy[mask], [0, 0.25, 0.5, 0.75, 1]).tolist(),
        }
    return result


def study(data, artifact):
    digest = file_digest(data)
    bundle = joblib.load(artifact)
    source = read_source(data)
    partitions, owner = validation_inputs(source, bundle, digest)
    train, validation = partitions["train"], partitions["validation"]
    LOGGER.info("Computing heuristic features in the train and validation partitions")
    _, train_evidence, _, train_context = signals_for_partition(source, train, validation, owner, "train")
    heuristic, evidence, coverage, validation_context = signals_for_partition(source, validation, train, owner, "validation")
    LOGGER.info("Cross-fitting training scores for the learned residual")
    probabilities = score_model(bundle["model"], validation)
    oof, fold_purges = cross_fit_probabilities(train)
    weights = learn_boost(oof, train_evidence, train.label.to_numpy())
    ml = 100 * probabilities
    labels = validation.label.to_numpy()
    legacy = np.array([hybrid_suspicion(m, h) for m, h in zip(ml, heuristic, strict=True)])
    reference = ranking_metrics(labels, ml, REFERENCE_THRESHOLD)
    minimum_precision = reference["precision"]

    scores_by_method = {
        "ml-only": ("ML only", ml),
        "heuristic-only": ("Heuristics only", heuristic),
        **{f"weighted-{weight}": (f"Weighted {weight}/{100-weight}, positive evidence only",
                                   weighted_scores(ml, heuristic, weight)) for weight in WEIGHTS},
        "learned-boost": ("Learned non-negative residual", learned_scores(probabilities, evidence, weights)),
    }
    methods = []
    for method, (name, scores) in scores_by_method.items():
        threshold, result, eligible = select_point(labels, scores, minimum_precision)
        methods.append({
            "method": method, "name": name, "threshold": threshold, "metrics": result,
            "passesPrecisionFloor": eligible,
        })
    baseline = methods[0]
    winner = baseline
    for row in methods[2:]:
        result = row["metrics"]
        if (row["passesPrecisionFloor"] and result["f1"] > baseline["metrics"]["f1"]
                and result["averagePrecision"] > baseline["metrics"]["averagePrecision"]):
            LOGGER.info("Checking paired ASIN resampling for %s", row["method"])
            interval = paired_deltas(labels, validation["product"].to_numpy(),
                                     scores_by_method[row["method"]][1], row["threshold"], ml, baseline["threshold"])
            row["pairedDelta95"] = interval
            if (min(interval["f1"][0], interval["averagePrecision"][0]) > 0
                    and (result["f1"], result["averagePrecision"])
                    > (winner["metrics"]["f1"], winner["metrics"]["averagePrecision"])):
                winner = row

    return {
        "study": "amazon-screening-v2", "datasetDigest": digest, "modelDigest": file_digest(artifact),
        "model": bundle["evaluation"]["selectedModel"], "seed": SEED,
        "usedPriorHoldout": False, "training": {"reviews": len(train), "context": train_context},
        "validation": {"reviews": len(validation), "products": int(validation["product"].nunique()),
                       "context": validation_context},
        "selectionRule": (
            "Maximize validation F1 subject to precision at least that of ML at 50. "
            "A fusion must improve both F1 and average precision over tuned ML, with positive lower "
            "95% paired ASIN bootstrap differences. These post-selection intervals are descriptive."
        ),
        "precisionFloor": minimum_precision,
        "referenceMlAt50": reference,
        "legacyAt70": ranking_metrics(labels, legacy, 70),
        "diagnostics": diagnostics(labels, ml, heuristic, legacy, coverage),
        "methods": methods,
        "selected": winner,
        "mlTradeoff": [
            {"threshold": threshold, "metrics": ranking_metrics(labels, ml, threshold)}
            for threshold in sorted({40, 45, 50, 55, 60, 65, 70, baseline["threshold"]})
        ],
        "learnedFusion": {
            "features": dict(zip(FEATURES, weights.tolist(), strict=True)), "l2": REGULARIZATION,
            "outerReviewerPurges": fold_purges,
        },
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--amazon-model", type=Path, default=AMAZON_MODEL)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.output.resolve() == args.amazon_model.with_suffix(".json").resolve():
        parser.error("Use a new output file to preserve the Amazon baseline.")
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    report = study(args.dataset, args.amazon_model)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    LOGGER.info("Selected %s at %s", report["selected"]["name"], report["selected"]["threshold"])
