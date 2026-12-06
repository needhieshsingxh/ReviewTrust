#!/usr/bin/env python3
"""Build deterministic icons and a validated, reproducible MV3 extension ZIP."""

import argparse
import base64
import hashlib
import json
import re
import struct
import zlib
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / "extension"
EXPECTED_ID = "jnidcblgjlgpekhpjgeljhfnifikjagd"
EXPECTED_PERMISSIONS = {"activeTab", "identity", "storage"}
EXPECTED_HOSTS = {
    "https://reviewtrust-theta.vercel.app/*",
    "http://127.0.0.1:3000/*",
}
RELEASE_HOSTS = {"https://reviewtrust-theta.vercel.app/*"}


def pixel_inside(x, y, polygon):
    inside = False
    previous = polygon[-1]
    for current in polygon:
        x1, y1 = previous
        x2, y2 = current
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
        previous = current
    return inside


def draw_polygon(pixels, size, polygon, color):
    scale = size / 128
    scaled = [(x * scale, y * scale) for x, y in polygon]
    min_x = max(0, int(min(x for x, _ in scaled)))
    max_x = min(size, int(max(x for x, _ in scaled)) + 1)
    min_y = max(0, int(min(y for _, y in scaled)))
    max_y = min(size, int(max(y for _, y in scaled)) + 1)
    for y in range(min_y, max_y):
        for x in range(min_x, max_x):
            if pixel_inside(x + 0.5, y + 0.5, scaled):
                offset = (y * size + x) * 4
                pixels[offset:offset + 4] = color


def draw_segment(pixels, size, start, end, color, width):
    scale = size / 128
    x1, y1 = (coordinate * scale for coordinate in start)
    x2, y2 = (coordinate * scale for coordinate in end)
    radius = width * scale / 2
    length_squared = (x2 - x1) ** 2 + (y2 - y1) ** 2
    for y in range(max(0, int(min(y1, y2) - radius)), min(size, int(max(y1, y2) + radius) + 1)):
        for x in range(max(0, int(min(x1, x2) - radius)), min(size, int(max(x1, x2) + radius) + 1)):
            px, py = x + 0.5, y + 0.5
            projection = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / length_squared
            projection = min(1, max(0, projection))
            distance = ((px - x1 - projection * (x2 - x1)) ** 2
                        + (py - y1 - projection * (y2 - y1)) ** 2) ** 0.5
            if distance <= radius:
                offset = (y * size + x) * 4
                pixels[offset:offset + 4] = color


def png_chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)


def icon_png(size):
    pixels = bytearray(size * size * 4)
    draw_polygon(pixels, size, [
        (64, 8), (108, 23), (105, 61), (94, 83), (64, 115),
        (34, 83), (23, 61), (20, 23),
    ], bytes((37, 99, 235, 255)))
    draw_segment(pixels, size, (39, 63), (55, 78), bytes((255, 255, 255, 255)), 10)
    draw_segment(pixels, size, (55, 78), (88, 47), bytes((255, 255, 255, 255)), 10)
    rows = b"".join(b"\0" + pixels[y * size * 4:(y + 1) * size * 4] for y in range(size))
    header = struct.pack(">2I5B", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", header) + png_chunk(b"IDAT", zlib.compress(rows, 9)) + png_chunk(b"IEND", b"")


def validate_manifest():
    manifest_path = EXTENSION / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("manifest_version") != 3:
        raise ValueError("The extension must use Manifest V3.")
    if set(manifest.get("permissions", [])) != EXPECTED_PERMISSIONS:
        raise ValueError("ReviewTrust extension permissions differ from the approved minimum.")
    if set(manifest.get("host_permissions", [])) != EXPECTED_HOSTS:
        raise ValueError("ReviewTrust extension host permissions differ from the approved origins.")
    if manifest.get("content_scripts") or manifest.get("web_accessible_resources"):
        raise ValueError("Automatic page access and web-accessible extension resources are not permitted.")
    public_key = base64.b64decode(manifest["key"], validate=True)
    extension_id = "".join(chr(ord("a") + (byte >> shift & 15)) for byte in hashlib.sha256(public_key).digest()[:16] for shift in (4, 0))
    if extension_id != EXPECTED_ID:
        raise ValueError(f"Manifest public key does not derive the configured extension ID: {extension_id}")
    required = [
        "manifest.json", "popup.html", "popup.css", "popup.mjs", "service-worker.mjs",
        "marketplaces.mjs",
    ]
    for name in required:
        if not (EXTENSION / name).is_file():
            raise FileNotFoundError(f"Required extension file is missing: {name}")
    for name in ("16", "32", "48", "128"):
        relative = f"icons/icon-{name}.png"
        image = EXTENSION / relative
        image.parent.mkdir(parents=True, exist_ok=True)
        image.write_bytes(icon_png(int(name)))
        sections = [manifest.get("icons", {})]
        if name in manifest.get("action", {}).get("default_icon", {}):
            sections.append(manifest["action"]["default_icon"])
        for section in sections:
            if section.get(name) != relative:
                raise ValueError(f"Manifest references a different {name}px icon.")
    for source in EXTENSION.rglob("*"):
        if not source.is_file() or source.suffix not in {".html", ".mjs"}:
            continue
        text = source.read_text(encoding="utf-8")
        if re.search(r"<script[^>]+src=[\"']https?://", text, re.IGNORECASE):
            raise ValueError(f"Remote executable script found in {source.relative_to(EXTENSION)}.")
        if re.search(r"(?:from|import)\s*[\"']https?://", text):
            raise ValueError(f"Remote module import found in {source.relative_to(EXTENSION)}.")
    return manifest


def package(output):
    manifest = validate_manifest()
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, "w", ZIP_DEFLATED, compresslevel=9) as archive:
        for path in sorted(EXTENSION.rglob("*")):
            if not path.is_file() or "tests" in path.relative_to(EXTENSION).parts:
                continue
            relative = path.relative_to(EXTENSION).as_posix()
            info = ZipInfo(f"extension/{relative}", date_time=(2020, 1, 1, 0, 0, 0))
            info.compress_type = ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            content = path.read_bytes()
            if relative == "manifest.json":
                release_manifest = {**manifest, "host_permissions": sorted(RELEASE_HOSTS)}
                content = (json.dumps(release_manifest, indent=2) + "\n").encode()
            archive.writestr(info, content, compress_type=ZIP_DEFLATED, compresslevel=9)
    print(f"Packaged ReviewTrust extension v{manifest['version']}: {output}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    manifest = json.loads((EXTENSION / "manifest.json").read_text(encoding="utf-8"))
    output = args.output or ROOT / "public" / "downloads" / f"reviewtrust-extension-{manifest['version']}.zip"
    package(output.resolve())


if __name__ == "__main__":
    main()
