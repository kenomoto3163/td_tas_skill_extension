#!/usr/bin/env python3
"""Check an image before Engage DAM upload. Offline: never uploads, never converts.

Format is decided by file content, not by extension. DAM accepts JPEG, PNG and GIF only.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
import unicodedata


class ImageError(ValueError):
    pass


EXTENSIONS = {"jpeg": ".jpg", "png": ".png", "gif": ".gif"}


def detect(data):
    if data.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data[4:8] == b"ftyp":
        return "heif-or-mp4"
    if b"<svg" in data[:4096].lower():
        return "svg"
    return None


def suggested_name(stem, ext):
    """ASCII-only file name. Non-ASCII names are replaced, not transliterated."""
    normalized = unicodedata.normalize("NFKC", stem)
    ascii_part = re.sub(r"[^A-Za-z0-9_-]+", "-", normalized).strip("-_")
    return (ascii_part[:80] or "image") + ext


def inspect(path, copy_to=None):
    source = Path(path)
    if source.is_symlink():
        raise ImageError("Symbolic links are refused; pass the real file.")
    if not source.is_file():
        raise ImageError("Not a regular file.")
    data = source.read_bytes()
    if not data:
        raise ImageError("Empty file.")
    fmt = detect(data)
    if fmt not in EXTENSIONS:
        raise ImageError(
            f"Unsupported content ({fmt or 'unknown'}). DAM upload accepts JPEG, PNG and GIF only. "
            "Ask for a converted file; this skill does not convert images.")
    name = suggested_name(source.stem, EXTENSIONS[fmt])
    warnings = []
    given = source.suffix.lower()
    if given and given not in {EXTENSIONS[fmt], ".jpeg"}:
        warnings.append(f"Extension {given} does not match the content ({fmt}); uploading as {name}.")
    if unicodedata.normalize("NFKC", source.stem) != source.stem or not source.stem.isascii():
        warnings.append(f"Non-ASCII file name replaced: {name}. Confirm the name before upload.")
    if len(data) > 10 * 1024 * 1024:
        warnings.append("Over 10 MB. The size limit is not documented; the server may reject it.")
    result = {
        "ok": True, "format": fmt, "suggested_name": name, "size_bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(), "warnings": warnings, "copied_to": None,
    }
    if copy_to:
        folder = Path(copy_to)
        folder.mkdir(parents=True, exist_ok=True)
        target = folder / name
        if target.exists():
            raise ImageError("Target name already exists in the case folder; choose another name.")
        with target.open("xb") as handle:
            handle.write(data)
        result["copied_to"] = str(target)
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("--copy-to", help="New or existing folder inside the case; writes a clean-named copy")
    args = parser.parse_args(argv)
    try:
        result = inspect(args.image, args.copy_to)
    except (ImageError, OSError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
