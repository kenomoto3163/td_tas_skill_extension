#!/usr/bin/env python3
"""Offline heuristics for email drafts. Not a sanitizer, Liquid renderer or legal audit."""
import argparse
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

PROFILE = re.compile(r"\bprofile\.([A-Za-z_][A-Za-z0-9_]*)")
PLACEHOLDER = re.compile(r"\b(?:REPLACE_[A-Z0-9_]+|TODO|FIXME)\b|https?://(?:www\.)?example\.(?:com|org|net|invalid)\b", re.I)


class EmailParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.errors = []
        self.warnings = []
        self.hrefs = []
        self.tags = set()

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag)
        attrs = dict(attrs)
        if tag in {"script", "iframe", "object", "embed", "form", "input", "button", "video", "audio", "svg", "link", "base"}:
            self.errors.append("Unsupported or active element: " + tag)
        for name, value in attrs.items():
            if name.startswith("on"):
                self.errors.append("Event handler attribute: " + name)
            if name in {"srcdoc", "srcset"}:
                self.errors.append("Review/remove unsupported attribute: " + name)
            if name == "style" and re.search(r"expression\s*\(|javascript\s*:|@import", value or "", re.I):
                self.errors.append("Unsafe inline CSS")
            if name not in {"href", "src", "background"}:
                continue
            value = (value or "").strip()
            if name == "href":
                self.hrefs.append(value)
            if not value:
                self.errors.append("Empty " + name)
            elif "{{" in value or "{%" in value:
                self.warnings.append("Dynamic URL needs rendered verification")
            else:
                scheme = urlsplit(value).scheme.lower()
                allowed = {"https", "http", "mailto"} if name == "href" else {"https", "http"}
                if scheme not in allowed:
                    self.errors.append("Unsupported/relative URL in " + name)
                if re.search(r"[\r\n\t]", value):
                    self.errors.append("Control character in URL")
        if tag == "img" and not attrs.get("alt"):
            self.warnings.append("Image lacks descriptive alt; inspect whether it carries essential text")
        if tag == "style":
            self.warnings.append("Style blocks will be inlined/removed by Engage; verify the saved result")

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)


def check_email(html, subject, plaintext, variables=(), unsubscribe_markers=(), preheader=None):
    parser = EmailParser()
    try:
        parser.feed(html)
        parser.close()
    except ValueError:
        parser.errors.append("Malformed HTML/URL; inspect the draft")
    errors, warnings = parser.errors, parser.warnings
    if not subject.strip():
        errors.append("Subject is empty")
    if preheader is not None and len(preheader) > 220:
        errors.append("Preheader exceeds 220 characters")
    if not plaintext.strip():
        errors.append("Plaintext is empty")
    if not parser.tags.intersection({"html", "body", "table", "div", "p", "a", "h1", "h2", "img", "span"}):
        errors.append("HTML body markup is missing")
    combined = "\n".join((html, subject, plaintext, preheader or ""))
    if PLACEHOLDER.search(combined):
        errors.append("Unresolved scaffold/example placeholders remain")
    used = set(PROFILE.findall(combined))
    missing = sorted(used - set(variables))
    if missing:
        errors.append("Undeclared profile variables: " + ", ".join(missing))
    if "profile[" in combined or "profile [" in combined:
        warnings.append("Bracket/dynamic profile access needs manual variable mapping")
    if not unsubscribe_markers:
        errors.append("Supply at least one independently verified unsubscribe marker/URL")
    for marker in unsubscribe_markers:
        if not marker or not any(marker in href for href in parser.hrefs):
            errors.append("Verified unsubscribe marker is missing from HTML links")
        if not marker or marker not in plaintext:
            errors.append("Verified unsubscribe marker is missing from plaintext")
    html_urls = {href for href in parser.hrefs if href.startswith(("http://", "https://"))}
    text_urls = {url.rstrip(".,;、。）」】") for url in re.findall(r"https?://[^\s<>\"']+", plaintext)}
    if html_urls != text_urls:
        warnings.append("HTML/plaintext URL sets differ; compare destinations, UTM and unsubscribe manually")
    if set(PROFILE.findall(html + subject)) != set(PROFILE.findall(plaintext + subject)):
        warnings.append("HTML/plaintext profile-variable sets differ")
    if "<!--[if" in html.lower():
        warnings.append("Outlook conditional comments may be removed by Engage; verify rendering")
    if re.search(r"\\r\\n|\\n|\\r", html):
        warnings.append("Literal newline escapes remain; inspect their context, do not blindly replace")
    if "charset" not in html.lower():
        warnings.append("Declare UTF-8 charset in a full HTML document")
    return {
        "ok": not errors, "errors": sorted(set(errors)), "warnings": sorted(set(warnings)),
        "profile_variables": sorted(used), "html_link_count": len(parser.hrefs),
        "sha256": {"html": hashlib.sha256(html.encode()).hexdigest(),
                   "plaintext": hashlib.sha256(plaintext.encode()).hexdigest(),
                   "subject": hashlib.sha256(subject.encode()).hexdigest()},
        "limits": "Heuristic checks only; visual review, Liquid samples, factual/compliance review and saved-server comparison remain required.",
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", type=Path)
    parser.add_argument("--subject-file", required=True, type=Path)
    parser.add_argument("--plaintext", required=True, type=Path)
    parser.add_argument("--preheader-file", type=Path)
    parser.add_argument("--variable", action="append", default=[], help="Declared YAML variable name; repeat as needed")
    parser.add_argument("--unsubscribe-marker", action="append", default=[], help="Verified actual opt-out URL or Liquid marker; repeat as needed")
    args = parser.parse_args(argv)
    try:
        read = lambda path: path.read_text(encoding="utf-8-sig")
        result = check_email(read(args.html), read(args.subject_file).rstrip("\r\n"),
                             read(args.plaintext), args.variable, args.unsubscribe_marker,
                             read(args.preheader_file).rstrip("\r\n") if args.preheader_file else None)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0 if result["ok"] else 2
    except (OSError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
