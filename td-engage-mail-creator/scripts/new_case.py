#!/usr/bin/env python3
"""Create <workspace>/<operator>/<project>/ for one email task. Offline; never deletes or overwrites.

Shared workspaces: each person has their own operator folder, and each project has its own folder
inside it. The name "my" is reserved and never created.
"""
import argparse
import json
from pathlib import Path
import re
import sys
import unicodedata

RESERVED = {"my"}
SUBFOLDERS = ("source", "draft", "verification", "assets")
REVIEW_TEMPLATE = """# {project}

担当者: {operator}
作成: 新規作成（この記録は承認と作業の経過を残すためのものです）

## 要件

- 目的:
- 差出人・workspace:
- 件名 / preheader:
- 使う画像（DAM／承認済みURL）:
- 差し込み変数（親セグメント・列名）:

## 変更点

## 検証

- [ ] 静的QA（check_email.py）
- [ ] validate
- [ ] 同名確認（show NOT_FOUND）
- [ ] dry-run（+ 1 new templates のみ）
- [ ] プレビュー

## 承認

- 承認者の発言（そのまま引用）:
- 承認日時:
- 未解決事項（名指しで了承されたもの）:

## 登録結果

- 登録ID:
- 再取得照合（compare）:
"""


class CaseError(ValueError):
    pass


def clean_name(value, label):
    name = unicodedata.normalize("NFKC", (value or "").strip())
    name = re.sub(r"\s+", "_", name)
    if not name:
        raise CaseError(f"{label} is empty.")
    if len(name) > 40:
        raise CaseError(f"{label} is longer than 40 characters; shorten it.")
    if name.startswith("."):
        raise CaseError(f"{label} must not start with a dot.")
    if re.search(r"[/\\\x00-\x1f]", name) or name in {".", ".."}:
        raise CaseError(f"{label} contains a path separator or control character.")
    if name.lower() in RESERVED:
        raise CaseError(f"{label} '{name}' is reserved; use a person's name instead.")
    return name


def ensure_inside(child, root):
    try:
        child.resolve().relative_to(root.resolve())
    except ValueError as exc:
        raise CaseError("Target would be outside the workspace; refused.") from exc


def make_dir(path, created, existing):
    if path.is_symlink():
        raise CaseError(f"{path.name} is a symbolic link; refused.")
    if path.exists():
        if not path.is_dir():
            raise CaseError(f"{path.name} exists and is not a folder.")
        existing.append(str(path))
    else:
        path.mkdir()
        created.append(str(path))


def create_case(workspace, operator, project):
    root = Path(workspace)
    if not root.is_dir():
        raise CaseError("Workspace folder does not exist.")
    operator_name = clean_name(operator, "operator")
    project_name = clean_name(project, "project")
    operator_dir = root / operator_name
    case_dir = operator_dir / project_name
    ensure_inside(operator_dir, root)
    ensure_inside(case_dir, root)
    created, existing = [], []
    make_dir(operator_dir, created, existing)
    make_dir(case_dir, created, existing)
    for sub in SUBFOLDERS:
        make_dir(case_dir / sub, created, existing)
    review = case_dir / "review.md"
    if not review.exists():
        with review.open("x", encoding="utf-8", newline="\n") as handle:
            handle.write(REVIEW_TEMPLATE.format(project=project_name, operator=operator_name))
        created.append(str(review))
    else:
        existing.append(str(review))
    return {"operator": operator_name, "project": project_name, "case_dir": str(case_dir),
            "created": created, "existing_kept": existing,
            "next": "Use case_dir as CASE_DIR. draft/ must stay empty before `draft`; use draft-v2/ for a new version."}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", required=True, type=Path, help="Shared working folder that contains .claude/")
    parser.add_argument("--operator", required=True, help="Person's name (folder name)")
    parser.add_argument("--project", required=True, help="Project name (folder name)")
    args = parser.parse_args(argv)
    try:
        result = create_case(args.workspace, args.operator, args.project)
    except (CaseError, OSError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
