"""Pinned IndicTrans2 checkpoint and local CTranslate2 preprocessing."""

import argparse
import hashlib
import os
import re
import tempfile
import threading
import unicodedata
import urllib.request
from functools import lru_cache
from pathlib import Path

from .languages import FLORES, roman_to_devanagari

ROOT = Path(__file__).resolve().parent
DEFAULT_PATH = ROOT / "artifacts" / "indictrans2"
REPOSITORY = "adalat-ai/ct2-rotary-indictrans2-indic-en-dist-200M"
REVISION = "524aade4f724dccbc6cd5ffb5e3c5c832a2baee4"
VERSION = f"indictrans2-200m-ct2-int8@{REVISION[:12]}"
FILES = {
    "config.json": "10874b31f398169314575b99a04560b6d8944fba1c7a0d96eb89f7676bf08979",
    "model.bin": "a88c1c56918d267c4003279b2b3d4ed47f7e18a859d38ebb8491da6c422e4de8",
    "source_vocabulary.json": "26d1ba4b6e918bef2bdccf1e0370130a3d641d30f7a945898a00f56043a9d8ad",
    "target_vocabulary.json": "debadde275c3afb460bf97913d02959537a4e24350376b93f1cba878e3661453",
    "vocab/model.SRC": "ac9257c8e76b8b607705b959cc3d075656ea33032f7a974e467b8941df6e98d4",
    "vocab/model.TGT": "3cedc5cbcc740369b76201942a0f096fec7287fee039b55bdb956f301235b914",
}


def model_path():
    return Path(os.environ.get("REVIEWTRUST_INDIC_MODEL_PATH") or DEFAULT_PATH).resolve()


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def download(path):
    root = f"https://huggingface.co/{REPOSITORY}/resolve/{REVISION}/indic-en-200m-ct2/ctranslate2_model"
    for name, digest in FILES.items():
        target = path / name
        if target.is_file() and sha256(target) == digest:
            print(f"Verified {name}")
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as temporary:
            tmp_path = Path(temporary.name)
            try:
                with urllib.request.urlopen(f"{root}/{name}?download=true", timeout=60) as source:
                    while chunk := source.read(1024 * 1024):
                        temporary.write(chunk)
                temporary.flush()
                if sha256(tmp_path) != digest:
                    raise ValueError(f"SHA-256 mismatch for {name}")
                tmp_path.replace(target)
            finally:
                tmp_path.unlink(missing_ok=True)
        print(f"Installed {name}")


class IndicTranslator:
    def __init__(self, path):
        import ctranslate2
        import sentencepiece
        from indicnlp.normalize.indic_normalize import IndicNormalizerFactory
        from indicnlp.tokenize.indic_tokenize import trivial_tokenize
        from indicnlp.transliterate.unicode_transliterate import UnicodeIndicTransliterator
        from sacremoses import MosesDetokenizer

        self.split_tokens = trivial_tokenize
        self.transliterate = UnicodeIndicTransliterator.transliterate
        factory = IndicNormalizerFactory()
        self.normalizers = {code: factory.get_normalizer(code) for code in FLORES if code != "hi-Latn"}
        self.source = sentencepiece.SentencePieceProcessor(model_file=str(path / "vocab/model.SRC"))
        self.target = sentencepiece.SentencePieceProcessor(model_file=str(path / "vocab/model.TGT"))
        self.detokenizer = MosesDetokenizer(lang="en")
        self.translator = ctranslate2.Translator(str(path), device="cpu", compute_type="int8",
                                                intra_threads=2, inter_threads=1)

    def encode(self, language, sentence):
        lang = "hi" if language == "hi-Latn" else language
        text = roman_to_devanagari(sentence) if language == "hi-Latn" else sentence
        text = unicodedata.normalize("NFKC", text)
        text = "".join(str(unicodedata.decimal(char)) if char.isdecimal() else char for char in text)
        normalized = self.normalizers[lang].normalize(text)
        tokenized = " ".join(self.split_tokens(normalized, lang))
        normalized = self.transliterate(tokenized, lang, "hi").replace(" ् ", "्")
        tokens = self.source.encode(normalized, out_type=str)
        return [FLORES[language], "eng_Latn", *tokens] if 0 < len(tokens) <= 160 else None

    def translate(self, batch):
        sources, positions = [], []
        outputs = {index: [] for index in batch}
        for index, (code, text) in batch.items():
            sentences = re.split(r"(?<=[.!?।])\s+|\n+", text.strip())
            encoded = [self.encode(code, sentence) for sentence in sentences if sentence.strip()]
            if not encoded or len(encoded) > 16 or not all(encoded):
                continue
            sources.extend(encoded)
            positions.extend([index] * len(encoded))
        if not sources:
            return {}
        predictions = self.translator.translate_batch(sources, max_batch_size=512, batch_type="tokens",
                                                      max_input_length=0, max_decoding_length=256, beam_size=4)
        for position, prediction in zip(positions, predictions, strict=True):
            tokens = prediction.hypotheses[0]
            decoded = self.target.decode(tokens) if len(tokens) < 256 else ""
            outputs[position].append(self.detokenizer.detokenize(decoded.split()))
        return {key: " ".join(parts) for key, parts in outputs.items() if parts and all(parts)}


_MODEL_LOCK = threading.Lock()


@lru_cache(maxsize=1)
def _load_verified_model(path):
    if not all((path / name).is_file() and sha256(path / name) == digest for name, digest in FILES.items()):
        raise ValueError("The IndicTrans2 directory is incomplete or its file hashes differ from the pinned release.")
    return IndicTranslator(path)


def load_model(path):
    with _MODEL_LOCK:
        return _load_verified_model(path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Install the pinned local IndicTrans2 checkpoint.")
    parser.add_argument("--path", type=Path, default=model_path())
    download(parser.parse_args().path)
