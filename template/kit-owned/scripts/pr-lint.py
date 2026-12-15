#!/usr/bin/env python3
# managed by eng-playbook, edit upstream
"""Validate PR descriptions require real rationale and verification evidence."""

import argparse
import os
from pathlib import Path
import re
import sys

DEFAULT_SECTIONS = ("Why", "Verification")

BOILERPLATE_PATTERNS = [
    r"^(n/?a|none|tbd|todo|wip|\.+|-+)$",
    r"^(tests?\s+pass(ed|ing)?|all\s+tests?\s+pass(ed|ing)?|ci\s+(is\s+)?green|it\s+compiles?|builds?\s+(ok|cleanly|fine)|looks?\s+good|lgtm|works?\s+(locally|for\s+me)|tested|verified)\.?$",
]

HTML_COMMENT_RE = re.compile(r"<!--.*?-->", re.S)
HEADING_RE = re.compile(r"^##\s+(.+?)\s*$", re.M)


def parse_sections(body: str) -> dict[str, str]:
    cleaned = HTML_COMMENT_RE.sub("", body or "")
    matches = list(HEADING_RE.finditer(cleaned))
    sections: dict[str, str] = {}
    for idx, m in enumerate(matches):
        name = m.group(1).strip()
        start = m.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(cleaned)
        sections[name.lower()] = cleaned[start:end].strip()
    return sections


def is_boilerplate(text: str) -> bool:
    collapsed = " ".join(text.split()).strip()
    if len(collapsed) < 12:
        return True
    lower = collapsed.lower()
    for pat in BOILERPLATE_PATTERNS:
        if re.match(pat, lower):
            return True
    return False


def validate_pr_body(body: str, required_sections: tuple[str, ...] = DEFAULT_SECTIONS) -> list[str]:
    errors: list[str] = []
    sections = parse_sections(body)

    for sec in required_sections:
        key = sec.lower()
        if key not in sections:
            errors.append(f"Missing required section '## {sec}'.")
            continue
        content = sections[key]
        if not content:
            errors.append(f"Section '## {sec}' is empty.")
            continue
        if is_boilerplate(content):
            errors.append(
                f"Section '## {sec}' looks like placeholder or boilerplate ('{content[:60]}'). "
                f"Provide real context or concrete verification evidence (commands run, observed output, screenshot/video, or why verification was skipped)."
            )

    return errors


def parse_section_list(raw: str | None) -> tuple[str, ...]:
    if not raw:
        return DEFAULT_SECTIONS
    parts = tuple(s.strip() for s in raw.split(",") if s.strip())
    return parts or DEFAULT_SECTIONS


def installed_sections() -> str:
    config = Path(__file__).resolve().parent.parent / ".eng-playbook-pr-sections"
    return config.read_text(encoding="utf-8").strip() if config.is_file() else ""


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate required PR description sections.")
    parser.add_argument("file", nargs="?", default=None, help="Path to PR body file, or '-' for stdin")
    parser.add_argument(
        "--sections",
        default=os.environ.get("PR_LINT_SECTIONS"),
        help="Comma-separated list of required H2 section names (default: 'Why,Verification')",
    )
    args = parser.parse_args()

    if args.file and args.file != "-":
        with open(args.file, encoding="utf-8") as fh:
            body = fh.read()
    elif "PR_BODY" in os.environ and args.file != "-":
        body = os.environ["PR_BODY"]
    else:
        body = sys.stdin.read()

    required = parse_section_list(args.sections or installed_sections())
    errors = validate_pr_body(body, required)
    if errors:
        print("PR body check failed:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(f"PR body check passed ({', '.join(required)}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
