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
for p in kit.rglob("*"):
    if p.is_file() and ".git" not in p.parts:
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

    # 2. Greenfield init
    green = tmp_path / "green"
    green.mkdir()
    run(["git", "init", "-q"], green)
    run([str(kit / "scripts/init-repo.sh"), str(green)], green)
    assert (green / ".eng-playbook-version").read_text().strip() == (kit / "VERSION").read_text().strip()
    assert (green / "CLAUDE.md").read_text().strip() == "@AGENTS.md"
    assert (green / ".agents/skills/work/SKILL.md").exists()
    assert (green / ".agents/skills/work/playbooks/bug-fix.md").exists()
    run(["./scripts/check"], green)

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

    # 5. PR lint checks
    pr_lint = str(green / "scripts/pr-lint.py")
    run(["python3", pr_lint], green, expect_ok=False, input_text="")
    run(["python3", pr_lint], green, expect_ok=False, input_text="## Why\nFix retry bug.\n\n## Verification\ntests pass\n")
    run(["python3", pr_lint], green, expect_ok=False, input_text=(green / ".github/pull_request_template.md").read_text())
    run(["python3", pr_lint], green, expect_ok=True, input_text="## Why\nFix duplicate writes on retry.\n\n## Verification\nRan `./scripts/check` and replayed retry fixture: 1 row written.\n")

print("eng-playbook self-test: ALL PASSED")
PY
