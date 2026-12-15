# Bootstrap a Repository with `eng-playbook`

One-time setup guide for an AI agent onboarding a **single-app repo** or a **monorepo app** (greenfield or brownfield). This file stays in `eng-playbook` and is never copied into target repos.

## How to run

Open any agent session inside the target repo and say:
> *"Read `/path/to/eng-playbook/BOOTSTRAP.md` and set up this repo."*
(For a single app inside a monorepo: *"Read `/path/to/eng-playbook/BOOTSTRAP.md` and set up `apps/<app-name>` in this monorepo."*)

---

## Step 1: Inspect the repo first (do not quiz the human on things the repo answers)

Read the repo before asking a single question:
1. **Single-app vs. monorepo:** Check for `apps/`, workspaces in `package.json` / `turbo.json`, etc. When onboarding one app inside a shared monorepo, **always use `--subdir <path>`** so other apps are never impacted.
2. **Existing PR template & commitlint:** Read `.github/pull_request_template.md` and `.commitlintrc*` if present. Note exact rationale/evidence heading names (e.g., `What Changed,Test Evidence`).
3. **Existing agent setup, docs & CI:** Read root/app `AGENTS.md`, `CLAUDE.md`, `README.md`, `.claude/skills/`, `.cursor/rules/`, `.agents/skills/`, and `.github/workflows/`. Extract any non-obvious constraints already documented in the repo (toolchain pins, feature flags, read-only external stores, deploy caveats).
4. **Build/test scripts & history:** Read `package.json` / `pyproject.toml` / `go.mod` / `Makefile` and the last ~50 commits (`git log --oneline -50 -- <scope>`). Watch for mutating scripts (such as `lint` running `eslint --fix`) and repeat fix patterns.
5. **JS/TS only.** Inspect the selected app’s source, test framework, lint rules and CI for existing enforcement. From the Git repository root, run the survey. For a monorepo, replace the final `.` with the selected app directory, such as `apps/web`.

   ```bash
   node /path/to/eng-playbook/template/kit-owned/scripts/js-checks/run.cjs --scan .
   ```

   The first run uses npm to cache a pinned TypeScript parser outside the target. The survey leaves the target unchanged. Report unavailable or incomplete scans as unknown. For an empty project, confirm the stack before the survey. With no Git repository, explain the prerequisite before offering Git-based checks.

## Step 2: Ask only fast, factual setup choices

Do **not** ask open-ended questions like *"what mistakes keep repeating?"* or *"what gotchas exist?"* (the agent mines those from the repo and proposes a concrete draft to confirm in Step 4).

Ask only for choices the user has yet to make.
1. **CI setup:** Which do you want right now?
   - **Local only for now** (run `./scripts/check` locally; skip CI changes and wire CI later)
   - **Hook into existing CI** (add `./scripts/check` as a step in the existing workflow)
   - **Add new opt-in GitHub Actions workflows** (`--with-ci` and/or `--with-pr-lint`)
2. **`CODEOWNERS`:** What GitHub team/maintainer handle should own gate files (or skip for now)?
3. **Only if `.claude/skills/` already exists:** Keep kit skills isolated in `<subdir>/.agents/skills` or install into `.claude/skills`?
4. **Greenfield with no code yet only:** What stack/language and primary surface (web UI, API, CLI, infra)?
5. **JS/TS projects only.** Show one row per rule (`no-new-comments`, `no-new-suppressions`, `no-disabled-tests`) with current matches, existing coverage and a recommendation. Explain that the checks flag additions relative to the Git base. Avoid duplicating active gates. Ask once, separately from CI, “Which checks should I enable? Choose all, name a subset or choose none.” Enable only the explicit selection. Skip this question on updates that preserve an existing selection.

## Step 3: Install kit files deterministically

Run `init-repo.sh` from `eng-playbook` with the matching flags (never copy or hand-write kit-owned files). GitHub Actions workflows are **not** installed by default:

```bash
# Single-app repo (local-only / zero new Actions by default):
/path/to/eng-playbook/scripts/init-repo.sh .

# Single app inside a monorepo (isolated; zero new Actions by default):
/path/to/eng-playbook/scripts/init-repo.sh --subdir apps/<app-name> .
```

Pass `--pr-sections "<A>,<B>"` for custom required headings in local and CI checks. Add `--with-ci` and/or `--with-pr-lint` only for the requested workflows. Add `--skills-dir .claude/skills` if chosen. Pass `--skip-codeowners` when the user skips ownership.

For JS/TS, pass `--js-checks all` or the exact comma-separated subset, such as `--js-checks no-new-suppressions,no-disabled-tests`. Omit the flag to skip activation. Verify that the `rules` array in the scoped, repository-owned `.eng-playbook-js-checks.json` matches the selection when enabled. Plain `--update` preserves it.

## Step 4A: Brownfield repo (existing code & history)

1. **Wire `./<scope>scripts/check`:** Run `./scripts/ratchet.sh` plus the real non-mutating lint, format check, typecheck, test, and build commands. If `package.json`'s `lint` script mutates files (`--fix`), call the read-only form in `scripts/check` and flag it as a follow-up.
2. **Draft a lean `<scope>AGENTS.md` (<40 lines, zero folder map):**
   - 1-line summary of what the app does and its stack.
   - Real non-obvious commands (zero `<fill in>` placeholders).
   - **Rule Table** listing active checks and where they run, including selected JS/TS rules.
   - **Non-Obvious Gotchas** (2 to 4 bullets max, extracted from code/README/git history; delete the section if empty). Never include a discoverable folder map or restate `package.json`.
   - Reconcile any existing `CLAUDE.md` that does not import `@AGENTS.md`.
3. **Propose initial ratchets (concrete draft, not a quiz):** From your Step 1 scan of git history and source, propose 1 to 3 high-signal `ratchet.baseline` rules with today's exact counts (or 0 if none stand out). Skip rules the user already selected or declined.
4. **Quick human review:** Show the drafted `AGENTS.md` and proposed ratchets (if any) in one short message and ask if anything should be added, removed, or tweaked.

## Step 4B: Greenfield repo (brand new)

1. **Establish clean boundaries from Commit #1:** Keep pure domain logic and core types separate from routes, UI, and framework/IO adapters. Turn on strict typechecking and linting right away.
2. **Wire `./<scope>scripts/check`:** Connect `./scripts/ratchet.sh` + strict lint, typecheck, test, and build commands.
3. **Keep `ratchet.baseline` empty:** New repos have zero legacy debt; ban bad patterns outright with types and lints.
4. **Write a lean `<scope>AGENTS.md` (<40 lines, zero folder map):** 1-line summary, Commands, Rule Table, and remove `## Non-Obvious Gotchas` if empty.

## Step 5: Finalize and prove it works (both paths)

1. Wire CI only if chosen in Step 2 (if **local only**, leave `.github/workflows/` untouched; if **hook into existing CI**, add `./<scope>scripts/check` to the existing job; if **new Actions**, ensure the repo's toolchain/runtime pins match existing workflows).
2. Update `.github/CODEOWNERS` if a handle was provided (in `--subdir` mode, add only the app-scoped lines without changing other teams' ownership).
3. Confirm no `<fill in>` or `TODO` stubs remain in `AGENTS.md` or `scripts/check`.
4. **Run `./<scope>scripts/check`** locally and prove it exits `0`. Fix any wiring error before handing off.
5. **Commit messages (opt-in only):** Agents already default to Conventional Commits (`type(scope): subject`) unless `.commitlintrc*` specifies another format. Only add commit-message enforcement (`commitlint` / `commit-msg` hook) if the repo explicitly opts in.
6. Run `init-repo.sh --verify` with the same target and scope. Confirm no temporary setup files were left behind.
7. **When JS/TS checks are enabled**, confirm the scoped `scripts/check` actually invokes the managed `scripts/ratchet.sh`. Include the settings and check files in the agreed ownership scope. Provide Node 20+, npm and full Git history locally and in any chosen check workflow. Supply `JS_CHECKS_BASE` in CI using the PR base or the previous push SHA. On GitHub PRs a fetched `GITHUB_BASE_REF` also works. In a disposable copy, confirm each selected rule rejects a new violation for the right reason and accepts a valid change alongside unchanged legacy findings. Record what ran locally and in CI separately.

## Step 6: Optional live verification offer

If the app already boots locally and has no `verify-*/` skill yet, offer once:
> *"Want me to run `create-verification-skill` now so agents can drive the app and prove changes end to end?"*

If no (or if greenfield with no runnable slice yet), stop and summarize what was set up, the exact `scripts/check` output, and what to commit next.
