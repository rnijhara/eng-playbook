#!/usr/bin/env python3
# managed by eng-playbook, edit upstream
"""Validate PR descriptions require real Why and Verification evidence."""

import os
import re
import sys

REQUIRED_SECTIONS = ("Why", "Verification")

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


def validate_pr_body(body: str) -> list[str]:
    errors: list[str] = []
    sections = parse_sections(body)

    for sec in REQUIRED_SECTIONS:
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


def main() -> int:
    if len(sys.argv) > 1 and sys.argv[1] != "-":
        with open(sys.argv[1], encoding="utf-8") as fh:
            body = fh.read()
    elif "PR_BODY" in os.environ:
        body = os.environ["PR_BODY"]
    else:
        body = sys.stdin.read()

    errors = validate_pr_body(body)
    if errors:
        print("PR body check failed:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print("PR body check passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
