"""Audit the locked validation score rankings without fitting or changing a model."""

import argparse
import json
from pathlib import Path

import joblib
import numpy as np
from sklearn.metrics import roc_auc_score

from .pipeline import hybrid_suspicion
from .train_amazon import AMAZON_MODEL, file_digest, ranking_metrics, read_source, score_model
from .train_screening import (
    FEATURES, WEIGHTS, learned_scores, signals_for_partition, validation_inputs, weighted_scores,
)

LOCKED = Path(__file__).resolve().parents[1] / "docs" / "SCREENING_EVALUATION_RESULTS.json"


def audit(dataset, artifact, locked):
    dataset_digest, model_digest = file_digest(dataset), file_digest(artifact)
    if dataset_digest != locked["datasetDigest"] or model_digest != locked["modelDigest"]:
        raise ValueError("Use the original Amazon dataset and released model for the audit.")
    bundle = joblib.load(artifact)
    source = read_source(dataset)
    parts, owner = validation_inputs(source, bundle, dataset_digest)
    validation = parts["validation"]
    labels = validation.label.to_numpy()
    heuristic, evidence, _, context = signals_for_partition(source, validation, parts["train"], owner, "validation")
    probabilities = score_model(bundle["model"], validation)
    ml = 100 * probabilities
    weights = np.asarray([locked["learnedFusion"]["features"][feature] for feature in FEATURES])
    scores = {
        "ml-only": ml,
        "heuristic-only": heuristic,
        **{f"weighted-{weight}": weighted_scores(ml, heuristic, weight) for weight in WEIGHTS},
        "learned-boost": learned_scores(probabilities, evidence, weights),
        "legacy-65-35": np.asarray([hybrid_suspicion(m, h) for m, h in zip(ml, heuristic, strict=True)]),
    }
    operating_points = {row["method"]: (row["threshold"], row["metrics"]) for row in locked["methods"]}
    operating_points["legacy-65-35"] = 70, locked["legacyAt70"]
    rows = []
    for method, (threshold, published) in operating_points.items():
        values = scores[method]
        metrics = ranking_metrics(labels, values, threshold)
        if metrics != published:
            raise ValueError(f"The recomputed {method} metrics differ from the locked validation results.")
        rows.append({
            "method": method, "threshold": threshold, "metrics": {
                **metrics, "rocAuc": float(roc_auc_score(labels, values)),
            },
        })

    # Keep the existing reviewer-activity and temporal points. Exclude wording,
    # sentiment, length and rating-text mismatch. A trigger on either rule flags.
    behavior = 40 * evidence[:, FEATURES.index("reviewerActivity")] + 20 * evidence[:, FEATURES.index("temporalBurst")]
    rows.append({
        "method": "behavior-only", "threshold": 20, "metrics": {
            **ranking_metrics(labels, behavior, 20), "rocAuc": float(roc_auc_score(labels, behavior)),
        },
    })
    return {
        "study": "amazon-screening-v2-validation-audit", "datasetDigest": dataset_digest, "modelDigest": model_digest,
        "validationMembershipDigest": bundle["evaluation"]["splits"]["validation"]["membershipDigest"],
        "validation": {
            "reviews": len(labels), "positive": int(labels.sum()), "context": context,
            "positiveLabel": "Recruitment-linked proxy", "negativeLabel": "Comparison proxy",
        },
        "scope": "Diagnostic comparison on the existing validation split. No model fitting or threshold selection.",
        "behaviorOnly": "40 points for unusual reviewer activity and 20 for temporal burst. Flag either observation.",
        "methods": rows,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--amazon-model", type=Path, default=AMAZON_MODEL)
    args = parser.parse_args()
    report = audit(args.dataset, args.amazon_model, json.loads(LOCKED.read_text(encoding="utf-8")))
    print(json.dumps(report, indent=2))
