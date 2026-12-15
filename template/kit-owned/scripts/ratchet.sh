#!/usr/bin/env bash
# managed by eng-playbook, edit upstream
set -euo pipefail

# Always scope to the directory containing scripts/ratchet.sh so running either
# ./scripts/ratchet.sh or ./apps/<app>/scripts/ratchet.sh from repo root works identically.
SCOPE_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$SCOPE_DIR"

BASELINE_FILE="${RATCHET_BASELINE:-ratchet.baseline}"
TIGHTEN=0

if [[ "${1:-}" == "--tighten" ]]; then
  TIGHTEN=1
elif [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  cat <<'EOF'
Usage: scripts/ratchet.sh [--tighten]

Checks every rule in ratchet.baseline against the repository.
- Fails if current match count exceeds max_count (new violation added).
- Fails if current match count is below max_count (run with --tighten to lock in the lower ceiling).
- Inline exceptions must follow:
    ratchet-ignore: <rule_id> | <reason> | expires:YYYY-MM-DD | approved-by:@handle
  Expired or malformed exceptions fail the check.
EOF
  exit 0
fi

if [[ -f .eng-playbook-js-checks.json ]] ||
   { [[ -f .eng-playbook-manifest ]] && grep -Eq '(^|/)scripts/js-checks/run\.cjs$' .eng-playbook-manifest; }; then
  node scripts/js-checks/run.cjs
fi

if [[ ! -f "$BASELINE_FILE" ]]; then
  echo "ratchet: no $BASELINE_FILE found, skipping."
  exit 0
fi

python3 - "$BASELINE_FILE" "$TIGHTEN" <<'PY'
import datetime, fnmatch, os, pathlib, re, subprocess, sys

baseline_path = pathlib.Path(sys.argv[1])
tighten = sys.argv[2] == "1"
today = datetime.date.today()

# Collect candidate files (git-tracked + untracked non-ignored if in git, else walk)
def list_files():
    try:
        out = subprocess.check_output(
            ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
            stderr=subprocess.DEVNULL,
            text=True,
        )
        return [p for p in out.splitlines() if p and os.path.isfile(p)]
    except Exception:
        files = []
        for root, dirs, names in os.walk("."):
            dirs[:] = [d for d in dirs if d not in {".git", "node_modules", ".next", "dist", "build", ".venv", "__pycache__"}]
            for n in names:
                p = os.path.normpath(os.path.join(root, n))
                files.append(p)
        return sorted(files)

all_files = list_files()
ignore_re = re.compile(
    r"ratchet-ignore:\s*([A-Za-z0-9_.-]+)\s*\|\s*([^|]+?)\s*\|\s*expires:(\d{4}-\d{2}-\d{2})\s*\|\s*approved-by:(@?[A-Za-z0-9_.-]+)"
)
raw_ignore_re = re.compile(r"ratchet-ignore:")

lines = baseline_path.read_text().splitlines()
new_lines = []
failures = []
active_rules = 0
tightened = 0

for line_no, raw in enumerate(lines, 1):
    stripped = raw.strip()
    if not stripped or stripped.startswith("#"):
        new_lines.append(raw)
        continue

    left = raw.split("|", 3)
    if len(left) != 4 or "|" not in left[3]:
        failures.append(f"{baseline_path}:{line_no}: invalid format (expected 5 pipe-separated fields: rule_id|max_count|glob|regex|hint)")
        new_lines.append(raw)
        continue

    rule_id, max_str, glob_pat = [p.strip() for p in left[:3]]
    regex_pat, hint = [p.strip() for p in left[3].rsplit("|", 1)]
    try:
        max_count = int(max_str)
    except ValueError:
        failures.append(f"{baseline_path}:{line_no}: max_count '{max_str}' is not an integer")
        new_lines.append(raw)
        continue

    try:
        pattern = re.compile(regex_pat)
    except re.error as e:
        failures.append(f"{baseline_path}:{line_no}: invalid regex for '{rule_id}': {e}")
        new_lines.append(raw)
        continue

    active_rules += 1
    matches = []
    globs = [g.strip() for g in glob_pat.split(",") if g.strip()]

    for fpath in all_files:
        if fpath == str(baseline_path) or fpath.startswith(".agents/skills/") or fpath.startswith(("scripts/ratchet", "scripts/js-checks/")):
            continue
        if globs and not any(fnmatch.fnmatch(fpath, g) for g in globs):
            continue
        try:
            content = pathlib.Path(fpath).read_text(errors="ignore")
        except OSError:
            continue
        for idx, fline in enumerate(content.splitlines(), 1):
            if not pattern.search(fline):
                continue
            if raw_ignore_re.search(fline):
                im = ignore_re.search(fline)
                if not im or im.group(1) != rule_id:
                    failures.append(
                        f"[RATCHET][BAD-EXCEPTION] {fpath}:{idx} ({rule_id}): malformed ratchet-ignore. "
                        f"Required format: ratchet-ignore: {rule_id} | <reason> | expires:YYYY-MM-DD | approved-by:@handle"
                    )
                    continue
                exp = datetime.date.fromisoformat(im.group(3))
                if exp < today:
                    failures.append(
                        f"[RATCHET][EXPIRED] {fpath}:{idx} ({rule_id}): exception expired on {exp.isoformat()} "
                        f"(reason: {im.group(2).strip()}, approved by {im.group(4)}). Fix or renew."
                    )
                    continue
                # Valid active exception
                continue
            matches.append((fpath, idx, fline.strip()))

    count = len(matches)
    if count > max_count:
        sample = "\n".join(f"    {f}:{i}: {s[:120]}" for f, i, s in matches[:10])
        more = f"\n    ... and {count - 10} more" if count > 10 else ""
        failures.append(
            f"[RATCHET][FAIL] {rule_id}: found {count}, ceiling is {max_count}.\n"
            f"  Fix: {hint}\n"
            f"  Matches:\n{sample}{more}"
        )
        new_lines.append(raw)
    elif count < max_count:
        if tighten:
            new_lines.append(f"{rule_id}|{count}|{glob_pat}|{regex_pat}|{hint}")
            tightened += 1
            print(f"[RATCHET][TIGHTENED] {rule_id}: {max_count} -> {count}")
        else:
            failures.append(
                f"[RATCHET][TIGHTEN] {rule_id}: count dropped from {max_count} to {count}. "
                f"Run './scripts/ratchet.sh --tighten' to lock in the lower ceiling."
            )
            new_lines.append(raw)
    else:
        new_lines.append(raw)

if tighten and tightened > 0:
    baseline_path.write_text("\n".join(new_lines) + "\n")

if failures:
    print("\n".join(failures), file=sys.stderr)
    sys.exit(1)

print(f"ratchet: OK ({active_rules} active rule(s) checked).")
PY
