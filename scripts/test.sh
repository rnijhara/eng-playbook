#!/usr/bin/env bash
set -euo pipefail

KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

bash -n "$KIT_ROOT/scripts/init-repo.sh"
bash -n "$KIT_ROOT/template/kit-owned/scripts/ratchet.sh"
bash -n "$KIT_ROOT/template/repo-owned/scripts/check"

python3 - "$KIT_ROOT" <<'PY'
import os, pathlib, subprocess, sys, tempfile

kit = pathlib.Path(sys.argv[1])

# 1. Static checks
cursor_refs = []
em_dashes = []
for directory, dirs, files in os.walk(kit):
    dirs[:] = [d for d in dirs if d not in {".git", "node_modules"}]
    for filename in files:
        p = pathlib.Path(directory) / filename
        if not p.is_file():
            continue
        txt = p.read_text(errors="ignore")
        if "\u2014" in txt:
            em_dashes.append(str(p.relative_to(kit)))
        if "template" in p.parts and ".cursor/" in txt:
            cursor_refs.append(str(p.relative_to(kit)))
assert not em_dashes, f"Found em dashes in: {em_dashes}"
assert not cursor_refs, f"Found .cursor/ refs in template: {cursor_refs}"

skills = sorted((kit / "template/kit-owned/.agents/skills").glob("*/SKILL.md"))
assert len(skills) == 6, f"Expected 6 skills, got {len(skills)}: {[s.parent.name for s in skills]}"
for s in skills:
    txt = s.read_text()
    assert txt.startswith("---\n") and "name:" in txt[:200] and "description:" in txt[:400], f"Bad frontmatter: {s}"

playbooks = sorted((kit / "template/kit-owned/.agents/skills/work/playbooks").glob("*.md"))
assert len(playbooks) == 5, f"Expected 5 work playbooks, got {len(playbooks)}"

def run(cmd, cwd, expect_ok=True, input_text=None):
    res = subprocess.run(cmd, cwd=cwd, text=True, capture_output=True, input=input_text)
    if expect_ok and res.returncode != 0:
        raise AssertionError(f"Expected success for {cmd}, got {res.returncode}\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}")
    if not expect_ok and res.returncode == 0:
        raise AssertionError(f"Expected failure for {cmd}, got 0\nSTDOUT:\n{res.stdout}")
    return res

with tempfile.TemporaryDirectory() as tmp:
    tmp_path = pathlib.Path(tmp)

    # 2. Greenfield init (zero GitHub Actions by default)
    green = tmp_path / "green"
    green.mkdir()
    run(["git", "init", "-q"], green)
    run([str(kit / "scripts/init-repo.sh"), str(green)], green)
    assert (green / ".eng-playbook-version").read_text().strip() == (kit / "VERSION").read_text().strip()
    assert (green / "CLAUDE.md").read_text().strip() == "@AGENTS.md"
    assert (green / ".agents/skills/work/SKILL.md").exists()
    assert (green / ".agents/skills/work/playbooks/bug-fix.md").exists()
    assert not (green / ".github/workflows").exists(), "Default init must not create GitHub Actions workflows"
    run(["./scripts/check"], green)

    # 2b. Opt-in --with-ci (repo-owned, never overwritten on --update) & --with-pr-lint
    run([str(kit / "scripts/init-repo.sh"), "--with-ci", "--with-pr-lint", str(green)], green)
    assert (green / ".github/workflows/check.yml").exists()
    assert (green / ".github/workflows/pr-lint.yml").exists()
    custom_check_yml = (green / ".github/workflows/check.yml").read_text() + "      # custom setup-node step\n"
    (green / ".github/workflows/check.yml").write_text(custom_check_yml)
    run([str(kit / "scripts/init-repo.sh"), "--update", str(green)], green)
    assert "# custom setup-node step" in (green / ".github/workflows/check.yml").read_text()
    assert (green / ".github/workflows/pr-lint.yml").exists()

    # 3. Brownfield merge + --update ownership isolation + stale kit file pruning
    brown = tmp_path / "brown"
    brown.mkdir()
    run(["git", "init", "-q"], brown)
    (brown / "AGENTS.md").write_text("# Legacy\n\nCustom repo notes.\n")
    (brown / "CLAUDE.md").write_text("# Existing custom CLAUDE\n")
    (brown / "scripts").mkdir()
    (brown / "scripts/check").write_text("#!/usr/bin/env bash\necho custom\n")
    os.chmod(brown / "scripts/check", 0o755)
    res = run([str(kit / "scripts/init-repo.sh"), str(brown)], brown)
    assert "Existing CLAUDE.md does not import @AGENTS.md" in res.stdout
    assert "Custom repo notes." in (brown / "AGENTS.md").read_text()
    assert "<!-- eng-playbook:start" in (brown / "AGENTS.md").read_text()
    (brown / ".agents/skills/verify-demo").mkdir(parents=True)
    (brown / ".agents/skills/verify-demo/SKILL.md").write_text("# repo-owned\n")
    (brown / ".agents/skills/correct/SKILL.md").write_text("tampered\n")
    # Simulate a stale kit-owned file from an older kit version in the manifest
    (brown / ".agents/skills/old-skill").mkdir(parents=True)
    (brown / ".agents/skills/old-skill/SKILL.md").write_text("stale\n")
    with (brown / ".eng-playbook-manifest").open("a") as mf:
        mf.write(".agents/skills/old-skill/SKILL.md\n")
    run([str(kit / "scripts/init-repo.sh"), "--update", str(brown)], brown)
    assert (brown / ".agents/skills/verify-demo/SKILL.md").read_text() == "# repo-owned\n"
    assert not (brown / ".agents/skills/old-skill/SKILL.md").exists()
    assert "# Correct (Rule of Two)" in (brown / ".agents/skills/correct/SKILL.md").read_text()

    # 4. Ratchet checks
    (green / "src").mkdir()
    (green / "src/a.ts").write_text("const x: any = 1;\nconst y: any = 2;\n")
    (green / "ratchet.baseline").write_text("no_any|2|src/*.ts|\\bany\\b|Use explicit domain type\n")
    run(["./scripts/ratchet.sh"], green)
    (green / "src/a.ts").write_text("const x: any = 1;\nconst y: any = 2;\nconst z: any = 3;\n")
    fail = run(["./scripts/ratchet.sh"], green, expect_ok=False)
    assert "Use explicit domain type" in fail.stderr
    (green / "src/a.ts").write_text("const x: any = 1;\nconst y: any = 2;\nconst z: any = 3; // ratchet-ignore: no_any | vendor | expires:2099-01-01 | approved-by:@lead\n")
    run(["./scripts/ratchet.sh"], green)
    (green / "src/a.ts").write_text("const x: any = 1;\nconst y: any = 2;\nconst z: any = 3; // ratchet-ignore: no_any | vendor | expires:2020-01-01 | approved-by:@lead\n")
    assert "[RATCHET][EXPIRED]" in run(["./scripts/ratchet.sh"], green, expect_ok=False).stderr
    (green / "src/a.ts").write_text("const x: any = 1;\n")
    assert "[RATCHET][TIGHTEN]" in run(["./scripts/ratchet.sh"], green, expect_ok=False).stderr
    run(["./scripts/ratchet.sh", "--tighten"], green)
    run(["./scripts/ratchet.sh"], green)
    # Verify the documented no_inline_comments ratchet regex allows JSDoc/URLs and blocks narrating comments
    (green / "src/c.ts").write_text("/** Public API doc */\n// https://example.com/spec\nexport const ok = 1;\n")
    (green / "ratchet.baseline").write_text(
        "no_inline_comments|0|src/*.ts|^\\s*//(?!\\s*(SPDX-|https?://|ratchet-ignore))|Delete narrating comments\n"
    )
    run(["./scripts/ratchet.sh"], green)
    (green / "src/c.ts").write_text("/** Public API doc */\n// narrating comment\nexport const ok = 1;\n")
    assert "Delete narrating comments" in run(["./scripts/ratchet.sh"], green, expect_ok=False).stderr

    # 5. PR lint checks (default Why/Verification + custom --sections)
    pr_lint = str(green / "scripts/pr-lint.py")
    run(["python3", pr_lint], green, expect_ok=False, input_text="")
    run(["python3", pr_lint], green, expect_ok=False, input_text="## Why\nFix retry bug.\n\n## Verification\ntests pass\n")
    run(["python3", pr_lint], green, expect_ok=False, input_text=(green / ".github/pull_request_template.md").read_text())
    run(["python3", pr_lint], green, expect_ok=True, input_text="## Why\nFix duplicate writes on retry.\n\n## Verification\nRan `./scripts/check` and replayed retry fixture: 1 row written.\n")
    run(
        ["python3", pr_lint, "--sections", "What Changed,Test Evidence"],
        green,
        expect_ok=True,
        input_text="## What Changed\nShow each guest transfer flight in manifest.\n\n## Test Evidence\nRan `vitest run` (18 passed) and verified `/trips/EX123` locally.\n",
    )
    run(
        ["python3", pr_lint, "--sections", "What Changed,Test Evidence"],
        green,
        expect_ok=False,
        input_text="## What Changed\nShow each guest transfer flight.\n\n## Test Evidence\ntests pass\n",
    )

    # 6. Monorepo --subdir test (zero blast radius on root & sibling apps; zero Actions by default)
    mono = tmp_path / "monorepo"
    (mono / "apps/web-app/src").mkdir(parents=True)
    (mono / "apps/other-app/src").mkdir(parents=True)
    (mono / ".github").mkdir(parents=True)
    run(["git", "init", "-q"], mono)
    root_agents = "# Root Monorepo AGENTS\n\nDo not touch.\n"
    root_pr_tpl = "## What Changed\n\n## Test Evidence\n"
    (mono / "AGENTS.md").write_text(root_agents)
    (mono / ".github/pull_request_template.md").write_text(root_pr_tpl)
    (mono / "apps/web-app/src/view.ts").write_text("const a: any = 1;\n")
    (mono / "apps/other-app/src/legacy.ts").write_text("const b: any = 1;\nconst c: any = 2;\nconst d: any = 3;\n")

    run([str(kit / "scripts/init-repo.sh"), "--subdir", "apps/web-app", str(mono)], mono)
    # Root files must be completely untouched, and zero workflows created by default
    assert (mono / "AGENTS.md").read_text() == root_agents
    assert (mono / ".github/pull_request_template.md").read_text() == root_pr_tpl
    assert not (mono / ".github/CODEOWNERS").exists()
    assert not (mono / ".github/workflows").exists()
    # App-scoped files must exist
    assert (mono / "apps/web-app/AGENTS.md").exists()
    assert (mono / "apps/web-app/.agents/skills/work/SKILL.md").exists()
    # Opt in to path-filtered workflows
    run(
        [
            str(kit / "scripts/init-repo.sh"),
            "--subdir", "apps/web-app",
            "--with-ci",
            "--with-pr-lint",
            "--pr-sections", "What Changed,Test Evidence",
            str(mono),
        ],
        mono,
    )
    check_wf = (mono / ".github/workflows/check-web-app.yml").read_text()
    assert "'apps/web-app/**'" in check_wf and "./apps/web-app/scripts/check" in check_wf
    pr_wf = (mono / ".github/workflows/pr-lint-web-app.yml").read_text()
    assert "'apps/web-app/**'" in pr_wf and 'PR_LINT_SECTIONS: "What Changed,Test Evidence"' in pr_wf
    # Ratchet inside apps/web-app must count ONLY web-app (1), ignoring other-app (3), even when invoked from repo root
    (mono / "apps/web-app/ratchet.baseline").write_text("no_any|1|src/*.ts|\\bany\\b|Use explicit type\n")
    run(["./apps/web-app/scripts/check"], mono)
    # --update in --subdir mode preserves repo-owned files (including check-web-app.yml) and refreshes kit files
    (mono / ".github/workflows/check-web-app.yml").write_text(check_wf + "      # custom npm 11 pin\n")
    (mono / "apps/web-app/.agents/skills/work/SKILL.md").write_text("tampered\n")
    run(
        [
            str(kit / "scripts/init-repo.sh"),
            "--update",
            "--subdir", "apps/web-app",
            "--pr-sections", "What Changed,Test Evidence",
            str(mono),
        ],
        mono,
    )
    assert "# Work" in (mono / "apps/web-app/.agents/skills/work/SKILL.md").read_text()
    assert "no_any|1|" in (mono / "apps/web-app/ratchet.baseline").read_text()
    assert "# custom npm 11 pin" in (mono / ".github/workflows/check-web-app.yml").read_text()

    custom = tmp_path / "custom"
    (custom / "apps/demo").mkdir(parents=True)
    setup = [str(kit / "scripts/init-repo.sh"), "--subdir", "apps/demo", str(custom)]
    scope = custom / "apps/demo"
    headings = "What Changed,Test Evidence"
    workflow = custom / ".github/workflows/pr-lint-demo.yml"
    work = custom / ".claude/skills/work/SKILL.md"
    body = "## What Changed\nA supplier can see trips.\n## Test Evidence\nChecked three bookings.\n"
    run(setup + ["--skills-dir", ".claude/skills", "--with-pr-lint", "--pr-sections", headings], custom)
    original = workflow.read_bytes()
    run(setup + ["--update"], custom)
    assert work.is_file(), "Custom skill location lost on update"
    for doc in (custom / ".claude/skills").rglob("*.md"):
        assert ".agents/skills/verify-" not in doc.read_text(), f"Hardcoded verification skill path in {doc}"
    assert workflow.read_bytes() == original, "Custom PR sections lost on update"
    lint = ["python3", str(scope / "scripts/pr-lint.py"), "-"]
    run(lint, custom, input_text=body)
    run(lint, custom, input_text=body.replace("## Test Evidence", "## Other"), expect_ok=False)

    def snapshot():
        return {f: (f.stat().st_mtime_ns, f.read_bytes()) for f in custom.rglob("*") if f.is_file()}

    (scope / ".eng-playbook-pr-sections").unlink()
    (scope / ".eng-playbook-revision").unlink()
    run(setup + ["--update"], custom)
    assert work.is_file() and workflow.read_bytes() == original
    run(lint, custom, input_text=body)
    before = snapshot()
    run(setup + ["--verify"], custom)
    assert snapshot() == before
    work.write_text("changed")
    before = snapshot()
    fail = run(setup + ["--verify"], custom, expect_ok=False)
    assert "SKILL.md" in fail.stderr and before == snapshot()
    run(setup + ["--update"], custom)
    run(setup + ["--verify"], custom)
    (scope / ".eng-playbook-revision").write_text("older-revision\n")
    assert "revision" in run(setup + ["--verify"], custom, expect_ok=False).stderr
    run(setup + ["--update", "--pr-sections", "Goal,Results"], custom)
    assert "Goal,Results" in workflow.read_text()
    run(lint, custom, input_text=body, expect_ok=False)
    run(lint + ["--sections", headings], custom, input_text=body)
    run(setup + ["--verify"], custom)
    local = tmp_path / "local"
    local.mkdir()
    local_setup = [str(kit / "scripts/init-repo.sh"), str(local)]
    run(local_setup + ["--pr-sections", headings], local)
    run(local_setup + ["--update"], local)
    run(local_setup + ["--verify"], local)
    run(["python3", "scripts/pr-lint.py", "-"], local, input_text=body)
    assert not (local / ".github/workflows").exists()
    run([str(kit / "scripts/init-repo.sh"), "--verify", str(brown)], brown)
    run([str(kit / "scripts/init-repo.sh"), "--verify", str(green)], green)

PY

node --test "$KIT_ROOT"/tests/*.test.cjs
echo "eng-playbook self-test: ALL PASSED"
