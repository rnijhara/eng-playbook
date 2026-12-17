#!/usr/bin/env bash
set -euo pipefail

KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(tr -d '[:space:]' < "$KIT_ROOT/VERSION")"
KIT_SKILLS="$KIT_ROOT/template/kit-owned/.agents/skills"
REPO_OWNED="$KIT_ROOT/template/repo-owned"

MODE="init"
SUBDIR=""
LINK_CLAUDE=0
TARGET_DIR=""

usage() {
  cat <<'EOF'
Usage:
  init-repo.sh [options] <target-repo-dir>

Installs kit skills into .agents/skills, merges the managed AGENTS.md block, and creates
CLAUDE.md, scripts/check, and the PR template only when they are missing.
CI workflows are never created or changed, except that updating a v0.2.x root install removes
the pr-lint.yml workflow the kit installed.

Options:
  --update             Update kit-owned files and refresh the managed AGENTS.md block.
                       Never overwrites repo-owned files or generated verify-* skills.
  --subdir <relpath>   Monorepo app-scoped install (e.g., --subdir apps/web-app).
                       Installs everything inside <relpath> and leaves root repo files untouched.
  --link-claude        Also symlink each kit skill into .claude/skills for Claude Code's native
                       /skill discovery. Existing custom skills are kept, and later updates
                       preserve the links. For macOS and Linux (Windows needs git symlink support).
  -h, --help           Show this help.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --update)
      MODE="update"
      shift
      ;;
    --subdir)
      SUBDIR="${2:?--subdir needs a relative path}"
      shift 2
      ;;
    --link-claude)
      LINK_CLAUDE=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "Error: unknown option '$1'" >&2
      usage >&2
      exit 1
      ;;
    *)
      if [[ -n "$TARGET_DIR" ]]; then
        echo "Error: unexpected argument '$1'" >&2
        usage >&2
        exit 1
      fi
      TARGET_DIR="$1"
      shift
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

TARGET_DIR="$(cd "$TARGET_DIR" && pwd -P)"

if [[ -n "$SUBDIR" ]]; then
  raw_subdir="$SUBDIR"
  SUBDIR="${SUBDIR#./}"
  SUBDIR="${SUBDIR%/}"
  if [[ "$raw_subdir" == /* || "$raw_subdir" == *$'\n'* || "/$SUBDIR/" == *//* || "/$SUBDIR/" == */./* || "/$SUBDIR/" == */../* ]]; then
    echo "Error: --subdir must be a relative path to a directory below the target repository, got '$raw_subdir'" >&2
    exit 1
  fi
fi

SCOPE_PREFIX="${SUBDIR:+$SUBDIR/}"
SCOPE_DIR="$TARGET_DIR${SUBDIR:+/$SUBDIR}"
if [[ ! -d "$SCOPE_DIR" ]]; then
  echo "Error: subdir '$SCOPE_DIR' does not exist" >&2
  exit 1
fi
SCOPE_DIR="$(cd "$SCOPE_DIR" && pwd -P)"
if [[ -n "$SUBDIR" && "$SCOPE_DIR" != "${TARGET_DIR%/}"/* ]]; then
  echo "Error: --subdir '$SUBDIR' resolves to '$SCOPE_DIR', which is not below the target repository" >&2
  exit 1
fi

SKILLS_REL="${SCOPE_PREFIX}.agents/skills"
CLAUDE_REL="${SCOPE_PREFIX}.claude/skills"
MANIFEST_FILE="$SCOPE_DIR/.eng-playbook-manifest"
REPO_FILES=(CLAUDE.md scripts/check)
if [[ -z "$SUBDIR" ]]; then
  REPO_FILES+=(.github/pull_request_template.md)
fi

contains() {
  local needle="$1" item
  shift
  for item in "$@"; do
    [[ "$item" == "$needle" ]] && return 0
  done
  return 1
}

# Managed skill links are the only manifest entries directly under .claude/skills.
is_link_entry() {
  [[ "$1" == "$CLAUDE_REL"/* && "${1#"$CLAUDE_REL"/}" != */* ]]
}

# Paths a manifest may hand to pruning: kit skills and links, plus the kit files that v0.2.x installed.
is_kit_entry() {
  [[ "$1" == "$SCOPE_PREFIX"* && "/$1/" != */../* && "/$1/" != */./* && "/$1/" != *//* ]] || return 1
  case "${1#"$SCOPE_PREFIX"}" in
    .agents/skills/verify-* | .claude/skills/verify-*) return 1 ;;
    .agents/skills/*) ;;
    # v0.2.x could copy its skills here. Any other nested file belongs to a custom skill.
    .claude/skills/work/* | .claude/skills/correct/*) ;;
    .claude/skills/create-verification-skill/* | .claude/skills/maintain-verification-skill/*) ;;
    .claude/skills/create-formal-verification-skill/* | .claude/skills/maintain-formal-verification-skill/*) ;;
    .claude/skills/*/*) return 1 ;;
    .claude/skills/*) ;;
    scripts/ratchet.sh | scripts/pr-lint.py | scripts/js-checks/*) ;;
    .github/workflows/pr-lint.yml) [[ -z "$SUBDIR" ]] ;;
    *) return 1 ;;
  esac
}

# Preflight: everything that can refuse the install runs before the first change.
OLD_MANIFEST=()
UNRECOGNIZED=()
if [[ -f "$MANIFEST_FILE" ]]; then
  while IFS= read -r rel || [[ -n "$rel" ]]; do
    [[ -n "$rel" ]] || continue
    OLD_MANIFEST+=("$rel")
    if ! is_kit_entry "$rel"; then
      UNRECOGNIZED+=("$rel")
    elif is_link_entry "$rel"; then
      LINK_CLAUDE=1
    fi
  done < "$MANIFEST_FILE"
fi

if [[ ${#UNRECOGNIZED[@]} -gt 0 ]]; then
  {
    echo "Error: $MANIFEST_FILE lists paths that are not kit-owned files in ${SUBDIR:-this repository}:"
    printf '  %s\n' "${UNRECOGNIZED[@]}"
    echo "Nothing was changed. If the app moved, correct the path prefix on these lines. Otherwise remove the"
    echo "lines, and delete the files yourself if they are no longer needed. Then rerun."
  } >&2
  exit 1
fi

if contains "${SCOPE_PREFIX}scripts/ratchet.sh" ${OLD_MANIFEST[@]+"${OLD_MANIFEST[@]}"} &&
  [[ -f "$SCOPE_DIR/scripts/check" ]] &&
  [[ "$(sed -E 's/(^|[[:space:]])#.*//' "$SCOPE_DIR/scripts/check")" == *ratchet.sh* ]]; then
  {
    echo "Error: ${SCOPE_PREFIX}scripts/check still calls ratchet.sh, which this version removes."
    echo "Nothing was changed. Remove that call, keep your other commands, and rerun."
    echo "After updating, you can also delete these v0.2.x leftovers from ${SUBDIR:-the repo root}:"
    echo "  ratchet.baseline, .eng-playbook-version, .eng-playbook-revision, .eng-playbook-pr-sections"
  } >&2
  exit 1
fi

KIT_FILES=()
while IFS= read -r -d '' src; do
  KIT_FILES+=("${src#"$KIT_SKILLS"/}")
done < <(find "$KIT_SKILLS" -type f -print0 | sort -z)

LINKS=()
if [[ "$LINK_CLAUDE" -eq 1 ]]; then
  for dir in "$KIT_SKILLS"/*/; do
    LINKS+=("$CLAUDE_REL/$(basename "$dir")")
  done
fi

# Files the installer writes must not be symlinks, and neither may any directory on the way to a touched path.
WRITTEN=("${SCOPE_PREFIX}AGENTS.md" "${SCOPE_PREFIX}.eng-playbook-manifest" "${KIT_FILES[@]/#/$SKILLS_REL/}")
for rel in "${REPO_FILES[@]}"; do
  [[ -e "$SCOPE_DIR/$rel" ]] || WRITTEN+=("$SCOPE_PREFIX$rel")
done
python3 - "$SCOPE_DIR" "$SCOPE_PREFIX" "${#WRITTEN[@]}" "${WRITTEN[@]}" "${REPO_FILES[@]/#/$SCOPE_PREFIX}" \
  ${OLD_MANIFEST[@]+"${OLD_MANIFEST[@]}"} ${LINKS[@]+"${LINKS[@]}"} <<'PY'
import pathlib, sys

scope, prefix, written = pathlib.Path(sys.argv[1]), sys.argv[2], int(sys.argv[3])
unsafe = set()
for i, arg in enumerate(sys.argv[4:]):
    path = scope / arg.removeprefix(prefix)
    if i < written and path.is_symlink():
        unsafe.add(path)
    unsafe.update(p for p in path.parents if p.is_relative_to(scope) and p != scope and p.is_symlink())
if unsafe:
    listing = "".join(f"  {p.relative_to(scope)} -> {p.resolve()}\n" for p in sorted(unsafe))
    sys.exit(
        f"Error: these install paths in {scope} go through symlinks, so changes could land elsewhere:\n{listing}"
        "Nothing was changed. Replace them with real files or directories, then rerun."
    )
PY

CREATED=()
UPDATED=()
REMOVED=()
SKIPPED=()
WARNINGS=()
NEW_MANIFEST=()

install_kit_file() {
  local src="$1"
  local rel="$2"
  local dest="$TARGET_DIR/$rel"
  NEW_MANIFEST+=("$rel")
  mkdir -p "$(dirname "$dest")"
  if [[ ! -f "$dest" ]]; then
    cp -p "$src" "$dest"
    CREATED+=("$rel")
  elif cmp -s "$src" "$dest"; then
    SKIPPED+=("$rel (unchanged)")
  else
    cp -p "$src" "$dest"
    UPDATED+=("$rel")
  fi
}

install_repo_file() {
  local rel="$1"
  local dest="$TARGET_DIR/${SCOPE_PREFIX}$rel"
  if [[ -e "$dest" ]]; then
    SKIPPED+=("${SCOPE_PREFIX}$rel (repo-owned, kept)")
    return
  fi
  mkdir -p "$(dirname "$dest")"
  cp -p "$REPO_OWNED/$rel" "$dest"
  CREATED+=("${SCOPE_PREFIX}$rel")
}

link_source() {
  echo "../../.agents/skills/${1##*/}"
}

is_kit_link() {
  [[ -L "$TARGET_DIR/$1" && "$(readlink "$TARGET_DIR/$1")" == "$(link_source "$1")" ]]
}

link_skill() {
  local rel="$1"
  local dest="$TARGET_DIR/$rel"
  if [[ ! -e "$dest" && ! -L "$dest" ]]; then
    mkdir -p "$(dirname "$dest")"
    ln -s "$(link_source "$rel")" "$dest"
    CREATED+=("$rel")
  elif is_kit_link "$rel" && contains "$rel" ${OLD_MANIFEST[@]+"${OLD_MANIFEST[@]}"}; then
    SKIPPED+=("$rel (unchanged)")
  else
    WARNINGS+=("$rel already exists and is not managed by the kit. Kept it as is.")
    return
  fi
  NEW_MANIFEST+=("$rel")
}

# 1. Prune stale kit-owned files and links from the previous manifest (never touches repo-owned files)
for rel in ${OLD_MANIFEST[@]+"${OLD_MANIFEST[@]}"}; do
  target="$TARGET_DIR/$rel"
  if contains "$rel" "${KIT_FILES[@]/#/$SKILLS_REL/}" ${LINKS[@]+"${LINKS[@]}"}; then
    continue
  fi
  if is_link_entry "$rel" && ! is_kit_link "$rel"; then
    continue
  fi
  if [[ -L "$target" || -f "$target" ]]; then
    rm -f "$target"
    (cd "$TARGET_DIR" && rmdir -p "$(dirname "$rel")" 2>/dev/null) || true
    REMOVED+=("$rel")
  fi
done

# 2. Install kit-owned skills
for file in "${KIT_FILES[@]}"; do
  install_kit_file "$KIT_SKILLS/$file" "$SKILLS_REL/$file"
done

# 3. Link kit skills for Claude Code (opt-in)
for rel in ${LINKS[@]+"${LINKS[@]}"}; do
  link_skill "$rel"
done

# 4. Install repo-owned files (only if missing; never overwrite)
for rel in "${REPO_FILES[@]}"; do
  install_repo_file "$rel"
done
if ! grep -q "@AGENTS.md" "$SCOPE_DIR/CLAUDE.md"; then
  WARNINGS+=("Existing ${SCOPE_PREFIX}CLAUDE.md does not import @AGENTS.md. Consider adding '@AGENTS.md' at the top.")
fi

# 5. Merge or create scoped AGENTS.md using marker block
python3 - "$REPO_OWNED/AGENTS.md" "$SCOPE_DIR/AGENTS.md" "$VERSION" "$SUBDIR" <<'PY'
import pathlib, re, sys

tpl_path, dest_path = map(pathlib.Path, sys.argv[1:3])
version, subdir = sys.argv[3:]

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
if subdir:
    managed_block = managed_block.replace(
        "eng-playbook/scripts/init-repo.sh --update",
        f"eng-playbook/scripts/init-repo.sh --update --subdir {subdir}",
    )

existing = dest_path.read_text() if dest_path.exists() else tpl
if block_re.search(existing):
    merged = block_re.sub(lambda _: managed_block, existing, count=1)
else:
    merged = existing.rstrip("\n") + "\n\n" + managed_block + "\n"
if not dest_path.exists() or merged != existing:
    dest_path.write_text(merged)
PY

# 6. Record the kit-owned manifest
printf '%s\n' "${NEW_MANIFEST[@]}" > "$MANIFEST_FILE"

report() {
  local label="$1" mark="$2" item
  shift 2
  echo "  $label: $#"
  for item in "$@"; do echo "    $mark $item"; done
}

echo ""
echo "eng-playbook $MODE complete (v$VERSION) -> $TARGET_DIR${SUBDIR:+ (scoped to $SUBDIR)}"
report Created + ${CREATED[@]+"${CREATED[@]}"}
report Updated '~' ${UPDATED[@]+"${UPDATED[@]}"}
report Removed - ${REMOVED[@]+"${REMOVED[@]}"}
report Skipped = ${SKIPPED[@]+"${SKIPPED[@]}"}
report Warnings ! ${WARNINGS[@]+"${WARNINGS[@]}"}
echo ""
echo "Next steps:"
echo "  1. Fill in ${SCOPE_PREFIX}scripts/check with your lint, typecheck, test, and build commands."
echo "  2. Fill in the 1-line summary and Commands in ${SCOPE_PREFIX}AGENTS.md, then run ./${SCOPE_PREFIX}scripts/check."
echo "  3. Optional: call ./${SCOPE_PREFIX}scripts/check from your CI."
