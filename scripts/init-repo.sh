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
  --update             Update kit-owned files, refresh the managed AGENTS.md block, and remove kit
                       files that no longer ship. Without it, an install that would remove files stops.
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

is_skill_link_entry() {
  [[ "$1" == "$CLAUDE_REL"/* && "${1#"$CLAUDE_REL"/}" != */* ]]
}

is_v02_skill_copy() {
  case "$1" in
    .claude/skills/work/* | .claude/skills/correct/*) ;;
    .claude/skills/create-verification-skill/* | .claude/skills/maintain-verification-skill/*) ;;
    .claude/skills/create-formal-verification-skill/* | .claude/skills/maintain-formal-verification-skill/*) ;;
    *) return 1 ;;
  esac
}

is_v02_helper() {
  case "$1" in
    scripts/ratchet.sh | scripts/pr-lint.py | scripts/js-checks/*) ;;
    .github/workflows/pr-lint.yml) [[ -z "$SUBDIR" ]] ;;
    *) return 1 ;;
  esac
}

is_prunable_kit_path() {
  [[ "$1" == "$SCOPE_PREFIX"* && "/$1/" != */../* && "/$1/" != */./* && "/$1/" != *//* ]] || return 1
  local scoped="${1#"$SCOPE_PREFIX"}"
  case "$scoped" in
    .agents/skills/verify-* | .claude/skills/verify-*) return 1 ;;
    .agents/skills/*) ;;
    .claude/skills/*/*) is_v02_skill_copy "$scoped" ;;
    .claude/skills/*) ;;
    *) is_v02_helper "$scoped" ;;
  esac
}

OLD_MANIFEST=()
UNRECOGNIZED=()
KIT_FILES=()
LINKS=()
STALE=()

read_previous_manifest() {
  local rel
  if [[ -f "$MANIFEST_FILE" ]]; then
    while IFS= read -r rel || [[ -n "$rel" ]]; do
      [[ -n "$rel" ]] || continue
      OLD_MANIFEST+=("$rel")
      if ! is_prunable_kit_path "$rel"; then
        UNRECOGNIZED+=("$rel")
      elif is_skill_link_entry "$rel"; then
        LINK_CLAUDE=1
      fi
    done < "$MANIFEST_FILE"
  fi
}

refuse_unrecognized_manifest_paths() {
  if [[ ${#UNRECOGNIZED[@]} -gt 0 ]]; then
    {
      echo "Error: $MANIFEST_FILE lists paths that are not kit-owned files in ${SUBDIR:-this repository}:"
      printf '  %s\n' "${UNRECOGNIZED[@]}"
      echo "Nothing was changed. If the app moved, correct the path prefix on these lines. Otherwise remove the"
      echo "lines, and delete the files yourself if they are no longer needed. Then rerun."
    } >&2
    exit 1
  fi
}

refuse_check_that_calls_removed_ratchet() {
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
}

refuse_incomplete_kit() {
  {
    echo "Error: $1 in $KIT_SKILLS."
    echo "Nothing was changed. Restore your eng-playbook checkout, then rerun."
  } >&2
  exit 1
}

collect_kit_files() {
  local listing src
  if ! listing="$(find "$KIT_SKILLS" -type f | sort)"; then
    refuse_incomplete_kit "could not list every kit skill"
  fi
  while IFS= read -r src; do
    KIT_FILES+=("${src#"$KIT_SKILLS"/}")
  done <<< "$listing"
  if ! contains work/SKILL.md "${KIT_FILES[@]}"; then
    refuse_incomplete_kit "work/SKILL.md is missing"
  fi
}

refuse_missing_templates_and_referenced_skills() {
  python3 - "$KIT_ROOT" "$REPO_OWNED" "$KIT_SKILLS" "${KIT_FILES[@]}" <<'PY'
import pathlib, re, sys

kit, templates, skills = map(pathlib.Path, sys.argv[1:4])
kit_files = sys.argv[4:]
problems = [
    f"missing {(templates / name).relative_to(kit)}"
    for name in ("AGENTS.md", "CLAUDE.md", "scripts/check", ".github/pull_request_template.md")
    if not (templates / name).is_file()
]
guide = templates / "AGENTS.md"
references = re.findall(r"`(playbooks/[^`]+)`", (skills / "work/SKILL.md").read_text())
referenced = {f"work/{path}" for path in references}
if guide.is_file():
    text = guide.read_text()
    if not re.search(r"<!-- eng-playbook:start[^>]*-->.*?<!-- eng-playbook:end -->", text, re.S):
        problems.append(f"no eng-playbook marker block in {guide.relative_to(kit)}")
    referenced.update(re.findall(r"`\.agents/skills/([^`]+)`", text))
for path in sorted(referenced):
    if path not in kit_files and not (path.endswith("/") and any(f.startswith(path) for f in kit_files)):
        problems.append(f"missing {(skills / path).relative_to(kit)}")
if problems:
    listing = "".join(f"  {problem}\n" for problem in problems)
    sys.exit(
        f"Error: the eng-playbook checkout at {kit} is incomplete:\n{listing}"
        "Nothing was changed. Restore your eng-playbook checkout, then rerun."
    )
PY
}

collect_requested_links() {
  local dir
  if [[ "$LINK_CLAUDE" -eq 1 ]]; then
    for dir in "$KIT_SKILLS"/*/; do
      LINKS+=("$CLAUDE_REL/$(basename "$dir")")
    done
  fi
}

collect_stale_kit_paths() {
  local rel
  for rel in ${OLD_MANIFEST[@]+"${OLD_MANIFEST[@]}"}; do
    if contains "$rel" "${KIT_FILES[@]/#/$SKILLS_REL/}" ${LINKS[@]+"${LINKS[@]}"}; then
      continue
    fi
    if is_skill_link_entry "$rel" && ! is_kit_link "$rel"; then
      continue
    fi
    if [[ -L "$TARGET_DIR/$rel" || -f "$TARGET_DIR/$rel" ]]; then
      STALE+=("$rel")
    fi
  done
}

refuse_removals_without_update() {
  if [[ "$MODE" == "init" && ${#STALE[@]} -gt 0 ]]; then
    {
      echo "Error: an earlier kit version installed files that no longer ship in ${SUBDIR:-this repository}:"
      printf '  %s\n' "${STALE[@]}"
      echo "Nothing was changed. Rerun with --update to remove them and update the kit."
    } >&2
    exit 1
  fi
}

refuse_symlinked_install_paths() {
  local rel
  local written=("${SCOPE_PREFIX}AGENTS.md" "${SCOPE_PREFIX}.eng-playbook-manifest" "${KIT_FILES[@]/#/$SKILLS_REL/}")
  for rel in "${REPO_FILES[@]}"; do
    [[ -e "$SCOPE_DIR/$rel" ]] || written+=("$SCOPE_PREFIX$rel")
  done
  python3 - "$SCOPE_DIR" "$SCOPE_PREFIX" "${#written[@]}" "${written[@]}" "${REPO_FILES[@]/#/$SCOPE_PREFIX}" \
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
}

preflight_without_changes() {
  read_previous_manifest
  refuse_unrecognized_manifest_paths
  collect_kit_files
  refuse_missing_templates_and_referenced_skills
  collect_requested_links
  collect_stale_kit_paths
  refuse_removals_without_update
  refuse_check_that_calls_removed_ratchet
  refuse_symlinked_install_paths
}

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

prune_stale_kit_files() {
  local rel
  for rel in ${STALE[@]+"${STALE[@]}"}; do
    rm -f "$TARGET_DIR/$rel"
    (cd "$TARGET_DIR" && rmdir -p "$(dirname "$rel")" 2>/dev/null) || true
    REMOVED+=("$rel")
  done
}

install_kit_skills() {
  local file
  for file in "${KIT_FILES[@]}"; do
    install_kit_file "$KIT_SKILLS/$file" "$SKILLS_REL/$file"
  done
}

link_requested_skills() {
  local rel
  for rel in ${LINKS[@]+"${LINKS[@]}"}; do
    link_skill "$rel"
  done
}

install_missing_repo_files() {
  local rel
  for rel in "${REPO_FILES[@]}"; do
    install_repo_file "$rel"
  done
  if ! grep -q "@AGENTS.md" "$SCOPE_DIR/CLAUDE.md"; then
    WARNINGS+=("Existing ${SCOPE_PREFIX}CLAUDE.md does not import @AGENTS.md. Consider adding '@AGENTS.md' at the top.")
  fi
}

merge_managed_agents_block() {
  python3 - "$REPO_OWNED/AGENTS.md" "$SCOPE_DIR/AGENTS.md" "$VERSION" "$SUBDIR" <<'PY'
import pathlib, re, sys

tpl_path, dest_path = map(pathlib.Path, sys.argv[1:3])
version, subdir = sys.argv[3:]

tpl = tpl_path.read_text()
block_re = re.compile(r"<!-- eng-playbook:start[^>]*-->.*?<!-- eng-playbook:end -->", re.S)
managed_block = re.sub(
    r"<!-- eng-playbook:start[^>]*-->",
    f"<!-- eng-playbook:start v{version} -->",
    block_re.search(tpl).group(0),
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
}

write_manifest() {
  printf '%s\n' "${NEW_MANIFEST[@]}" > "$MANIFEST_FILE"
}

report() {
  local label="$1" mark="$2" item
  shift 2
  echo "  $label: $#"
  for item in "$@"; do echo "    $mark $item"; done
}

print_summary() {
  echo ""
  echo "eng-playbook $MODE complete (v$VERSION) -> $TARGET_DIR${SUBDIR:+ (scoped to $SUBDIR)}"
  report Created + ${CREATED[@]+"${CREATED[@]}"}
  report Updated '~' ${UPDATED[@]+"${UPDATED[@]}"}
  report Removed - ${REMOVED[@]+"${REMOVED[@]}"}
  report Skipped = ${SKIPPED[@]+"${SKIPPED[@]}"}
  report Warnings ! ${WARNINGS[@]+"${WARNINGS[@]}"}
  echo ""
  echo "Next steps:"
  echo "  1. Wire your lint, typecheck, test, and build commands in ${SCOPE_PREFIX}scripts/check. It fails until you do."
  echo "  2. Fill in the 1-line summary and Commands in ${SCOPE_PREFIX}AGENTS.md, then run ./${SCOPE_PREFIX}scripts/check."
  echo "  3. Optional: call ./${SCOPE_PREFIX}scripts/check from your CI."
}

preflight_without_changes
prune_stale_kit_files
install_kit_skills
link_requested_skills
install_missing_repo_files
merge_managed_agents_block
write_manifest
print_summary
