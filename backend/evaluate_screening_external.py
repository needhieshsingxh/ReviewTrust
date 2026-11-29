"""Evaluate a locked ML screening policy on the authors' untouched smartphone experiment."""

import argparse
import json
from pathlib import Path

import joblib
import pandas as pd

from .train_amazon import AMAZON_MODEL, file_digest, ranking_metrics, read_source, score_model, text_key

EXTERNAL_DIGEST = "c521f868ba929b6839609b47a4911dadc180bfb3d7105eda6a64180e19398b9f"


def evaluate(data, amazon_data, artifact, selection):
    if (
        "external" in selection or selection["selected"]["method"] != "ml-only"
        or file_digest(artifact) != selection["modelDigest"]
        or file_digest(amazon_data) != selection["datasetDigest"]
    ):
        raise ValueError("Use the locked validation-only ML report and the original Amazon artifact and archive.")
    if file_digest(data) != EXTERNAL_DIGEST:
        raise ValueError("The external CSV does not match the authors' public file digest.")

    raw = pd.read_csv(data, dtype=str, keep_default_na=False)
    fixed_condition = raw.loc[
        raw.data_source_label.eq("prolific") & raw.ownership_label.eq("owner")
        & raw.veracity_label.isin(["deceptive", "truthful"]), ["review_text", "veracity_label"],
    ].rename(columns={"review_text": "text", "veracity_label": "veracity"})
    candidates = fixed_condition.assign(
        label=fixed_condition.veracity.eq("deceptive").astype(int),
        key=fixed_condition.text.map(text_key),
    )
    candidates = candidates[candidates.key.ne("")]
    conflict = candidates.groupby("key").label.transform("nunique") > 1
    unique = candidates[~conflict].drop_duplicates("key")
    amazon_texts = set(read_source(amazon_data).text.map(text_key))
    external = unique[~unique.key.isin(amazon_texts)]
    if external.label.nunique() != 2:
        raise ValueError("The external benchmark must have both instruction labels after exclusions.")
    frozen_cutoff = selection["selected"]["threshold"]
    scores = 100 * score_model(joblib.load(artifact)["model"], external)
    return {
        "dataset": "Controlled Prolific smartphone reviews by owners",
        "source": "https://doi.org/10.1371/journal.pone.0277869",
        "datasetUrl": "https://osf.io/29euc/",
        "fileDigest": EXTERNAL_DIGEST, "license": "CC BY 4.0",
        "scope": (
            "Untouched external transfer on participant-authored smartphone reviews with instructed "
            "truthful or deceptive writing. This is a controlled authorship task, not an independent "
            "replication of paid marketplace recruitment."
        ),
        "selectedConditionRows": len(fixed_condition), "tokenlessRowsExcluded": len(fixed_condition) - len(candidates),
        "conflictingLabelRowsExcluded": int(conflict.sum()),
        "duplicatesExcluded": len(candidates) - int(conflict.sum()) - len(unique),
        "amazonExactTextMatchesExcluded": len(unique) - len(external),
        "reviews": len(external), "positive": int(external.label.sum()),
        "positiveLabel": "Instructed deceptive review",
        "threshold": frozen_cutoff,
        "metrics": ranking_metrics(external.label, scores, frozen_cutoff),
        "referenceMlAt50": ranking_metrics(external.label, scores, 50),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--amazon-dataset", type=Path, required=True)
    parser.add_argument("--amazon-model", type=Path, default=AMAZON_MODEL)
    parser.add_argument("--selection", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.output.resolve() in {args.selection.resolve(), args.amazon_model.with_suffix(".json").resolve()}:
        parser.error("Use a separate output file to preserve the validation selection and Amazon baseline.")
    report = json.loads(args.selection.read_text(encoding="utf-8"))
    report["external"] = evaluate(args.dataset, args.amazon_dataset, args.amazon_model, report)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
