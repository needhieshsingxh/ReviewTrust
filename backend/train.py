"""Train and evaluate on a local copy of the Ott v1.4 corpus."""

import argparse
import hashlib
import json
import re
import unicodedata
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZipFile

import joblib
import pandas as pd
import sklearn
from sklearn.calibration import CalibratedClassifierCV
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support
from sklearn.model_selection import GroupShuffleSplit, StratifiedGroupKFold
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import make_pipeline
from sklearn.svm import LinearSVC

SEED = 42
DATASET = "Deceptive Opinion Spam Corpus v1.4 (Ott et al.)"
ARTIFACT = Path(__file__).resolve().parent / "artifacts" / "model.joblib"
REVIEW_PATH = re.compile(
    r"(positive|negative)_polarity/(deceptive_from_MTurk|truthful_from_(?:TripAdvisor|Web))/"
    r"fold[1-5]/[dt]_([a-zA-Z0-9_]+)_\d+\.txt$"
)


def corpus_records(source):
    def add(path, content):
        match = REVIEW_PATH.search(path)
        if match:
            _, category, hotel = match.groups()
            text = content().decode("utf-8-sig").strip()
            if not text:
                raise ValueError(f"Empty corpus review at {path}")
            records.append((text, int(category == "deceptive_from_MTurk"), hotel.casefold()))

    records = []
    if source.is_dir():
        for path in sorted(source.rglob("*.txt")):
            add(path.as_posix(), path.read_bytes)
    else:
        with ZipFile(source) as archive:
            for path in sorted(archive.namelist()):
                add(path, lambda: archive.read(path))
    if len(records) != 1600 or len({record[2] for record in records}) != 20:
        raise ValueError("Expected the complete v1.4 release (1,600 review files across 20 hotels).")
    frame = pd.DataFrame(sorted(records), columns=["text", "label", "hotel"])
    if frame["label"].value_counts().to_dict() != {0: 800, 1: 800}:
        raise ValueError("Expected 800 truthful and 800 deceptive labels in v1.4.")
    return frame


def deduplicate(frame):
    def key(text):
        text = unicodedata.normalize("NFKC", text).casefold()
        return " ".join(re.findall(r"\w+", text))

    keyed = frame.assign(key=frame.text.map(key))
    conflicting = keyed.groupby("key")["label"].transform("nunique") > 1
    clean = keyed[~conflicting].drop_duplicates("key").drop(columns="key").reset_index(drop=True)
    return clean, int(conflicting.sum())


def split_by_hotel(frame):
    train_val, test = next(GroupShuffleSplit(
        n_splits=1, test_size=0.2, random_state=SEED,
    ).split(frame, groups=frame.hotel))
    remainder = frame.iloc[train_val]
    train, val = next(GroupShuffleSplit(
        n_splits=1, test_size=0.25, random_state=SEED,
    ).split(remainder, groups=remainder.hotel))
    return remainder.iloc[train], remainder.iloc[val], frame.iloc[test]


def metrics(labels, predictions):
    precision, recall, f1, _ = precision_recall_fscore_support(
        labels, predictions, average="binary", pos_label=1, zero_division=0,
    )
    return {
        "accuracy": float(accuracy_score(labels, predictions)),
        "precision": float(precision), "recall": float(recall), "f1": float(f1),
        "confusionMatrix": confusion_matrix(labels, predictions, labels=[0, 1]).tolist(),
    }


def train(source, output):
    raw = corpus_records(source)
    digest = hashlib.sha256(raw.to_json(orient="records", force_ascii=False).encode("utf-8")).hexdigest()
    clean, conflicts = deduplicate(raw)
    training, validation, test = split_by_hotel(clean)
    folds = list(StratifiedGroupKFold(n_splits=4, shuffle=True, random_state=SEED).split(
        training.text, training.label, groups=training.hotel,
    ))
    candidates = {
        "Dummy": DummyClassifier(strategy="most_frequent", random_state=SEED),
        "Naive Bayes": MultinomialNB(),
        "Logistic Regression": LogisticRegression(max_iter=2000, random_state=SEED),
        "Linear SVM": LinearSVC(random_state=SEED),
        "Random Forest": RandomForestClassifier(n_estimators=200, random_state=SEED, n_jobs=1),
    }
    models = {}
    validation_results = {}
    for name, estimator in candidates.items():
        pipeline = make_pipeline(
            TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, max_features=20000),
            estimator,
        )
        model = CalibratedClassifierCV(pipeline, method="sigmoid", cv=folds, ensemble=False)
        model.fit(training.text, training.label)
        models[name] = model
        validation_results[name] = metrics(validation.label, model.predict(validation.text))

    selected = max(models, key=lambda name: (
        validation_results[name]["f1"], validation_results[name]["accuracy"],
    ))
    test_results = {name: metrics(test.label, model.predict(test.text)) for name, model in models.items()}

    report = {
        "dataset": DATASET, "datasetDigest": digest, "seed": SEED,
        "sklearnVersion": sklearn.__version__, "selectedModel": selected,
        "removedRows": len(raw) - len(clean), "conflictingLabelRows": conflicts,
        "positiveLabel": "deceptive", "labelOrder": ["truthful", "deceptive"],
        "splits": {
            name: {
                "reviews": len(part), "hotels": sorted(part.hotel.unique()),
                "truthful": int((part.label == 0).sum()), "deceptive": int((part.label == 1).sum()),
            }
            for name, part in (("train", training), ("validation", validation), ("test", test))
        },
        "models": [
            {"name": name, "validation": validation_results[name], "test": test_results[name]}
            for name in models
        ],
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=output.parent, prefix=".training-", delete=False) as temporary:
        path = Path(temporary.name)
    try:
        joblib.dump({"model": models[selected], "evaluation": report}, path, compress=3)
        path.replace(output)
    finally:
        path.unlink(missing_ok=True)
    output.with_suffix(".json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", required=True, type=Path, help="Ott v1.4 ZIP or extracted directory")
    parser.add_argument("--output", type=Path, default=ARTIFACT)
    args = parser.parse_args()
    try:
        print(json.dumps(train(args.dataset, args.output), indent=2))
    except (OSError, ValueError) as error:
        parser.exit(1, f"Training failed: {error}\n")
