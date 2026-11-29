"""Versioned screening policy for new analyses and presentation of saved results."""

import hashlib
import json
import logging
import re
from pathlib import Path

VERSION = "ml-screening-v2"
DEFAULT_POLICY = {"method": "ml-only", "threshold": 50, "source": "Unvalidated default"}
STUDY_PATH = Path(__file__).resolve().parents[1] / "docs" / "SCREENING_EVALUATION_RESULTS.json"
LOGGER = logging.getLogger(__name__)


def load_study():
    try:
        study = json.loads(STUDY_PATH.read_text(encoding="utf-8"))
        selected = study["selected"]
        digest = study["modelDigest"]
        if (study.get("study") != "amazon-screening-v2" or selected.get("method") != "ml-only"
                or type(selected.get("threshold")) is not int or not 5 <= selected["threshold"] <= 95
                or not re.fullmatch(r"[a-f0-9]{64}", digest)):
            raise ValueError("Invalid published screening policy")
        return study
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        LOGGER.warning("The published screening study could not be loaded. The default cutoff is unvalidated.")
        return None


def policy_for_artifact(study, artifact):
    if study and artifact and artifact.is_file():
        with artifact.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        selected = study["selected"]
        if digest == study["modelDigest"]:
            return {"method": "ml-only", "threshold": selected["threshold"], "source": "Amazon validation"}
    return DEFAULT_POLICY.copy()


def decision_label(classification, screening):
    if screening:
        return {"Likely Genuine": "Below threshold", "Suspicious": "Flagged for review"}.get(
            classification, classification,
        )
    return classification
