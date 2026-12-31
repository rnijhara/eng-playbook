# Bootstrap a Repository with `eng-playbook`

One-time setup guide for an AI agent onboarding a **single-app repo** or a **monorepo app** (greenfield or brownfield). This file stays in `eng-playbook` and is never copied into target repos.

## How to run

Open any agent session inside the target repo and say:
> *"Read `/path/to/eng-playbook/BOOTSTRAP.md` and set up this repo."*
(For a single app inside a monorepo: *"Read `/path/to/eng-playbook/BOOTSTRAP.md` and set up `apps/<app-name>` in this monorepo."*)

---

## Step 1: Inspect the repo first (do not quiz the human on things the repo answers)

Read the repo before asking a single question:
1. **Single-app vs. monorepo:** Check for `apps/`, workspaces in `package.json` / `turbo.json`, etc. If your team owns the whole repo, install at the root and keep app rules in each app's `AGENTS.md`. If other teams own the rest, use `--subdir <path>` so their apps are never touched.
2. **Existing agent setup, docs & CI:** Read root/app `AGENTS.md`, `CLAUDE.md`, `README.md`, `.claude/skills/`, `.cursor/rules/`, `.agents/skills/`, and `.github/workflows/`. Extract any non-obvious constraints already documented in the repo (toolchain pins, feature flags, read-only external stores, deploy caveats).
3. **Build/test scripts & history:** Read `package.json` / `pyproject.toml` / `go.mod` / `Makefile` and the last ~50 commits (`git log --oneline -50 -- <scope>`). Watch for mutating scripts (such as `lint` running `eslint --fix`) and repeat fix patterns.
4. **Native linters & typecheckers:** Read the configs the repo already has (ESLint, Biome, Ruff, mypy, `tsconfig.json`, `go vet`, etc.). For each starter guardrail in Step 2, note whether it is enforced, missing, or not applicable to the stack. Where one is missing, count today's violations with the repo's own tools, without changing files.

## Step 2: Ask only fast, factual setup choices

Do **not** ask open-ended questions like *"what mistakes keep repeating?"* or *"what gotchas exist?"* (the agent mines those from the repo and proposes a concrete draft to confirm in Step 4).

Ask only for choices the user has yet to make, and wait for the answers before changing the repo.
1. **CI setup:** Which do you want right now?
   - **Local only for now** (run `./scripts/check` locally and leave CI untouched)
   - **Hook into existing CI** (add `./scripts/check` as a step in the existing workflow)
   - **Add a workflow** (tailored to the repo's real stack and toolchain pins)
2. **Starter guardrails (native tooling only):** Show one short checklist of what is already enforced, what is missing, and today's violation count for each missing item:
   - Strict typechecking
   - No disabled or focused tests (`.skip`, `.only`, `xit`, `pytest.mark.skip` without a reason)
   - No unreasoned lint or type suppressions (`@ts-ignore`, `eslint-disable`, `# noqa`)
   - No unused imports, locals, or dead code
   - No committed secrets (use the repo's or Git host's own scanner)
   - Non-mutating lint and format check in `./scripts/check`

   Ask once: *"Which missing guardrails should I enable? Choose all, name a subset, or choose none."* On brownfield repos, never recommend a rule that would dump a wall of existing errors. Recommend rules that are clean today, or the linter's own baseline or suppression file for the rest.
3. **`--link-claude` (only if relevant):** Ask only when the team uses Claude Code on macOS or Linux and wants the kit skills to appear as native `/skill` commands. It symlinks them into `.claude/skills` and keeps custom skills already there.
4. **Greenfield with no code yet only:** What stack/language and primary surface (web UI, API, CLI, infra)?

## Step 3: Install kit files deterministically

Run `init-repo.sh` from `eng-playbook` (never copy or hand-write kit-owned files). It does not create or change CI workflows:

```bash
# Single-app repo:
/path/to/eng-playbook/scripts/init-repo.sh .

# Single app inside a monorepo (root files and other apps stay untouched):
/path/to/eng-playbook/scripts/init-repo.sh --subdir apps/<app-name> .
```

Add `--link-claude` only if the user chose it.

If it stops because an earlier kit version left files that no longer ship, show the user the list and rerun with `--update` only if they agree to the removal.

## Step 4A: Brownfield repo (existing code & history)

1. **Wire `./<scope>scripts/check`:** Run the repo's real non-mutating lint, format check, typecheck, test, and build commands. If `package.json`'s `lint` script mutates files (`--fix`), call the read-only form in `scripts/check` and flag it as a follow-up. If the repo already has a `scripts/check`, keep its commands.
2. **Configure only the chosen guardrails** in the repo's own linter/typechecker config. Leave declined ones off, and do not rewrite existing code to satisfy a new rule without asking.
3. **Draft a lean `<scope>AGENTS.md` (<40 lines, zero folder map):**
   - 1-line summary of what the app does and its stack.
   - Real non-obvious commands (zero `<fill in>` placeholders).
   - **Rule Table** naming each active guardrail and the native rule or config that enforces it, plus `./scripts/check`.
   - **Non-Obvious Gotchas** (2 to 4 bullets max, extracted from code/README/git history; delete the section if empty). Never include a discoverable folder map or restate `package.json`.
   - Keep existing guidance. Add `@AGENTS.md` to any existing `CLAUDE.md` that does not import it.
4. **Quick human review:** Show the drafted `AGENTS.md` and guardrail config in one short message and ask if anything should be added, removed, or tweaked.

## Step 4B: Greenfield repo (brand new)

1. **Establish clean boundaries from Commit #1:** Keep pure domain logic and core types separate from routes, UI, and framework/IO adapters.
2. **Configure the chosen guardrails** in the stack's native linter and typechecker. With zero legacy debt, ban bad patterns outright.
3. **Wire `./<scope>scripts/check`:** Connect the lint, typecheck, test, and build commands. The installed file fails until you replace its placeholder.
4. **Write a lean `<scope>AGENTS.md` (<40 lines, zero folder map):** 1-line summary, Commands, and a Rule Table pointing to the real native enforcers plus `./scripts/check`. Remove `## Non-Obvious Gotchas` if empty.
5. **Quick human review:** Same as Step 4A.

## Step 5: Finalize and prove it works (both paths)

1. Wire CI only if chosen in Step 2. For **local only**, leave `.github/workflows/` untouched. For **existing CI**, add `./<scope>scripts/check` to the existing job after its toolchain and dependency setup. For a **new workflow**, match the repo's toolchain/runtime pins and install dependencies before the check.
2. If the repo already uses `CODEOWNERS`, mention in one line that it can also protect `scripts/check` and `AGENTS.md`. Do not edit it.
3. Confirm no `<fill in>` or `TODO` stubs remain in `AGENTS.md` or `scripts/check`, and no temporary setup files were left behind.
4. **Run `./<scope>scripts/check`** locally and prove it exits `0`. Fix any wiring error before handing off. For each guardrail you enabled, confirm a deliberate violation fails the check, then revert it. If the Git host scans for secrets, confirm it's switched on instead.
5. **In a repo with several projects,** see whether `./<scope>scripts/check` silently skips a project that has no typecheck or test script. If it does, tell the user which ones and offer to make the check fail for new ones.

## Step 6: Optional live verification offer

If the app already boots locally and has no `verify-*/` skill yet, offer once:
> *"Want me to run `create-verification-skill` now so agents can drive the app and prove changes end to end?"*

If no (or if greenfield with no runnable slice yet), stop and summarize what was set up, the exact `scripts/check` output, and what to commit next.
