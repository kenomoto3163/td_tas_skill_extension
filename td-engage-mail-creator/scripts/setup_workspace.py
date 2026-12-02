#!/usr/bin/env python3
"""Verify a deployed copy of this skill, then install or update the workspace CLAUDE.md block. Offline.

- Checks that every file in setup/manifest.txt exists and is not empty.
- Updates only the block between the BEGIN/END markers in <workspace>/CLAUDE.md.
  Other content is kept. A backup is written before any existing file is changed.
- Never creates or touches person or project folders.
"""
import argparse
from datetime import datetime
import json
from pathlib import Path
import shutil
import sys

BEGIN = "<!-- BEGIN td-engage-mail-creator -->"
END = "<!-- END td-engage-mail-creator -->"
SKILL_NAME = "td-engage-mail-creator"


class SetupError(ValueError):
    pass


def skill_dir():
    """This script lives in <skill>/scripts/."""
    return Path(__file__).resolve().parent.parent


def read_manifest(skill):
    lines = (skill / "setup" / "manifest.txt").read_text(encoding="utf-8").splitlines()
    return [line.strip() for line in lines if line.strip() and not line.startswith("#")]


def check_files(skill):
    missing, empty = [], []
    for rel in read_manifest(skill):
        path = skill / rel
        if not path.is_file():
            missing.append(rel)
        elif path.stat().st_size == 0:
            empty.append(rel)
    name_ok = False
    skill_md = skill / "SKILL.md"
    if skill_md.is_file():
        parts = skill_md.read_text(encoding="utf-8").split("---", 2)
        name_ok = len(parts) == 3 and f"name: {SKILL_NAME}" in parts[1]
    return {"missing": missing, "empty": empty, "skill_name_ok": name_ok}


def write_text(path, text):
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(text)


def backup(path):
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    target = path.with_name(f"{path.name}.bak-{stamp}")
    shutil.copy2(path, target)
    return str(target)


def update_claude_md(target, block_text):
    """Return (status, backup_path). Raises SetupError if the markers are unbalanced."""
    block = block_text.strip("\n") + "\n"
    if not target.exists():
        with target.open("x", encoding="utf-8", newline="\n") as handle:
            handle.write(block)
        return "created", None
    text = target.read_text(encoding="utf-8")
    begins, ends = text.count(BEGIN), text.count(END)
    if begins == 0 and ends == 0:
        kept_backup = backup(target)
        write_text(target, text.rstrip("\n") + "\n\n" + block)
        return "appended", kept_backup
    if begins == 1 and ends == 1 and text.index(BEGIN) < text.index(END):
        start = text.index(BEGIN)
        end = text.index(END) + len(END)
        updated = text[:start] + block.rstrip("\n") + text[end:]
        if updated == text:
            return "unchanged", None
        kept_backup = backup(target)
        write_text(target, updated)
        return "updated", kept_backup
    raise SetupError("CLAUDE.md has missing, repeated or misordered td-engage-mail-creator markers; fix them by hand.")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", required=True, type=Path, help="Shared working folder (contains .claude/)")
    parser.add_argument("--check-only", action="store_true", help="Verify files only; do not touch CLAUDE.md")
    args = parser.parse_args(argv)
    skill = skill_dir()
    result = {"skill_dir": str(skill), "warnings": []}
    try:
        if not args.workspace.is_dir():
            raise SetupError("Workspace folder does not exist.")
        check = check_files(skill)
        result.update(check)
        if check["missing"] or check["empty"] or not check["skill_name_ok"]:
            result["ok"] = False
            print(json.dumps(result, ensure_ascii=False, indent=2))
            return 2
        expected = args.workspace.resolve() / ".claude" / "skills" / SKILL_NAME
        if skill.resolve() != expected:
            result["warnings"].append(f"Skill is not at {expected}; CLAUDE.md still refers to the workspace skill path.")
        if args.check_only:
            result["claude_md"] = "not changed (--check-only)"
        else:
            block = (skill / "setup" / "CLAUDE.block.md").read_text(encoding="utf-8")
            status, kept_backup = update_claude_md(args.workspace / "CLAUDE.md", block)
            result["claude_md"] = status
            result["backup"] = kept_backup
        result["ok"] = True
    except (SetupError, OSError, ValueError) as exc:
        result["ok"] = False
        result["error"] = str(exc)
        print(json.dumps(result, ensure_ascii=False, indent=2), file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
