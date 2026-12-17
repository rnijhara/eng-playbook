#!/usr/bin/env bash
set -euo pipefail

KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

bash -n "$KIT_ROOT/scripts/init-repo.sh"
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

installer = str(kit / "scripts/init-repo.sh")
skill_names = [s.parent.name for s in skills]

def run(cmd, cwd, expect_ok=True):
    res = subprocess.run(cmd, cwd=cwd, text=True, capture_output=True)
    assert (res.returncode == 0) == expect_ok, (
        f"Unexpected exit {res.returncode} for {cmd}\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
    )
    return res

def files(root):
    return sorted(
        str(p.relative_to(root)) for p in root.rglob("*")
        if ".git" not in p.relative_to(root).parts and (p.is_symlink() or p.is_file())
    )

def write(path, text, mode=0o644):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    path.chmod(mode)

kit_files = [
    str(p.relative_to(kit / "template/kit-owned"))
    for p in (kit / "template/kit-owned").rglob("*") if p.is_file()
]

with tempfile.TemporaryDirectory() as tmp:
    tmp_path = pathlib.Path(tmp).resolve()

    # 2. Greenfield init installs exactly the documented files
    green = tmp_path / "green"
    green.mkdir()
    run(["git", "init", "-q"], green)
    run([installer, str(green)], green)
    version = (kit / "VERSION").read_text().strip()
    assert files(green) == sorted(kit_files + [
        ".eng-playbook-manifest", ".github/pull_request_template.md", "AGENTS.md", "CLAUDE.md", "scripts/check",
    ])
    assert sorted((green / ".eng-playbook-manifest").read_text().splitlines()) == sorted(kit_files)
    assert f"<!-- eng-playbook:start v{version} -->" in (green / "AGENTS.md").read_text()
    assert (green / "CLAUDE.md").read_text().strip() == "@AGENTS.md"
    assert "check: OK" in run(["./scripts/check"], green).stdout

    # 3. Brownfield merge + --update ownership isolation + stale kit file pruning
    brown = tmp_path / "brown"
    brown.mkdir()
    run(["git", "init", "-q"], brown)
    custom_check = "#!/usr/bin/env bash\necho custom\n"
    write(brown / "AGENTS.md", "# Legacy\n\nCustom repo notes.\n")
    write(brown / "CLAUDE.md", "# Existing custom CLAUDE\n")
    write(brown / "scripts/check", custom_check, 0o755)
    write(brown / ".github/pull_request_template.md", "## What Changed\n")
    res = run([installer, str(brown)], brown)
    assert "Existing CLAUDE.md does not import @AGENTS.md" in res.stdout
    merged = (brown / "AGENTS.md").read_text()
    assert merged.startswith("# Legacy\n\nCustom repo notes.\n\n<!-- eng-playbook:start")

    write(brown / ".agents/skills/verify-demo/SKILL.md", "# repo-owned\n")
    write(brown / ".agents/skills/correct/SKILL.md", "tampered\n")
    write(brown / ".agents/skills/old-skill/references/old.md", "stale\n")
    with (brown / ".eng-playbook-manifest").open("a") as mf:
        mf.write(".agents/skills/old-skill/references/old.md\n")
    (brown / "AGENTS.md").write_text(
        merged.replace(f"start v{version}", "start v0.0.1").replace("Default workflow", "Old workflow") + "\nFooter notes.\n"
    )
    run([installer, "--update", str(brown)], brown)
    assert (brown / "AGENTS.md").read_text() == merged + "\nFooter notes.\n"
    assert (brown / "CLAUDE.md").read_text() == "# Existing custom CLAUDE\n"
    assert (brown / "scripts/check").read_text() == custom_check
    assert (brown / ".github/pull_request_template.md").read_text() == "## What Changed\n"
    assert (brown / ".agents/skills/verify-demo/SKILL.md").read_text() == "# repo-owned\n"
    assert not (brown / ".agents/skills/old-skill").exists()
    assert "# Correct (Rule of Two)" in (brown / ".agents/skills/correct/SKILL.md").read_text()
    assert "old-skill" not in (brown / ".eng-playbook-manifest").read_text()

    # 4. Monorepo --subdir leaves the root and sibling apps untouched on install and update
    mono = tmp_path / "monorepo"
    write(mono / "AGENTS.md", "# Root Monorepo AGENTS\n\nDo not touch.\n")
    write(mono / "apps/other-app/src/legacy.ts", "const b: any = 1;\n")
    write(mono / "apps/web-app/src/view.ts", "const a: any = 1;\n")
    run(["git", "init", "-q"], mono)
    seeded = {f: (mono / f).read_text() for f in files(mono)}
    web = mono / "apps/web-app"
    scoped = [installer, "--subdir", "apps/web-app"]
    expected = sorted([*seeded, *("apps/web-app/" + f for f in kit_files + [
        ".eng-playbook-manifest", "AGENTS.md", "CLAUDE.md", "scripts/check",
    ])])
    run(scoped + [str(mono)], mono)
    assert files(mono) == expected
    assert "--update --subdir apps/web-app" in (web / "AGENTS.md").read_text()
    write(web / "scripts/check", (web / "scripts/check").read_text() + "pwd\n", 0o755)
    assert run(["./apps/web-app/scripts/check"], mono).stdout.splitlines()[-1] == str(web)
    write(web / ".agents/skills/work/SKILL.md", "tampered\n")
    run(scoped + ["--update", str(mono)], mono)
    assert "# Work" in (web / ".agents/skills/work/SKILL.md").read_text()
    assert (web / "scripts/check").read_text().endswith("pwd\n")
    assert files(mono) == expected
    assert {f: (mono / f).read_text() for f in seeded} == seeded

    # 5. --link-claude adds managed links beside custom skills, at the root and in a monorepo app
    for name, flags, scope in [("linked", [], ""), ("linked-mono", ["--subdir", "apps/web"], "apps/web")]:
        repo = tmp_path / name
        claude = repo / scope / ".claude/skills"
        manifest = repo / scope / ".eng-playbook-manifest"
        command = [installer, *flags, str(repo)]
        write(claude / "quote/SKILL.md", "# custom quote\n")
        write(claude / "work/SKILL.md", "# custom work\n")
        (claude / "mine").symlink_to("quote")
        custom = {"quote", "work", "mine"}

        def links():
            return {p.name: os.readlink(p) for p in claude.iterdir() if p.name not in custom}

        def assert_custom_kept():
            assert (claude / "quote/SKILL.md").read_text() == "# custom quote\n"
            assert (claude / "work/SKILL.md").read_text() == "# custom work\n"
            assert os.readlink(claude / "mine") == "quote"

        run(command, repo)
        assert links() == {}
        res = run(command + ["--link-claude"], repo)
        wanted = {s: f"../../.agents/skills/{s}" for s in skill_names if s != "work"}
        assert links() == wanted
        assert all((claude / s / "SKILL.md").is_file() for s in wanted)
        assert ".claude/skills/work already exists" in res.stdout
        assert_custom_kept()

        prefix = scope + "/" if scope else ""
        entries = manifest.read_text()
        assert f"{prefix}.claude/skills/correct\n" in entries
        assert f"{prefix}.claude/skills/work\n" not in entries
        (claude / "old-skill").symlink_to("../../.agents/skills/old-skill")
        manifest.write_text(entries + f"{prefix}.claude/skills/old-skill\n")
        (claude / "correct").unlink()
        run(command + ["--update"], repo)
        assert links() == wanted
        assert manifest.read_text() == entries
        assert_custom_kept()

    # Skill copies listed in an old manifest are pruned with their emptied directories, not turned into links
    copied = tmp_path / "copied"
    write(copied / ".claude/skills/work/SKILL.md", "copied kit skill\n")
    write(copied / ".eng-playbook-manifest", ".claude/skills/work/SKILL.md\n")
    run([installer, "--update", str(copied)], copied)
    assert not (copied / ".claude").exists()

    def snapshot(root):
        return {
            f: os.readlink(root / f) if (root / f).is_symlink() else (root / f).read_bytes() for f in files(root)
        }

    def refused(args, root, *expected):
        before = snapshot(root)
        res = run([installer, *args, str(root)], root, expect_ok=False)
        assert snapshot(root) == before, f"{args} changed files before failing"
        for text in expected:
            assert text in res.stderr, f"Missing {text!r} in:\n{res.stderr}"

    # 6. A link the kit did not create, or that was repointed later, stays with the repo
    owned = tmp_path / "owned"
    write(owned / "shared/SKILL.md", "# shared\n")
    claude = owned / ".claude/skills"
    claude.mkdir(parents=True)
    (claude / "work").symlink_to("../../.agents/skills/work")
    res = run([installer, "--link-claude", str(owned)], owned)
    manifest = owned / ".eng-playbook-manifest"
    assert ".claude/skills/work already exists" in res.stdout
    assert ".claude/skills/work\n" not in manifest.read_text()
    (claude / "correct").unlink()
    (claude / "correct").symlink_to("../../shared")
    (claude / "old-skill").symlink_to("../../shared")
    with manifest.open("a") as mf:
        mf.write(".claude/skills/old-skill\n")
    res = run([installer, "--update", str(owned)], owned)
    assert ".claude/skills/correct already exists" in res.stdout
    assert os.readlink(claude / "correct") == os.readlink(claude / "old-skill") == "../../shared"
    entries = manifest.read_text().splitlines()
    assert not {".claude/skills/work", ".claude/skills/correct", ".claude/skills/old-skill"} & set(entries)
    assert ".claude/skills/create-verification-skill" in entries

    # 7. Upgrading from v0.2.x waits until scripts/check no longer needs the removed helper
    for name, flags, scope in [("upgrade", [], ""), ("upgrade-mono", ["--subdir", "apps/web"], "apps/web")]:
        repo = tmp_path / name
        app = repo / scope
        prefix = scope + "/" if scope else ""
        app.mkdir(parents=True)
        run([installer, *flags, str(repo)], repo)
        write(app / "scripts/ratchet.sh", "#!/bin/sh\necho 'ratchet: OK'\n", 0o755)
        write(app / "scripts/check", '#!/bin/sh\nset -e\ncd "$(dirname "$0")/.."\n./scripts/ratchet.sh\necho custom\n', 0o755)
        write(app / "ratchet.baseline", "# rules\n")
        with (app / ".eng-playbook-manifest").open("a") as mf:
            mf.write(f"{prefix}scripts/ratchet.sh\n")
        refused(["--update", *flags], repo, f"{prefix}scripts/check still calls ratchet.sh", "ratchet.baseline", ".eng-playbook-version")
        assert "ratchet: OK" in run([str(app / "scripts/check")], repo).stdout
        migrated = (app / "scripts/check").read_text().replace("./scripts/ratchet.sh\n", "# was ./scripts/ratchet.sh\n")
        (app / "scripts/check").write_text(migrated)
        run([installer, "--update", *flags, str(repo)], repo)
        assert not (app / "scripts/ratchet.sh").exists()
        assert (app / "scripts/check").read_text() == migrated
        assert (app / "ratchet.baseline").read_text() == "# rules\n"
        assert run([str(app / "scripts/check")], repo).stdout == "custom\n"

    legacy = tmp_path / "legacy"
    removed = ["scripts/ratchet.sh", "scripts/pr-lint.py", "scripts/js-checks/run.cjs", ".github/workflows/pr-lint.yml"]
    for f in removed:
        write(legacy / f, "old\n")
    write(legacy / ".eng-playbook-manifest", "\n".join(removed) + "\n")
    write(legacy / ".github/workflows/check.yml", "name: Check\n")
    run([installer, "--update", str(legacy)], legacy)
    assert not any((legacy / f).exists() for f in removed)
    assert (legacy / ".github/workflows/check.yml").read_text() == "name: Check\n"

    # 8. A manifest only authorizes deleting kit-owned files in its own scope. It never reaches repo-owned files
    moved = tmp_path / "moved"
    for app in ("old", "new"):
        (moved / "apps" / app).mkdir(parents=True)
    run([installer, "--subdir", "apps/old", "--link-claude", str(moved)], moved)
    write(moved / ".github/workflows/pr-lint-new.yml", "name: PR lint\n")
    write(tmp_path / "outside.txt", "keep\n")
    relocated = (moved / "apps/old/.eng-playbook-manifest").read_text()
    for entries, expected in [
        ("apps/new/scripts/check\n", "apps/new/scripts/check"),
        (relocated, "apps/old/.agents/skills/work/SKILL.md"),
        (".github/workflows/pr-lint-new.yml\n", ".github/workflows/pr-lint-new.yml"),
        ("apps/new/../old/AGENTS.md\n", "apps/new/../old/AGENTS.md"),
        (f"{tmp_path}/outside.txt", f"{tmp_path}/outside.txt"),
    ]:
        write(moved / "apps/new/.eng-playbook-manifest", entries)
        refused(["--update", "--subdir", "apps/new"], moved, "not kit-owned files in apps/new", expected)
    rooted = tmp_path / "rooted"
    write(rooted / "scripts/check", custom_check, 0o755)
    write(rooted / ".agents/skills/verify-demo/SKILL.md", "# repo-owned\n")
    write(rooted / ".claude/skills/quote/SKILL.md", "# custom quote\n")
    for entry in (
        "../outside.txt", f"{tmp_path}/outside.txt", ".agents/skills/../../scripts/check", "scripts/check", "AGENTS.md",
        "CLAUDE.md", ".github/pull_request_template.md", ".github/workflows/check.yml", "src/app.ts",
        ".agents/skills/verify-demo/SKILL.md", ".agents/skills/./verify-demo/SKILL.md", ".agents/skills//verify-demo/SKILL.md",
        ".agents/skills/work/", ".claude/skills/verify-demo", ".claude/skills/quote/SKILL.md",
    ):
        write(rooted / ".eng-playbook-manifest", entry + "\n")
        refused(["--update"], rooted, entry)
    assert (tmp_path / "outside.txt").read_text() == "keep\n"

    # 9. Symlinks cannot redirect an install outside the scope
    for link, to in [
        (".agents", "../../shared"), (".agents/skills", "../../../shared"), (".agents/skills/work", "../../../../shared"),
        (".claude", "../../shared"), (".claude/skills", "../../../shared"), ("scripts", "../../shared"),
        ("AGENTS.md", "../../AGENTS.md"), ("CLAUDE.md", "../../missing.md"), (".eng-playbook-manifest", "../../missing"),
    ]:
        repo = tmp_path / ("link-" + link.replace("/", "-"))
        write(repo / "AGENTS.md", "# Root\n")
        (repo / "shared").mkdir()
        (repo / "apps/web" / link).parent.mkdir(parents=True)
        (repo / "apps/web" / link).symlink_to(to)
        refused(["--link-claude", "--subdir", "apps/web"], repo, f"  {link} -> {repo}")

    # A linked kit file would overwrite the custom skill it points to
    leaf = tmp_path / "leaf"
    write(leaf / ".claude/skills/work/SKILL.md", "# custom work\n")
    (leaf / ".agents/skills/work").mkdir(parents=True)
    (leaf / ".agents/skills/work/SKILL.md").symlink_to("../../../.claude/skills/work/SKILL.md")
    for flags in ([], ["--link-claude"]):
        refused(flags, leaf, ".agents/skills/work/SKILL.md")

    aliased = tmp_path / "aliased"
    (aliased / "apps").mkdir(parents=True)
    (aliased / "apps/root").symlink_to("..")
    (aliased / "apps/away").symlink_to(green)
    for subdir in ("apps/root", "apps/away"):
        refused(["--subdir", subdir], aliased, "not below the target repository")

    # An unused .claude/skills symlink does not block a default install, and in-scope file links keep working
    shared = tmp_path / "shared-claude"
    (shared / ".claude").mkdir(parents=True)
    (shared / ".claude/skills").symlink_to("../.agents/skills")
    write(shared / "AGENTS.md", "# Guide\n")
    (shared / "CLAUDE.md").symlink_to("AGENTS.md")
    run([installer, str(shared)], shared)
    assert os.readlink(shared / "CLAUDE.md") == "AGENTS.md"
    refused(["--link-claude"], shared, ".claude/skills")

    # 10. Invalid arguments fail before anything is written
    empty = tmp_path / "empty"
    (empty / "apps/web").mkdir(parents=True)
    for args in (["--unknown"], *(["--subdir", value] for value in (
        "", ".", "./", "/", "//", "/apps/web", str(empty / "apps/web"), "..", "../green", "apps/..", "apps/../apps/web",
        "apps//web", "apps/./web", "apps/web\n", "missing",
    ))):
        refused(args, empty)
    run([installer, "--subdir", "./apps/web/", str(empty)], empty)
    assert (empty / "apps/web/AGENTS.md").is_file() and not (empty / "AGENTS.md").exists()

PY
echo "eng-playbook self-test: ALL PASSED"
