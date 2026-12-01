#!/usr/bin/env python3
"""List the parent-segment merge tags used by an Engage Liquid creative.

Only text inside Liquid tags ({{ ... }} and {% ... %}) is inspected, so a URL such as
https://example.com/profile.html in plain markup is not reported. Stdlib only.

usage: python3 -I scripts/extract_variables.py creative.html [subject.txt ...]
"""
import argparse
from collections import OrderedDict
import json
from pathlib import Path
import re
import sys

LIQUID_TAG = re.compile(r"\{\{.*?\}\}|\{%.*?%\}", re.DOTALL)
PROFILE_REF = re.compile(r"(?<![A-Za-z0-9_.])profile\.([A-Za-z_][A-Za-z0-9_]*)")
PROFILE_BRACKET = re.compile(r"(?<![A-Za-z0-9_.])profile\[")


def scan_text(text, source="<text>"):
    """Return (variables, warnings). variables maps name -> ["source:line", ...]."""
    variables = OrderedDict()
    warnings = []
    for tag in LIQUID_TAG.finditer(text):
        line = text.count("\n", 0, tag.start()) + 1
        body = tag.group()
        if PROFILE_BRACKET.search(body):
            warnings.append(f"{source}:{line}: profile[...] access is not supported; use profile.<name>")
        for ref in PROFILE_REF.finditer(body):
            variables.setdefault(ref.group(1), []).append(f"{source}:{line}")
    return variables, warnings


def scan_files(paths):
    merged = OrderedDict()
    warnings = []
    for path in paths:
        variables, found = scan_text(Path(path).read_text(encoding="utf-8"), str(path))
        warnings.extend(found)
        for name, places in variables.items():
            merged.setdefault(name, []).extend(places)
    return merged, warnings


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("files", nargs="+", type=Path)
    args = parser.parse_args(argv)
    variables, warnings = scan_files(args.files)
    print(json.dumps({
        "variables": [{"name": name, "occurrences": places} for name, places in variables.items()],
        "warnings": warnings,
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
