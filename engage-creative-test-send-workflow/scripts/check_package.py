#!/usr/bin/env python3
"""Distribution hygiene for this public package. Not a complete secret scanner.

Rejects customer-specific IDs (parent-segment database names, numeric console IDs),
fixed UUIDs, non-example email addresses, .env files, symlinks and any --forbid text.
Run after editing and before pushing.
"""
import argparse
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
TEXT_SUFFIXES = {".md", ".dig", ".sql", ".yml", ".yaml", ".json", ".txt", ".py", ".html"}
EXAMPLE_DOMAINS = {"example.com", "example.org", "example.net", "example.invalid"}
EMAIL_RE = re.compile(r"[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
UUID_RE = re.compile(r"\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b", re.IGNORECASE)
PS_DATABASE_RE = re.compile(r"cdp_audience_\d+")
CONSOLE_ID_RE = re.compile(r"/app/[a-z]+/\d+")


def check(root, forbidden=()):
    errors = []
    for path in sorted(root.rglob("*")):
        relative = path.relative_to(root)
        if any(part in {"__pycache__", ".git"} for part in relative.parts):
            continue
        if path.is_symlink():
            errors.append(f"{relative}: do not distribute symlinks")
            continue
        if not path.is_file():
            continue
        if path.name == ".env" or path.name.startswith(".env."):
            errors.append(f"{relative}: do not distribute environment files")
            continue
        if path.suffix not in TEXT_SUFFIXES:
            continue
        text = path.read_text(encoding="utf-8")
        for number, line in enumerate(text.splitlines(), 1):
            if any(value and value.casefold() in line.casefold() for value in forbidden):
                errors.append(f"{relative}:{number}: forbidden customer-specific text")
            if PS_DATABASE_RE.search(line):
                errors.append(f"{relative}:{number}: numeric parent-segment database name; use cdp_audience_<ID>")
            if CONSOLE_ID_RE.search(line):
                errors.append(f"{relative}:{number}: numeric console ID; use a <PLACEHOLDER>")
            if UUID_RE.search(line):
                errors.append(f"{relative}:{number}: fixed UUID; use a REPLACE_ placeholder")
            for match in EMAIL_RE.finditer(line):
                domain = match.group().rsplit("@", 1)[1].lower().rstrip(".")
                if domain not in EXAMPLE_DOMAINS and not domain.endswith((".invalid", ".example")):
                    errors.append(f"{relative}:{number}: non-example email address")
    return errors


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", nargs="?", type=Path, default=ROOT)
    parser.add_argument("--forbid", action="append", default=[],
                        help="customer-specific text to reject (repeatable); values stay on your machine")
    args = parser.parse_args(argv)
    errors = check(args.root.resolve(), args.forbid)
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print("Distribution hygiene checks passed (not a complete secret or SQL scanner).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
