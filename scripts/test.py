#!/usr/bin/env python3
import io, os, pathlib, re, shutil, subprocess, tempfile, tokenize, unittest

kit = pathlib.Path(__file__).resolve().parent.parent
installer = str(kit / "scripts/init-repo.sh")
version = (kit / "VERSION").read_text().strip()
skills = sorted((kit / "template/kit-owned/.agents/skills").glob("*/SKILL.md"))
skill_names = [s.parent.name for s in skills]
kit_files = [
    str(p.relative_to(kit / "template/kit-owned"))
    for p in (kit / "template/kit-owned").rglob("*") if p.is_file()
]
custom_check = "#!/usr/bin/env bash\necho custom\n"
ignored_dirs = {".git", "node_modules"}
ignored_paths = {"evals/reports", "evals/.promptfoo"}

def repo_files():
    for directory, dirs, names in os.walk(kit):
        here = pathlib.Path(directory).relative_to(kit)
        dirs[:] = [d for d in dirs if d not in ignored_dirs and (here / d).as_posix() not in ignored_paths]
        for name in names:
            path = here / name
            if (kit / path).is_file():
                yield path, (kit / path).read_text(errors="ignore")

def line_at(source, pos):
    return source.count("\n", 0, pos) + 1

def require_closed(closed, what, source, pos):
    if not closed:
        raise SyntaxError(f"Unterminated {what} on line {line_at(source, pos)}")

def python_comments(source, first_line=1):
    for token in tokenize.generate_tokens(io.StringIO(source).readline):
        is_shebang = token.start == (1, 0) and first_line == 1 and token.string.startswith("#!")
        if token.type == tokenize.COMMENT and not is_shebang:
            yield first_line + token.start[0] - 1, token.string

SHELL_TOKEN = re.compile(r"""
    (?P<escape>\\.)
  | (?P<single>\$?'[^']*')
  | (?P<open>"|\$\{|\$?\()
  | (?P<heredoc>(?<!<)<<(?P<dash>-?)[ \t]*(?P<quote>['"]?)(?P<tag>[A-Za-z_]\w*)(?P=quote))
  | (?P<comment>(?<![^\s;&|()])\#[^\n]*)
  | (?P<char>.)
""", re.X | re.S)
QUOTED_SHELL_TOKEN = re.compile(r"""(?P<escape>\\.)|(?P<open>\$\{|\$\()|(?P<char>.)""", re.S)
SHELL_CLOSERS = {'"': '"', "${": "}", "$(": ")", "(": ")"}

def shell_comments(source):
    pos = len(re.match(r"(?:#![^\n]*)?", source).group())
    command_start = pos
    closers, heredocs = [], []
    while pos < len(source):
        closer = closers[-1] if closers else None
        token = (QUOTED_SHELL_TOKEN if closer == '"' else SHELL_TOKEN).match(source, pos)
        kind, text = token.lastgroup, token.group()
        line = line_at(source, pos)
        pos = token.end()
        if text == closer:
            closers.pop()
        elif kind == "open":
            closers.append(SHELL_CLOSERS[text])
        elif kind == "comment" and closer != "}":
            yield line, text
        elif kind == "heredoc":
            runs_python = "python" in source[command_start:token.start()]
            heredocs.append((token["tag"], token["dash"], runs_python))
        elif text == "\n" and closer != '"':
            for tag, dash, runs_python in heredocs:
                end = re.compile(rf"^{dash and chr(92) + 't*'}{tag}$", re.M).search(source, pos)
                require_closed(end, f"heredoc {tag}", source, pos)
                if runs_python:
                    yield from python_comments(source[pos:end.start()], line_at(source, pos))
                pos = end.end()
            heredocs = []
            command_start = pos
    require_closed(not closers, "shell quote or bracket", source, pos)

def run(cmd, cwd, expect_ok=True, env=None):
    res = subprocess.run(cmd, cwd=cwd, text=True, capture_output=True, env={**os.environ, **(env or {})})
    if (res.returncode == 0) != expect_ok:
        raise AssertionError(f"Unexpected exit {res.returncode} for {cmd}\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}")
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

def snapshot(root):
    return {
        f: os.readlink(root / f) if (root / f).is_symlink() else (root / f).read_bytes() for f in files(root)
    }

def refused(args, root, *expected, using=installer, env=None):
    before = snapshot(root)
    res = run([using, *args, str(root)], root, expect_ok=False, env=env)
    if snapshot(root) != before:
        raise AssertionError(f"{args} changed files before failing")
    for text in expected:
        if text not in res.stderr:
            raise AssertionError(f"Missing {text!r} in:\n{res.stderr}")

def wire(check, command):
    placeholder = check.read_text()
    failure = re.compile(r"^echo .*not wired yet.*\nexit 1\n", re.M)
    if len(failure.findall(placeholder)) != 1:
        raise AssertionError(f"Expected one placeholder failure in {check}")
    write(check, failure.sub(f"{command}\n", placeholder), 0o755)

def copy_kit(destination):
    for part in ("scripts", "template"):
        shutil.copytree(kit / part, destination / part)
    shutil.copy(kit / "VERSION", destination)
    return destination

class StaticTest(unittest.TestCase):
    def test_shell_scripts_parse(self):
        for script in ("scripts/init-repo.sh", "scripts/check", "template/repo-owned/scripts/check"):
            run(["bash", "-n", script], kit)

    def test_comment_detection(self):
        for scan, clean, commented in [
            (python_comments, ["#!/usr/bin/env python3\nx = '# text'\n"], ["x = 1  # note\n", "x = 1\n#!/bin/sh\n"]),
            (shell_comments, [
                "#!/usr/bin/env bash\necho ok\n", 'echo "${#ARR[@]} ${var#prefix} ${var##*/} $#"\n', "echo ${var# x}\n",
                "echo 'a # b' \"c # d\" e#f \\# g\n", "cat <<'EOF'\n# heredoc text\nEOF\n", 'echo "$(echo "# x")"\n',
                "python3 - <<'PY'\nx = '# text'\ny = '''\n# text\n'''\nPY\n", "cat <<< '# x'\n",
            ], [
                "#!/bin/sh\n# note\n", "echo ok # note\n", "run;# note\n", 'echo "$(\n# note\necho x)"\n', "x=(\n  # note\n  a\n)\n",
                "python3 - <<'PY'\nx = 1  # note\nPY\n", "python3 - \\\n  a <<'PY'\n# note\nPY\n", "cat <<'EOF'\ntext\nEOF\n# note\n",
                "echo ok\n#!/bin/sh\n",
            ]),
        ]:
            for source in clean:
                self.assertFalse(list(scan(source)), f"False comment in {source!r}: {list(scan(source))}")
            for source in commented:
                self.assertEqual(len(list(scan(source))), 1, f"Expected one comment in {source!r}: {list(scan(source))}")

    def test_scripts_have_no_comments(self):
        comments = []
        for path, text in repo_files():
            if path.parts[0] == "scripts" and path.suffix == ".py":
                scan = python_comments
            elif path.parts[0] == "scripts" and (path.suffix == ".sh" or path.name == "check"):
                scan = shell_comments
            else:
                continue
            comments += [f"{path}:{line}: {comment}" for line, comment in scan(text)]
        self.assertFalse(comments, "Replace comments with clear names:\n" + "\n".join(comments))

    def test_no_em_dashes(self):
        found = [str(path) for path, text in repo_files() if "\u2014" in text]
        self.assertFalse(found, f"Found em dashes in: {found}")

    def test_template_has_no_cursor_refs(self):
        found = [str(path) for path, text in repo_files() if "template" in path.parts and ".cursor/" in text]
        self.assertFalse(found, f"Found .cursor/ refs in template: {found}")

    def test_skills_and_playbooks_are_complete(self):
        self.assertEqual(len(skills), 6, f"Expected 6 skills, got {len(skills)}: {skill_names}")
        for s in skills:
            txt = s.read_text()
            self.assertTrue(txt.startswith("---\n") and "name:" in txt[:200] and "description:" in txt[:400], f"Bad frontmatter: {s}")
        playbooks = sorted((kit / "template/kit-owned/.agents/skills/work/playbooks").glob("*.md"))
        self.assertEqual(len(playbooks), 5, f"Expected 5 work playbooks, got {len(playbooks)}")

class TempDirTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.tmp = pathlib.Path(directory.name).resolve()

class RepoCheckTest(TempDirTest):
    def test_repo_check_explains_missing_eval_dependencies(self):
        (self.tmp / "evals").mkdir()
        (self.tmp / "scripts").mkdir()
        shutil.copy(kit / "scripts/check", self.tmp / "scripts")
        res = run([str(self.tmp / "scripts/check")], self.tmp, expect_ok=False)
        self.assertEqual(res.returncode, 1)
        self.assertIn("cd evals && npm ci --ignore-scripts", res.stderr)

class InstallerTest(TempDirTest):
    def test_greenfield_init_installs_only_documented_files(self):
        green = self.tmp / "green"
        green.mkdir()
        run(["git", "init", "-q"], green)
        run([installer, str(green)], green)
        self.assertEqual(files(green), sorted(kit_files + [
            ".eng-playbook-manifest", ".github/pull_request_template.md", "AGENTS.md", "CLAUDE.md", "scripts/check",
        ]))
        self.assertEqual(sorted((green / ".eng-playbook-manifest").read_text().splitlines()), sorted(kit_files))
        self.assertIn(f"<!-- eng-playbook:start v{version} -->", (green / "AGENTS.md").read_text())
        self.assertEqual((green / "CLAUDE.md").read_text().strip(), "@AGENTS.md")

    def test_installed_check_fails_until_wired(self):
        repo = self.tmp / "unwired"
        repo.mkdir()
        run([installer, str(repo)], repo)
        check = repo / "scripts/check"
        res = run([str(check)], self.tmp, expect_ok=False)
        self.assertEqual(res.returncode, 1)
        self.assertEqual(res.stdout, "")
        self.assertIn("scripts/check is not wired yet", res.stderr)
        self.assertIn("lint, typecheck, test, and build commands", res.stderr)
        wire(check, "pwd")
        self.assertEqual(run([str(check)], self.tmp).stdout, f"{repo}\n")

    def test_brownfield_update_keeps_repo_files_and_prunes_stale_kit_files(self):
        brown = self.tmp / "brown"
        brown.mkdir()
        run(["git", "init", "-q"], brown)
        write(brown / "AGENTS.md", "# Legacy\n\nCustom repo notes.\n")
        write(brown / "CLAUDE.md", "# Existing custom CLAUDE\n")
        write(brown / "scripts/check", custom_check, 0o755)
        write(brown / ".github/pull_request_template.md", "## What Changed\n")
        res = run([installer, str(brown)], brown)
        self.assertIn("Existing CLAUDE.md does not import @AGENTS.md", res.stdout)
        merged = (brown / "AGENTS.md").read_text()
        self.assertTrue(merged.startswith("# Legacy\n\nCustom repo notes.\n\n<!-- eng-playbook:start"))

        write(brown / ".agents/skills/verify-demo/SKILL.md", "# repo-owned\n")
        write(brown / ".agents/skills/correct/SKILL.md", "tampered\n")
        write(brown / ".agents/skills/old-skill/references/old.md", "stale\n")
        with (brown / ".eng-playbook-manifest").open("a") as mf:
            mf.write(".agents/skills/old-skill/references/old.md\n")
        (brown / "AGENTS.md").write_text(
            merged.replace(f"start v{version}", "start v0.0.1").replace("Default workflow", "Old workflow") + "\nFooter notes.\n"
        )
        run([installer, "--update", str(brown)], brown)
        self.assertEqual((brown / "AGENTS.md").read_text(), merged + "\nFooter notes.\n")
        self.assertEqual((brown / "CLAUDE.md").read_text(), "# Existing custom CLAUDE\n")
        self.assertEqual((brown / "scripts/check").read_text(), custom_check)
        self.assertEqual((brown / ".github/pull_request_template.md").read_text(), "## What Changed\n")
        self.assertEqual((brown / ".agents/skills/verify-demo/SKILL.md").read_text(), "# repo-owned\n")
        self.assertFalse((brown / ".agents/skills/old-skill").exists())
        self.assertIn("# Correct (Rule of Two)", (brown / ".agents/skills/correct/SKILL.md").read_text())
        self.assertNotIn("old-skill", (brown / ".eng-playbook-manifest").read_text())

    def test_subdir_install_and_update_leave_rest_of_monorepo_untouched(self):
        mono = self.tmp / "monorepo"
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
        self.assertEqual(files(mono), expected)
        self.assertIn("--update --subdir apps/web-app", (web / "AGENTS.md").read_text())
        run(["./apps/web-app/scripts/check"], mono, expect_ok=False)
        wire(web / "scripts/check", "pwd")
        self.assertEqual(run(["./apps/web-app/scripts/check"], mono).stdout.splitlines()[-1], str(web))
        write(web / ".agents/skills/work/SKILL.md", "tampered\n")
        run(scoped + ["--update", str(mono)], mono)
        self.assertIn("# Work", (web / ".agents/skills/work/SKILL.md").read_text())
        self.assertTrue((web / "scripts/check").read_text().endswith("pwd\n"))
        self.assertEqual(files(mono), expected)
        self.assertEqual({f: (mono / f).read_text() for f in seeded}, seeded)

    def test_link_claude_adds_managed_links_beside_custom_skills(self):
        for name, flags, scope in [("linked", [], ""), ("linked-mono", ["--subdir", "apps/web"], "apps/web")]:
            repo = self.tmp / name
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
                self.assertEqual((claude / "quote/SKILL.md").read_text(), "# custom quote\n")
                self.assertEqual((claude / "work/SKILL.md").read_text(), "# custom work\n")
                self.assertEqual(os.readlink(claude / "mine"), "quote")

            run(command, repo)
            self.assertEqual(links(), {})
            res = run(command + ["--link-claude"], repo)
            wanted = {s: f"../../.agents/skills/{s}" for s in skill_names if s != "work"}
            self.assertEqual(links(), wanted)
            self.assertTrue(all((claude / s / "SKILL.md").is_file() for s in wanted))
            self.assertIn(".claude/skills/work already exists", res.stdout)
            assert_custom_kept()

            prefix = scope + "/" if scope else ""
            entries = manifest.read_text()
            self.assertIn(f"{prefix}.claude/skills/correct\n", entries)
            self.assertNotIn(f"{prefix}.claude/skills/work\n", entries)
            (claude / "old-skill").symlink_to("../../.agents/skills/old-skill")
            manifest.write_text(entries + f"{prefix}.claude/skills/old-skill\n")
            (claude / "correct").unlink()
            run(command + ["--update"], repo)
            self.assertEqual(links(), wanted)
            self.assertEqual(manifest.read_text(), entries)
            assert_custom_kept()

    def test_old_skill_copies_are_pruned_with_empty_directories(self):
        copied = self.tmp / "copied"
        write(copied / ".claude/skills/work/SKILL.md", "copied kit skill\n")
        write(copied / ".eng-playbook-manifest", ".claude/skills/work/SKILL.md\n")
        run([installer, "--update", str(copied)], copied)
        self.assertFalse((copied / ".claude").exists())

    def test_unmanaged_and_repointed_links_stay_with_repo(self):
        owned = self.tmp / "owned"
        write(owned / "shared/SKILL.md", "# shared\n")
        claude = owned / ".claude/skills"
        claude.mkdir(parents=True)
        (claude / "work").symlink_to("../../.agents/skills/work")
        res = run([installer, "--link-claude", str(owned)], owned)
        manifest = owned / ".eng-playbook-manifest"
        self.assertIn(".claude/skills/work already exists", res.stdout)
        self.assertNotIn(".claude/skills/work\n", manifest.read_text())
        (claude / "correct").unlink()
        (claude / "correct").symlink_to("../../shared")
        (claude / "old-skill").symlink_to("../../shared")
        with manifest.open("a") as mf:
            mf.write(".claude/skills/old-skill\n")
        res = run([installer, "--update", str(owned)], owned)
        self.assertIn(".claude/skills/correct already exists", res.stdout)
        self.assertTrue(os.readlink(claude / "correct") == os.readlink(claude / "old-skill") == "../../shared")
        entries = manifest.read_text().splitlines()
        self.assertFalse({".claude/skills/work", ".claude/skills/correct", ".claude/skills/old-skill"} & set(entries))
        self.assertIn(".claude/skills/create-verification-skill", entries)

    def test_v02_upgrade_waits_until_check_stops_calling_ratchet(self):
        for name, flags, scope in [("upgrade", [], ""), ("upgrade-mono", ["--subdir", "apps/web"], "apps/web")]:
            repo = self.tmp / name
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
            self.assertIn("ratchet: OK", run([str(app / "scripts/check")], repo).stdout)
            migrated = (app / "scripts/check").read_text().replace("./scripts/ratchet.sh\n", "# was ./scripts/ratchet.sh\n")
            (app / "scripts/check").write_text(migrated)
            run([installer, "--update", *flags, str(repo)], repo)
            self.assertFalse((app / "scripts/ratchet.sh").exists())
            self.assertEqual((app / "scripts/check").read_text(), migrated)
            self.assertEqual((app / "ratchet.baseline").read_text(), "# rules\n")
            self.assertEqual(run([str(app / "scripts/check")], repo).stdout, "custom\n")

    def test_only_update_removes_files_that_no_longer_ship(self):
        legacy = self.tmp / "legacy"
        removed = [
            "scripts/ratchet.sh", "scripts/pr-lint.py", "scripts/js-checks/run.cjs", ".github/workflows/pr-lint.yml",
            ".agents/skills/old-skill/SKILL.md",
        ]
        for f in removed:
            write(legacy / f, "old\n")
        write(legacy / ".eng-playbook-manifest", "\n".join(removed) + "\n")
        write(legacy / ".github/workflows/check.yml", "name: Check\n")
        for flags in ([], ["--link-claude"]):
            refused(flags, legacy, "Rerun with --update", *removed)
        run([installer, "--update", str(legacy)], legacy)
        self.assertFalse(any((legacy / f).exists() for f in removed))
        self.assertEqual((legacy / ".github/workflows/check.yml").read_text(), "name: Check\n")

    def test_plain_init_refuses_to_remove_links_and_app_files(self):
        for name, flags, scope in [("stale", [], ""), ("stale-mono", ["--subdir", "apps/web"], "apps/web/")]:
            repo = self.tmp / name
            (repo / scope).mkdir(parents=True)
            command = [installer, *flags, str(repo)]
            run(command + ["--link-claude"], repo)
            installed = snapshot(repo)
            run(command, repo)
            self.assertEqual(snapshot(repo), installed)
            link = f"{scope}.claude/skills/old-skill"
            (repo / link).symlink_to("../../.agents/skills/old-skill")
            with (repo / scope / ".eng-playbook-manifest").open("a") as mf:
                mf.write(f"{link}\n")
            refused(flags, repo, "Rerun with --update", link)
            run(command + ["--update"], repo)
            self.assertEqual(snapshot(repo), installed)

    def test_failed_or_incomplete_skill_scan_leaves_target_untouched(self):
        repo = self.tmp / "repo"
        repo.mkdir()
        run([installer, "--link-claude", str(repo)], repo)
        write(self.tmp / "bin/find", '#!/bin/sh\nprintf "%s/work/SKILL.md\\n" "$1"\nexit 1\n', 0o755)
        partial_scan = {"PATH": f"{self.tmp / 'bin'}:{os.environ['PATH']}"}
        copy = copy_kit(self.tmp / "kit")
        copied_skills = copy / "template/kit-owned/.agents/skills"

        def assert_refused(message, env=None):
            for flags in ([], ["--update"]):
                refused(flags, repo, message, "Nothing was changed", using=str(copy / "scripts/init-repo.sh"), env=env)

        assert_refused("could not list every kit skill", partial_scan)
        (copied_skills / "work/SKILL.md").unlink()
        assert_refused("work/SKILL.md is missing")
        shutil.rmtree(copied_skills)
        assert_refused("could not list every kit skill")
        copied_skills.mkdir()
        assert_refused("work/SKILL.md is missing")

    def test_incomplete_kit_leaves_target_untouched(self):
        repo = self.tmp / "repo"
        repo.mkdir()
        run([installer, str(repo)], repo)
        write(repo / ".github/workflows/pr-lint.yml", "name: PR lint\n")
        with (repo / ".eng-playbook-manifest").open("a") as mf:
            mf.write(".github/workflows/pr-lint.yml\n")
        copy = copy_kit(self.tmp / "kit")
        templates, copied_skills = "template/repo-owned", "template/kit-owned/.agents/skills"

        def assert_update_refused(problem):
            refused(["--update"], repo, f"  {problem}\n", "Nothing was changed", using=str(copy / "scripts/init-repo.sh"))

        required = [
            *(f"{templates}/{name}" for name in ("AGENTS.md", "CLAUDE.md", "scripts/check", ".github/pull_request_template.md")),
            *(f"{copied_skills}/{name}/SKILL.md" for name in skill_names if name != "work"),
            *(f"{copied_skills}/work/playbooks/{name}.md" for name in ("bug-fix", "feature", "investigation", "opening-a-pr", "refactoring")),
        ]
        for path in required:
            (copy / path).rename(self.tmp / "aside")
            assert_update_refused(f"missing {path}")
            (self.tmp / "aside").rename(copy / path)
        guide = copy / templates / "AGENTS.md"
        original = guide.read_text()
        guide.write_text(original.replace("<!-- eng-playbook:end -->", ""))
        assert_update_refused(f"no eng-playbook marker block in {templates}/AGENTS.md")
        guide.write_text(original)
        run([str(copy / "scripts/init-repo.sh"), "--update", str(repo)], repo)
        self.assertFalse((repo / ".github/workflows/pr-lint.yml").exists())

    def test_manifest_cannot_delete_files_outside_kit_ownership_and_scope(self):
        moved = self.tmp / "moved"
        for app in ("old", "new"):
            (moved / "apps" / app).mkdir(parents=True)
        run([installer, "--subdir", "apps/old", "--link-claude", str(moved)], moved)
        write(moved / ".github/workflows/pr-lint-new.yml", "name: PR lint\n")
        write(self.tmp / "outside.txt", "keep\n")
        relocated = (moved / "apps/old/.eng-playbook-manifest").read_text()
        for entries, expected in [
            ("apps/new/scripts/check\n", "apps/new/scripts/check"),
            (relocated, "apps/old/.agents/skills/work/SKILL.md"),
            (".github/workflows/pr-lint-new.yml\n", ".github/workflows/pr-lint-new.yml"),
            ("apps/new/../old/AGENTS.md\n", "apps/new/../old/AGENTS.md"),
            (f"{self.tmp}/outside.txt", f"{self.tmp}/outside.txt"),
        ]:
            write(moved / "apps/new/.eng-playbook-manifest", entries)
            refused(["--update", "--subdir", "apps/new"], moved, "not kit-owned files in apps/new", expected)
        self.assertEqual((self.tmp / "outside.txt").read_text(), "keep\n")

    def test_manifest_cannot_delete_repo_owned_files(self):
        write(self.tmp / "outside.txt", "keep\n")
        rooted = self.tmp / "rooted"
        write(rooted / "scripts/check", custom_check, 0o755)
        write(rooted / ".agents/skills/verify-demo/SKILL.md", "# repo-owned\n")
        write(rooted / ".claude/skills/quote/SKILL.md", "# custom quote\n")
        for entry in (
            "../outside.txt", f"{self.tmp}/outside.txt", ".agents/skills/../../scripts/check", "scripts/check", "AGENTS.md",
            "CLAUDE.md", ".github/pull_request_template.md", ".github/workflows/check.yml", "src/app.ts",
            ".agents/skills/verify-demo/SKILL.md", ".agents/skills/./verify-demo/SKILL.md", ".agents/skills//verify-demo/SKILL.md",
            ".agents/skills/work/", ".claude/skills/verify-demo", ".claude/skills/quote/SKILL.md",
        ):
            write(rooted / ".eng-playbook-manifest", entry + "\n")
            refused(["--update"], rooted, entry)
        self.assertEqual((self.tmp / "outside.txt").read_text(), "keep\n")

    def test_symlinks_cannot_redirect_install_outside_scope(self):
        for link, to in [
            (".agents", "../../shared"), (".agents/skills", "../../../shared"), (".agents/skills/work", "../../../../shared"),
            (".claude", "../../shared"), (".claude/skills", "../../../shared"), ("scripts", "../../shared"),
            ("AGENTS.md", "../../AGENTS.md"), ("CLAUDE.md", "../../missing.md"), (".eng-playbook-manifest", "../../missing"),
        ]:
            repo = self.tmp / ("link-" + link.replace("/", "-"))
            write(repo / "AGENTS.md", "# Root\n")
            (repo / "shared").mkdir()
            (repo / "apps/web" / link).parent.mkdir(parents=True)
            (repo / "apps/web" / link).symlink_to(to)
            refused(["--link-claude", "--subdir", "apps/web"], repo, f"  {link} -> {repo}")

    def test_linked_kit_file_cannot_overwrite_custom_skill(self):
        leaf = self.tmp / "leaf"
        write(leaf / ".claude/skills/work/SKILL.md", "# custom work\n")
        (leaf / ".agents/skills/work").mkdir(parents=True)
        (leaf / ".agents/skills/work/SKILL.md").symlink_to("../../../.claude/skills/work/SKILL.md")
        for flags in ([], ["--link-claude"]):
            refused(flags, leaf, ".agents/skills/work/SKILL.md")

    def test_subdir_symlink_cannot_leave_target_repo(self):
        outside = self.tmp / "outside"
        outside.mkdir()
        aliased = self.tmp / "aliased"
        (aliased / "apps").mkdir(parents=True)
        (aliased / "apps/root").symlink_to("..")
        (aliased / "apps/away").symlink_to(outside)
        for subdir in ("apps/root", "apps/away"):
            refused(["--subdir", subdir], aliased, "not below the target repository")

    def test_default_install_allows_unused_claude_symlink_and_in_scope_file_links(self):
        shared = self.tmp / "shared-claude"
        (shared / ".claude").mkdir(parents=True)
        (shared / ".claude/skills").symlink_to("../.agents/skills")
        write(shared / "AGENTS.md", "# Guide\n")
        (shared / "CLAUDE.md").symlink_to("AGENTS.md")
        run([installer, str(shared)], shared)
        self.assertEqual(os.readlink(shared / "CLAUDE.md"), "AGENTS.md")
        refused(["--link-claude"], shared, ".claude/skills")

    def test_invalid_arguments_fail_before_writing(self):
        (self.tmp / "green").mkdir()
        empty = self.tmp / "empty"
        (empty / "apps/web").mkdir(parents=True)
        for args in (["--unknown"], *(["--subdir", value] for value in (
            "", ".", "./", "/", "//", "/apps/web", str(empty / "apps/web"), "..", "../green", "apps/..", "apps/../apps/web",
            "apps//web", "apps/./web", "apps/web\n", "missing",
        ))):
            refused(args, empty)
        run([installer, "--subdir", "./apps/web/", str(empty)], empty)
        self.assertTrue((empty / "apps/web/AGENTS.md").is_file() and not (empty / "AGENTS.md").exists())

if __name__ == "__main__":
    unittest.main()
