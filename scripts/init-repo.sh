#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
KIT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
VERSION="$(tr -d '[:space:]' < "$KIT_ROOT/VERSION")"
KIT_OWNED="$KIT_ROOT/template/kit-owned"
REPO_OWNED="$KIT_ROOT/template/repo-owned"

MODE="init"
SUBDIR=""
SKILLS_DIR_OPT=""
PR_SECTIONS=""
JS_CHECKS=""
WITH_CI=0
WITH_PR_LINT=0
SKIP_CODEOWNERS=0
TARGET_DIR=""

usage() {
  cat <<'EOF'
Usage:
  init-repo.sh [options] <target-repo-dir>

GitHub Actions workflows are NOT installed by default (opt in with --with-ci / --with-pr-lint).

Options:
  --verify                 Check the installed kit against this checkout without changing the target.
  --skip-codeowners        Leave .github/CODEOWNERS untouched, including when absent.
  --update                 Update kit-owned files and refresh the managed AGENTS.md block.
                           Never overwrites repo-owned files or generated verify-* skills.
  --subdir <relpath>       Monorepo app-scoped install (e.g., --subdir apps/web-app).
                           Installs AGENTS.md, scripts/check, ratchet, and skills inside <relpath>,
                           and leaves root repo files untouched.
  --skills-dir <relpath>   Override where kit skills are installed relative to repo root
                           (default: .agents/skills, or <subdir>/.agents/skills with --subdir).
  --js-checks <selection>  Enable JS/TS checks on setup (all, none or a comma-separated subset of
                           no-new-comments,no-new-suppressions,no-disabled-tests).
                           Updates preserve the scoped .eng-playbook-js-checks.json.
  --with-ci                Opt in to creating a repo-owned GitHub Actions check workflow
                           (.github/workflows/check.yml or check-<slug>.yml). Never overwritten on --update.
  --with-pr-lint           Opt in to installing the kit-owned PR briefing lint workflow
                           (.github/workflows/pr-lint.yml or pr-lint-<slug>.yml).
  --pr-sections <csv>      Required PR body H2 headings for local and CI checks (default: "Why,Verification").
                           Example: --pr-sections "What Changed,Test Evidence"
  -h, --help               Show this help.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-codeowners)
      SKIP_CODEOWNERS=1
      shift
      ;;
    --update|--verify)
      if [[ "$MODE" != init ]]; then
        echo "Choose either --update or --verify." >&2
        exit 1
      fi
      MODE="${1#--}"
      shift
      ;;
    --subdir)
      SUBDIR="${2:-}"
      shift 2
      ;;
    --skills-dir)
      SKILLS_DIR_OPT="${2:-}"
      shift 2
      ;;
    --js-checks)
      JS_CHECKS="${2:?--js-checks needs a selection}"
      shift 2
      ;;
    --with-ci)
      WITH_CI=1
      shift
      ;;
    --with-pr-lint)
      WITH_PR_LINT=1
      shift
      ;;
    --pr-sections)
      PR_SECTIONS="${2:-}"
      shift 2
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

# Normalize SUBDIR (strip leading ./ and trailing /)
SUBDIR="${SUBDIR#./}"
SUBDIR="${SUBDIR%/}"

if [[ -n "$SUBDIR" ]]; then
  SCOPE_DIR="$TARGET_DIR/$SUBDIR"
  if [[ ! -d "$SCOPE_DIR" ]]; then
    echo "Error: subdir '$SCOPE_DIR' does not exist" >&2
    exit 1
  fi
  SCOPE_PREFIX="$SUBDIR/"
  SLUG="$(basename "$SUBDIR" | tr -cs 'A-Za-z0-9._-' '-' | sed 's/^-//;s/-$//')"
else
  SCOPE_DIR="$TARGET_DIR"
  SCOPE_PREFIX=""
  SLUG=""
fi

MANIFEST_FILE="$SCOPE_DIR/.eng-playbook-manifest"
SECTIONS_FILE="$SCOPE_DIR/.eng-playbook-pr-sections"
PR_WF_REL=".github/workflows/pr-lint${SLUG:+-$SLUG}.yml"
if [[ -f "$MANIFEST_FILE" ]]; then
  if [[ ! -e "$TARGET_DIR/.github/CODEOWNERS" ]]; then
    SKIP_CODEOWNERS=1
  fi
  if [[ -z "$SKILLS_DIR_OPT" ]]; then
    SKILLS_DIR_OPT="$(sed -n 's@/work/SKILL\.md$@@p' "$MANIFEST_FILE")"
  fi
  if grep -Fxq "$PR_WF_REL" "$MANIFEST_FILE"; then
    WITH_PR_LINT=1
    if [[ -z "$PR_SECTIONS" && ! -f "$SECTIONS_FILE" && -f "$TARGET_DIR/$PR_WF_REL" ]]; then
      PR_SECTIONS="$(sed -n 's/^ *PR_LINT_SECTIONS: "\(.*\)"$/\1/p' "$TARGET_DIR/$PR_WF_REL")"
    fi
  fi
fi
if [[ -z "$PR_SECTIONS" && -f "$SECTIONS_FILE" ]]; then
  PR_SECTIONS="$(cat "$SECTIONS_FILE")"
fi
PR_SECTIONS="${PR_SECTIONS:-Why,Verification}"
if [[ "$PR_SECTIONS" == *$'\n'* || "$PR_SECTIONS" == *$'\r'* || "$PR_SECTIONS" == *'"'* || "$PR_SECTIONS" == *'\'* || "$PR_SECTIONS" == *'${{'* || -z "${PR_SECTIONS//[[:space:],]/}" ]]; then
  echo "Invalid PR section list." >&2
  exit 1
fi

# Determine skills directory relative to repo root
if [[ -n "$SKILLS_DIR_OPT" ]]; then
  SKILLS_REL="${SKILLS_DIR_OPT#./}"
  SKILLS_REL="${SKILLS_REL%/}"
else
  SKILLS_REL="${SCOPE_PREFIX}.agents/skills"
fi

for rel in "$SUBDIR" "$SKILLS_REL"; do
  if [[ "$rel" == /* || "/$rel/" == */../* || "$rel" == *$'\n'* ]]; then
    echo "Expected a relative path inside the target repository." >&2
    exit 1
  fi
done

REVISION="$(python3 "$SCRIPT_DIR/revision.py")"

# Compute how AGENTS.md inside SCOPE_DIR references the skills directory
if [[ -n "$SUBDIR" && "$SKILLS_REL" == "${SCOPE_PREFIX}"* ]]; then
  AGENTS_SKILLS_REF="${SKILLS_REL#"$SCOPE_PREFIX"}"
else
  AGENTS_SKILLS_REF="$SKILLS_REL"
fi

CREATED=()
UPDATED=()
REMOVED=()
SKIPPED=()
WARNINGS=()
NEW_MANIFEST=()

verify_file() {
  local file="$1"
  if [[ ! -f "$TARGET_DIR/$file" ]] || ! cmp -s "$2" "$TARGET_DIR/$file"; then
    echo "Missing or changed: $file" >&2
    exit 1
  fi
}

install_kit_file() {
  local src="$1"
  local rel_from_repo="$2"
  local dest="$TARGET_DIR/$rel_from_repo"
  NEW_MANIFEST+=("$rel_from_repo")
  if [[ "$MODE" == verify ]]; then
    verify_file "$rel_from_repo" "$src"
    return
  fi
  mkdir -p "$(dirname "$dest")"
  if [[ -f "$dest" ]]; then
    if ! cmp -s "$src" "$dest"; then
      cp -p "$src" "$dest"
      UPDATED+=("$rel_from_repo")
    else
      SKIPPED+=("$rel_from_repo (unchanged)")
    fi
  else
    cp -p "$src" "$dest"
    CREATED+=("$rel_from_repo")
  fi
}

write_generated_kit_file() {
  local rel_from_repo="$1"
  local content="$2"
  local dest="$TARGET_DIR/$rel_from_repo"
  NEW_MANIFEST+=("$rel_from_repo")
  if [[ "$MODE" == verify ]]; then
    verify_file "$rel_from_repo" <(printf '%s' "$content")
    return
  fi
  mkdir -p "$(dirname "$dest")"
  local tmp
  tmp="$(mktemp)"
  printf '%s' "$content" > "$tmp"
  if [[ -f "$dest" ]]; then
    if ! cmp -s "$tmp" "$dest"; then
      mv "$tmp" "$dest"
      UPDATED+=("$rel_from_repo")
    else
      rm -f "$tmp"
      SKIPPED+=("$rel_from_repo (unchanged)")
    fi
  else
    mv "$tmp" "$dest"
    CREATED+=("$rel_from_repo")
  fi
}

write_generated_repo_file() {
  local rel_from_repo="$1"
  local content="$2"
  local dest="$TARGET_DIR/$rel_from_repo"
  if [[ "$MODE" == verify ]]; then
    [[ -f "$dest" ]] || { echo "Missing: $rel_from_repo" >&2; exit 1; }
    return
  fi
  mkdir -p "$(dirname "$dest")"
  if [[ -e "$dest" ]]; then
    SKIPPED+=("$rel_from_repo (repo-owned, kept)")
  else
    printf '%s' "$content" > "$dest"
    CREATED+=("$rel_from_repo")
  fi
}

install_repo_file() {
  local src="$1"
  local rel_from_repo="$2"
  local dest="$TARGET_DIR/$rel_from_repo"
  if [[ "$MODE" == verify ]]; then
    [[ -f "$dest" ]] || { echo "Missing: $rel_from_repo" >&2; exit 1; }
    return
  fi
  mkdir -p "$(dirname "$dest")"
  if [[ -e "$dest" ]]; then
    SKIPPED+=("$rel_from_repo (repo-owned, kept)")
    if [[ "$(basename "$rel_from_repo")" == "CLAUDE.md" ]] && ! grep -q "@AGENTS.md" "$dest" 2>/dev/null; then
      WARNINGS+=("Existing $rel_from_repo does not import @AGENTS.md. Consider adding '@AGENTS.md' at the top.")
    fi
  else
    cp -p "$src" "$dest"
    CREATED+=("$rel_from_repo")
  fi
}

JS_CONFIG="$SCOPE_DIR/.eng-playbook-js-checks.json"
JS_RUNNER="$KIT_OWNED/scripts/js-checks/run.cjs"
JS_ENABLED=0
JS_CI=""
JS_MANAGED=0
if [[ -f "$MANIFEST_FILE" ]] && grep -Fxq "${SCOPE_PREFIX}scripts/js-checks/run.cjs" "$MANIFEST_FILE"; then
  JS_MANAGED=1
fi
if [[ "$JS_MANAGED" == 0 && ( -f "$JS_CONFIG" || ( -n "$JS_CHECKS" && "$JS_CHECKS" != none ) ) ]]; then
  if [[ -e "$SCOPE_DIR/scripts/js-checks" || -L "$SCOPE_DIR/scripts/js-checks" ]]; then
    echo "Cannot install JS checks: unmanaged ${SCOPE_PREFIX}scripts/js-checks already exists. Resolve the conflict first." >&2
    exit 1
  fi
fi
if [[ -f "$JS_CONFIG" ]]; then
  node "$JS_RUNNER" --validate "$JS_CONFIG" "$JS_CHECKS"
  JS_ENABLED=1
elif [[ -n "$JS_CHECKS" && "$JS_CHECKS" != none ]]; then
  JS_CONTENT="$(node "$JS_RUNNER" --config "$JS_CHECKS")"
  write_generated_repo_file "${SCOPE_PREFIX}.eng-playbook-js-checks.json" "$JS_CONTENT"$'\n'
  JS_ENABLED=1
elif [[ "$JS_MANAGED" == 1 ]]; then
  echo "Missing $JS_CONFIG. Restore it with the selected rules or set its rules array to [] to disable checks." >&2
  exit 1
fi

if [[ "$JS_ENABLED" == 1 ]]; then
  JS_CI='
        with:
          fetch-depth: 0
      - name: Select comparison base
        env:
          BASE_SHA: ${{ github.event.pull_request.base.sha || github.event.before }}
        run: echo "JS_CHECKS_BASE=$BASE_SHA" >> "$GITHUB_ENV"'
fi

# 1. Install kit-owned skills
while IFS= read -r -d '' src; do
  rel_in_skills="${src#"$KIT_OWNED/.agents/skills"/}"
  install_kit_file "$src" "$SKILLS_REL/$rel_in_skills"
done < <(find "$KIT_OWNED/.agents/skills" -type f -print0 | sort -z)

# 2. Install kit-owned scripts (ratchet.sh, pr-lint.py) into scope dir
while IFS= read -r -d '' src; do
  rel_in_scripts="${src#"$KIT_OWNED/scripts"/}"
  if [[ "$rel_in_scripts" == js-checks/* && "$JS_ENABLED" == 0 ]]; then continue; fi
  install_kit_file "$src" "${SCOPE_PREFIX}scripts/$rel_in_scripts"
done < <(find "$KIT_OWNED/scripts" -type f -print0 | sort -z)

# 3. Opt-in GitHub Actions workflows (never installed by default)
if [[ "$WITH_CI" -eq 1 ]]; then
  if [[ -n "$SUBDIR" ]]; then
    CHECK_WF_REL=".github/workflows/check-${SLUG}.yml"
    CHECK_WF_CONTENT="$(cat <<EOF
name: Check (${SLUG})

on:
  pull_request:
    paths:
      - '${SUBDIR}/**'
      - '.github/workflows/check-${SLUG}.yml'
  push:
    branches: [main, master]
    paths:
      - '${SUBDIR}/**'
      - '.github/workflows/check-${SLUG}.yml'

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4$JS_CI
      # Add your stack toolchain setup here (e.g. setup-node / npm ci, setup-python).
      - name: Run ${SLUG} check (local/CI parity)
        run: ./${SUBDIR}/scripts/check
EOF
)"
    write_generated_repo_file "$CHECK_WF_REL" "$CHECK_WF_CONTENT"$'\n'
  else
    CHECK_WF_CONTENT="$(cat <<EOF
name: Check

on:
  pull_request:
  push:
    branches: [main, master]

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4$JS_CI
      # Add your stack toolchain setup here (e.g. setup-node / npm ci, setup-python).
      - name: Run repo check (local/CI parity)
        run: ./scripts/check
EOF
)"
    write_generated_repo_file ".github/workflows/check.yml" "$CHECK_WF_CONTENT"$'\n'
  fi
fi

if [[ "$WITH_PR_LINT" -eq 1 ]]; then
  if [[ -n "$SUBDIR" ]]; then
    PR_WF_CONTENT="$(cat <<EOF
# managed by eng-playbook, edit upstream
name: PR Briefing Lint (${SLUG})

on:
  pull_request:
    types: [opened, edited, synchronize, reopened]
    paths:
      - '${SUBDIR}/**'

jobs:
  pr-lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Validate required PR briefing sections
        env:
          PR_BODY: \${{ github.event.pull_request.body }}
          PR_LINT_SECTIONS: "${PR_SECTIONS}"
        run: python3 ./${SUBDIR}/scripts/pr-lint.py
EOF
)"
    write_generated_kit_file "$PR_WF_REL" "$PR_WF_CONTENT"$'\n'
  else
    PR_WF_CONTENT="$(cat <<EOF
# managed by eng-playbook, edit upstream
name: PR Briefing Lint

on:
  pull_request:
    types: [opened, edited, synchronize, reopened]

jobs:
  pr-lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Validate required PR briefing sections
        env:
          PR_BODY: \${{ github.event.pull_request.body }}
          PR_LINT_SECTIONS: "${PR_SECTIONS}"
        run: python3 ./scripts/pr-lint.py
EOF
)"
    write_generated_kit_file "$PR_WF_REL" "$PR_WF_CONTENT"$'\n'
  fi
fi

# 4. Prune stale kit-owned files from previous manifest (never touches repo-owned files)
if [[ "$MODE" != verify && -f "$MANIFEST_FILE" ]]; then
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

# 5. Install repo-owned files (only if missing; never overwrite)
install_repo_file "$REPO_OWNED/CLAUDE.md" "${SCOPE_PREFIX}CLAUDE.md"
install_repo_file "$REPO_OWNED/scripts/check" "${SCOPE_PREFIX}scripts/check"
install_repo_file "$REPO_OWNED/ratchet.baseline" "${SCOPE_PREFIX}ratchet.baseline"

if [[ -z "$SUBDIR" ]]; then
  install_repo_file "$REPO_OWNED/.github/pull_request_template.md" ".github/pull_request_template.md"
  if [[ "$SKIP_CODEOWNERS" == 0 ]]; then
    install_repo_file "$REPO_OWNED/.github/CODEOWNERS" ".github/CODEOWNERS"
  fi
fi

# 6. Merge or create scoped AGENTS.md using marker block
AGENTS_DEST="$SCOPE_DIR/AGENTS.md"
AGENTS_TEMPLATE="$REPO_OWNED/AGENTS.md"

python3 - "$AGENTS_TEMPLATE" "$AGENTS_DEST" "$VERSION" "$AGENTS_SKILLS_REF" "$SUBDIR" "$MODE" <<'PY'
import pathlib, re, sys

tpl_path = pathlib.Path(sys.argv[1])
dest_path = pathlib.Path(sys.argv[2])
version = sys.argv[3]
skills_ref = sys.argv[4]
subdir = sys.argv[5]

tpl = tpl_path.read_text()
block_re = re.compile(r"<!-- eng-playbook:start[^>]*-->.*?<!-- eng-playbook:end -->", re.S)
m = block_re.search(tpl)
if not m:
    raise SystemExit("Template AGENTS.md missing eng-playbook marker block")

managed_block = m.group(0)
managed_block = re.sub(
    r"<!-- eng-playbook:start[^>]*-->",
    f"<!-- eng-playbook:start v{version} -->",
    managed_block,
    count=1,
)
if skills_ref != ".agents/skills":
    managed_block = managed_block.replace(".agents/skills/", f"{skills_ref}/")
if subdir:
    managed_block = managed_block.replace(
        "eng-playbook/scripts/init-repo.sh --update",
        f"eng-playbook/scripts/init-repo.sh --update --subdir {subdir}",
    )

if sys.argv[6] == "verify":
    if not dest_path.is_file() or block_re.findall(dest_path.read_text()) != [managed_block]:
        raise SystemExit(f"Missing or changed managed block in {dest_path}")
elif not dest_path.exists():
    out = block_re.sub(lambda _: managed_block, tpl, count=1)
    dest_path.write_text(out)
else:
    existing = dest_path.read_text()
    if block_re.search(existing):
        updated = block_re.sub(lambda _: managed_block, existing, count=1)
        if updated != existing:
            dest_path.write_text(updated)
    else:
        dest_path.write_text(existing.rstrip("\n") + "\n\n" + managed_block + "\n")
PY

if ! grep -q "<!-- eng-playbook:start" "$AGENTS_DEST"; then
  echo "Error: failed to write managed block in $AGENTS_DEST" >&2
  exit 1
fi

if [[ "$MODE" == verify ]]; then
  verify_file "${SCOPE_PREFIX}.eng-playbook-version" <(printf '%s\n' "$VERSION")
  verify_file "${SCOPE_PREFIX}.eng-playbook-revision" <(printf '%s\n' "$REVISION")
  verify_file "${SCOPE_PREFIX}.eng-playbook-pr-sections" <(printf '%s\n' "$PR_SECTIONS")
  verify_file "${SCOPE_PREFIX}.eng-playbook-manifest" <(printf '%s\n' "${NEW_MANIFEST[@]}")
  for entry in scripts/check scripts/ratchet.sh; do
    [[ -x "$SCOPE_DIR/$entry" ]] || { echo "Not executable: $entry" >&2; exit 1; }
  done
  echo "Verified eng-playbook v$VERSION ($REVISION) in $SCOPE_DIR"
  exit 0
fi

printf '%s\n' "$REVISION" > "$SCOPE_DIR/.eng-playbook-revision"
printf '%s\n' "$PR_SECTIONS" > "$SECTIONS_FILE"

# 7. Record installed version and kit-owned manifest
printf '%s\n' "$VERSION" > "$SCOPE_DIR/.eng-playbook-version"
printf '%s\n' "${NEW_MANIFEST[@]}" > "$MANIFEST_FILE"

echo ""
if [[ -n "$SUBDIR" ]]; then
  echo "eng-playbook $MODE complete (v$VERSION) -> $TARGET_DIR (scoped to $SUBDIR)"
else
  echo "eng-playbook $MODE complete (v$VERSION) -> $TARGET_DIR"
fi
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
if [[ "$JS_ENABLED" == 1 ]]; then
  echo "JS/TS rules: $JS_CONFIG"
  echo "Ensure ${SCOPE_PREFIX}scripts/check calls scripts/ratchet.sh. Existing CI needs full Git history and JS_CHECKS_BASE."
fi
echo "Next steps:"
echo "  1. Fill in ${SCOPE_PREFIX}scripts/check with your lint, typecheck, test, and build commands."
echo "  2. Fill in the 1-line summary and Commands in ${SCOPE_PREFIX}AGENTS.md, then run ./${SCOPE_PREFIX}scripts/check."
echo "  3. CI (opt-in): keep local-only for now, call ./${SCOPE_PREFIX}scripts/check from your existing CI,"
echo "     or rerun with --with-ci / --with-pr-lint if you want dedicated GitHub Actions workflows."
if [[ -n "$SUBDIR" ]]; then
  echo "  4. Add these app-scoped lines to your repo's .github/CODEOWNERS (root files were left untouched):"
  echo "       /${SUBDIR}/ratchet.baseline          @org/team"
  echo "       /${SUBDIR}/scripts/check             @org/team"
  echo "       /${SUBDIR}/AGENTS.md                 @org/team"
elif [[ "$SKIP_CODEOWNERS" == 0 ]]; then
  echo "  4. Replace @org/eng-leads in .github/CODEOWNERS with your team handles."
fi
