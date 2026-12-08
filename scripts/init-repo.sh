#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
KIT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
VERSION="$(tr -d '[:space:]' < "$KIT_ROOT/VERSION")"
KIT_OWNED="$KIT_ROOT/template/kit-owned"
REPO_OWNED="$KIT_ROOT/template/repo-owned"

MODE="init"
TARGET_DIR=""

usage() {
  cat <<'EOF'
Usage:
  init-repo.sh [--update] <target-repo-dir>

Modes:
  (default)  First-time init: installs kit-owned files, creates missing repo-owned files,
             and inserts the managed eng-playbook block into AGENTS.md.
  --update   Updates kit-owned files and refreshes the marked block inside AGENTS.md.
             Never overwrites repo-owned files (Rule Table, ratchet.baseline, scripts/check,
             CODEOWNERS, pull_request_template.md, or repo-generated verify-* skills).
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --update)
      MODE="update"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      if [[ -z "$TARGET_DIR" ]]; then
        TARGET_DIR="$1"
        shift
      else
        echo "Error: unexpected argument '$1'" >&2
        usage >&2
        exit 1
      fi
      ;;
  esac
done

if [[ -z "$TARGET_DIR" ]]; then
  echo "Error: missing <target-repo-dir>" >&2
  usage >&2
  exit 1
fi

if [[ ! -d "$TARGET_DIR" ]]; then
  echo "Error: target directory '$TARGET_DIR' does not exist" >&2
  exit 1
fi

TARGET_DIR="$(cd "$TARGET_DIR" && pwd)"

CREATED=()
UPDATED=()
REMOVED=()
SKIPPED=()
WARNINGS=()

MANIFEST_FILE="$TARGET_DIR/.eng-playbook-manifest"
NEW_MANIFEST=()

# 1. Copy kit-owned files (always written in both init and --update)
while IFS= read -r -d '' src; do
  rel="${src#"$KIT_OWNED"/}"
  NEW_MANIFEST+=("$rel")
  dest="$TARGET_DIR/$rel"
  mkdir -p "$(dirname "$dest")"
  if [[ -f "$dest" ]]; then
    if ! cmp -s "$src" "$dest"; then
      cp -p "$src" "$dest"
      UPDATED+=("$rel")
    else
      SKIPPED+=("$rel (unchanged)")
    fi
  else
    cp -p "$src" "$dest"
    CREATED+=("$rel")
  fi
done < <(find "$KIT_OWNED" -type f -print0 | sort -z)

# 1b. Prune stale kit-owned files removed in newer kit versions (never touches repo-owned files)
if [[ -f "$MANIFEST_FILE" ]]; then
  while IFS= read -r old_rel; do
    [[ -n "$old_rel" ]] || continue
    still_present=0
    for cur in "${NEW_MANIFEST[@]}"; do
      if [[ "$cur" == "$old_rel" ]]; then
        still_present=1
        break
      fi
    done
    if [[ "$still_present" -eq 0 && -f "$TARGET_DIR/$old_rel" ]]; then
      rm -f "$TARGET_DIR/$old_rel"
      rmdir -p "$(dirname "$TARGET_DIR/$old_rel")" 2>/dev/null || true
      REMOVED+=("$old_rel")
    fi
  done < "$MANIFEST_FILE"
fi

# 2. Copy repo-owned files (only if missing; never overwrite)
while IFS= read -r -d '' src; do
  rel="${src#"$REPO_OWNED"/}"
  # AGENTS.md is handled separately via marker-block merge below
  if [[ "$rel" == "AGENTS.md" ]]; then
    continue
  fi
  dest="$TARGET_DIR/$rel"
  mkdir -p "$(dirname "$dest")"
  if [[ -e "$dest" ]]; then
    SKIPPED+=("$rel (repo-owned, kept)")
    if [[ "$rel" == "CLAUDE.md" ]] && ! grep -q "@AGENTS.md" "$dest" 2>/dev/null; then
      WARNINGS+=("Existing CLAUDE.md does not import @AGENTS.md. Consider adding '@AGENTS.md' at the top.")
    fi
  else
    cp -p "$src" "$dest"
    CREATED+=("$rel")
  fi
done < <(find "$REPO_OWNED" -type f -print0 | sort -z)

# 3. Merge or create AGENTS.md using marker block
AGENTS_DEST="$TARGET_DIR/AGENTS.md"
AGENTS_TEMPLATE="$REPO_OWNED/AGENTS.md"

python3 - "$AGENTS_TEMPLATE" "$AGENTS_DEST" "$VERSION" <<'PY'
import pathlib, re, sys

tpl_path = pathlib.Path(sys.argv[1])
dest_path = pathlib.Path(sys.argv[2])
version = sys.argv[3]

tpl = tpl_path.read_text()
block_re = re.compile(r"<!-- eng-playbook:start[^>]*-->.*?<!-- eng-playbook:end -->", re.S)
m = block_re.search(tpl)
if not m:
    raise SystemExit("Template AGENTS.md missing eng-playbook marker block")

managed_block = re.sub(
    r"<!-- eng-playbook:start[^>]*-->",
    f"<!-- eng-playbook:start v{version} -->",
    m.group(0),
    count=1,
)

if not dest_path.exists():
    out = block_re.sub(lambda _: managed_block, tpl, count=1)
    dest_path.write_text(out)
    print("AGENTS_STATUS=created")
else:
    existing = dest_path.read_text()
    if block_re.search(existing):
        updated = block_re.sub(lambda _: managed_block, existing, count=1)
        if updated != existing:
            dest_path.write_text(updated)
            print("AGENTS_STATUS=updated")
        else:
            print("AGENTS_STATUS=unchanged")
    else:
        sep = "\n\n" if existing.endswith("\n") else "\n\n"
        dest_path.write_text(existing.rstrip("\n") + sep + managed_block + "\n")
        print("AGENTS_STATUS=merged")
PY

# Capture AGENTS.md status cleanly
AGENTS_STATUS="$(python3 - "$AGENTS_TEMPLATE" "$AGENTS_DEST" "$VERSION" <<'PY'
import pathlib, re, sys
dest = pathlib.Path(sys.argv[2]).read_text()
print("present" if "<!-- eng-playbook:start" in dest else "missing")
PY
)"
if [[ "$AGENTS_STATUS" != "present" ]]; then
  echo "Error: failed to write managed block in AGENTS.md" >&2
  exit 1
fi

# 4. Record installed version and kit-owned manifest
printf '%s\n' "$VERSION" > "$TARGET_DIR/.eng-playbook-version"
printf '%s\n' "${NEW_MANIFEST[@]}" > "$MANIFEST_FILE"

echo ""
echo "eng-playbook $MODE complete (v$VERSION) -> $TARGET_DIR"
echo "  Created: ${#CREATED[@]} file(s)"
for f in "${CREATED[@]:-}"; do [[ -n "$f" ]] && echo "    + $f"; done
echo "  Updated: ${#UPDATED[@]} file(s)"
for f in "${UPDATED[@]:-}"; do [[ -n "$f" ]] && echo "    ~ $f"; done
echo "  Removed: ${#REMOVED[@]} file(s)"
for f in "${REMOVED[@]:-}"; do [[ -n "$f" ]] && echo "    - $f"; done
echo "  Skipped: ${#SKIPPED[@]} file(s)"
for f in "${SKIPPED[@]:-}"; do [[ -n "$f" ]] && echo "    = $f"; done
if [[ ${#WARNINGS[@]} -gt 0 ]]; then
  echo "  Warnings:"
  for w in "${WARNINGS[@]}"; do echo "    ! $w"; done
fi
echo ""
echo "Next steps in $TARGET_DIR:"
echo "  1. Fill in ./scripts/check with your repo's lint, typecheck, test, and build commands."
echo "  2. Update .github/CODEOWNERS with your team handles."
echo "  3. Fill in the Commands & Folder Map in AGENTS.md, then run ./scripts/check."
