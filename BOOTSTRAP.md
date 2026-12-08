# Bootstrap a Repository with `eng-playbook`

One-time setup guide for an AI agent onboarding a **single-app repo** or a **monorepo app** (greenfield or brownfield). This file stays in `eng-playbook` and is never copied into target repos.

## How to run

Open any agent session inside the target repo and say:
> *"Read `/path/to/eng-playbook/BOOTSTRAP.md` and set up this repo."*
(For a single app inside a monorepo: *"Read `/path/to/eng-playbook/BOOTSTRAP.md` and set up `apps/<app-name>` in this monorepo."*)

---

## Step 1: Inspect before running anything

Check:
1. **Single-app vs. monorepo:** Does the repo have multiple apps under `apps/` or workspaces in `package.json` / `turbo.json`? If you are setting up one app inside a shared monorepo, **always use `--subdir <path>`** so other apps are never impacted.
2. **Existing PR template & commitlint:** Read `.github/pull_request_template.md` and `.commitlintrc*` if present. Note the exact rationale and evidence heading names (for example, `What Changed,Test Evidence`) so `pr-lint` enforces the org's existing headings instead of breaking other teams' PRs.
3. **Existing agent setup & CI:** Check root `AGENTS.md`, `CLAUDE.md`, `.claude/skills/`, `.cursor/rules/`, `.agents/skills/`, and `.github/workflows/` (note toolchain pins such as Node/npm/Python versions required by CI).
4. **Target app config & history:** Read the app's `package.json` / `pyproject.toml` / `go.mod` / `Makefile` and the last ~50 commits (`git log --oneline -50 -- <scope>`). Watch for mutating scripts (such as `lint` running `eslint --fix` instead of a read-only check).

Ask the human **only** what the repo cannot answer (at most 2 to 3 quick questions):
- What GitHub team or maintainer handle should own gate files in `CODEOWNERS`?
- Do you want to opt into dedicated GitHub Actions workflows (`--with-ci` / `--with-pr-lint`), or call `./scripts/check` from your existing CI pipeline (recommended when CI already exists to avoid extra runner costs)?
- If the repo already has `.claude/skills/`, should kit skills live inside `<subdir>/.agents/skills` (isolated pilot) or root `.claude/skills` (shared across the repo)?
- For greenfield repos with no code yet: what stack/language and primary surface (web UI, API, CLI, infra)?

## Step 2: Install kit files deterministically

Run `init-repo.sh` from `eng-playbook` with the matching flags (never copy or hand-write kit-owned files). GitHub Actions workflows are **not** installed by default:

```bash
# Single-app repo (zero new GitHub Actions added by default):
/path/to/eng-playbook/scripts/init-repo.sh .

# Single app inside a monorepo (zero blast radius on other apps, zero new Actions by default):
/path/to/eng-playbook/scripts/init-repo.sh \
  --subdir apps/<app-name> \
  .
```

Opt-in flags (use only if the human approved runner cost / dedicated workflows):
- `--with-ci` (creates repo-owned `check.yml` or path-filtered `check-<app>.yml`)
- `--with-pr-lint --pr-sections "<RationaleHeading>,<EvidenceHeading>"` (creates kit-owned `pr-lint.yml` or path-filtered `pr-lint-<app>.yml`)
- `--skills-dir .claude/skills` (if sharing an existing `.claude/skills/` directory)

## Step 3A: Brownfield repo (existing code & history)

1. **Wire `./<scope>scripts/check`:** Run `./scripts/ratchet.sh` plus the real non-mutating lint, format check, typecheck, test, and build commands. If `package.json`'s `lint` script mutates files (`--fix`), call the read-only form (without `--fix`) inside `scripts/check` and flag it as a follow-up cleanup.
2. **Check CI toolchain parity:** If existing `.github/workflows/` pin a specific runtime or package manager (for example, `npm@11` on Node 22 or `uv` / `mise`), ensure the generated `check*.yml` workflow installs or pins that exact toolchain before running `scripts/check`.
3. **Tailor `<scope>AGENTS.md`:**
   - Fill in real Commands and a crisp 3 to 6 line Folder Map (zero `<fill in>` placeholders left).
   - Preserve genuine domain knowledge from any existing `AGENTS.md`/`CLAUDE.md`, remove prose rules already enforced by CI/lints, and record enforced checks in the **Rule Table** (`Rule | Enforced by`).
   - Reconcile any existing `CLAUDE.md` that does not import `@AGENTS.md` so the two never drift.
4. **Seed initial ratchets (optional, high ROI):** Scan the last 50 commits and existing source for 1 to 3 clear repeat pain patterns (`any`, `eslint-disable`, legacy API calls). Propose them with today's exact count in `<scope>ratchet.baseline` and add matching rows to the Rule Table. Confirm with the user before adding noisy rules.

## Step 3B: Greenfield repo (brand new)

1. **Establish clean boundaries from Commit #1:** Keep pure domain logic and core types separate from routes, UI, and framework/IO adapters. Turn on strict typechecking and linting right away.
2. **Wire `./<scope>scripts/check`:** Connect `./scripts/ratchet.sh` + strict lint, typecheck, test, and build commands so local and CI checks match from the first PR.
3. **Keep `ratchet.baseline` empty:** New repos have zero legacy debt; ban bad patterns outright with types and lints.
4. **Tailor `<scope>AGENTS.md`:** Fill in Commands, Folder Map, and Rule Table with zero `<fill in>` placeholders.

## Step 4: Finalize and prove it works (both paths)

1. Update `.github/CODEOWNERS` with the real handle(s) (in monorepo `--subdir` mode, add only the app-scoped lines printed by `init-repo.sh` without changing other teams' ownership).
2. Confirm no `<fill in>` or `TODO` stubs remain in `AGENTS.md`, `scripts/check`, or `CODEOWNERS`.
3. **Run `./<scope>scripts/check`** locally and confirm it exits `0`. Fix any wiring error before handing off.
4. Confirm `.eng-playbook-version` and `.eng-playbook-manifest` exist in `<scope>` and no temporary setup files were left behind.
5. **Commit messages (opt-in only):** Agents already default to Conventional Commits (`type(scope): subject`) unless `.commitlintrc*` specifies another format. Only add commit-message enforcement (`commitlint` / `commit-msg` hook) if the repo explicitly opts in (for automated changelogs, semantic releases, or org ticket tracking).

## Step 5: Optional live verification offer

If the app already boots locally and has no `verify-*/` skill yet, offer once:
> *"Want me to run `create-verification-skill` now so agents can drive the app and prove changes end to end?"*

If no (or if greenfield with no runnable slice yet), stop and summarize what was set up, the exact `scripts/check` output, and the next PR to open.
