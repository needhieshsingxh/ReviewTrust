"""Install checksum-pinned release assets without executing or redistributing them."""

import argparse
import shutil
import tempfile
import urllib.request
from pathlib import Path

from .amazon_archive import ARCHIVE, ARCHIVE_SHA256
from .indic_translation import download, model_path, sha256

ROOT = Path(__file__).resolve().parent
MODELS = {
    "amazon-model.joblib": "99faf02cc9307271b2e1a22f9e0c2cd2f072d1318a0751d62e58bb8638423395",
    "model.joblib": "94c1c74dfa9efadcede1fddaa83537231938db61dcbe27ec4d6c5aba89a1575c",
}
ARCHIVE_URL = "https://bretthollenbeckcom.wordpress.com/wp-content/uploads/2026/03/public_reviews_dataset_cleaned.csv_.zip"


def install(target, digest, copy):
    if target.is_file() and sha256(target) == digest:
        print(f"Verified {target.name}")
        return
    if target.exists():
        raise ValueError(f"Existing {target.name} differs from the pinned release. Move it aside before installing.")
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as stream:
        tmp = Path(stream.name)
        try:
            copy(stream)
            stream.flush()
            if sha256(tmp) != digest:
                raise ValueError(f"SHA-256 mismatch for {target.name}")
            tmp.chmod(0o644)
            tmp.replace(target)
        finally:
            tmp.unlink(missing_ok=True)
    print(f"Installed {target.name}")


def import_models(source):
    for name, digest in MODELS.items():
        def copy(stream):
            with (source / name).open("rb") as fixture:
                shutil.copyfileobj(fixture, stream)

        install(ROOT / "artifacts" / name, digest, copy)


def fetch_archive(stream):
    with urllib.request.urlopen(ARCHIVE_URL, timeout=60) as response:
        shutil.copyfileobj(response, stream)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", type=Path, help="Trusted local directory containing the two released fitted artifacts")
    parser.add_argument("--archive", action="store_true", help="Download the Amazon research ZIP for authorized local use")
    parser.add_argument("--indic", action="store_true", help="Download the MIT-licensed offline translation checkpoint")
    args = parser.parse_args()
    if not (args.artifact_dir or args.archive or args.indic):
        parser.error("Select at least one asset action.")
    if args.artifact_dir:
        import_models(args.artifact_dir)
    if args.archive:
        install(ARCHIVE, ARCHIVE_SHA256, fetch_archive)
    if args.indic:
        download(model_path())


if __name__ == "__main__":
    main()
