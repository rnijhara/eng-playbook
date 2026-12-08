# Bootstrap a Repository with `eng-playbook`

One-time setup guide for an AI agent onboarding a **new (greenfield)** or **existing (brownfield)** repository. This file stays in `eng-playbook` and is never copied into target repos.

## How to run

Open any agent session inside the target repo and say:
> *"Read `/path/to/eng-playbook/BOOTSTRAP.md` and set up this repo."*

---

## Step 1: Install kit files deterministically

Run the installer script from `eng-playbook` against the target repo root:

```bash
/path/to/eng-playbook/scripts/init-repo.sh .
```

Never copy or rewrite kit-owned files (`ratchet.sh`, `pr-lint.py`, CI workflows, `.agents/skills/`) by hand.

## Step 2: Classify the repo and inspect

Check `git log --oneline -50`, root config files (`package.json`, `pyproject.toml`, `go.mod`, `Makefile`, `Cargo.toml`), existing `.github/workflows/`, and existing `AGENTS.md` / `CLAUDE.md`.

Ask the human **only** what the repo cannot answer (at most 2 to 3 quick questions):
- What GitHub team or maintainer handle should own gate files in `.github/CODEOWNERS`?
- For greenfield repos with no code yet: what stack/language and primary surface (web UI, API, CLI, infra)?

## Step 3A: Brownfield repo (existing code & history)

1. **Wire `./scripts/check`:** Inspect existing package scripts, Makefiles, and CI workflows so `./scripts/check` runs `./scripts/ratchet.sh` plus the repo's real lint, typecheck, test, and build checks across every package.
2. **Tailor `AGENTS.md`:**
   - Fill in real Commands and a crisp 3 to 6 line Folder Map (zero `<fill in>` placeholders left).
   - If the repo already had a `CLAUDE.md` or long `AGENTS.md`, preserve genuine domain knowledge, remove prose rules that are already enforced by lints/CI, and list enforced rules in the **Rule Table** (`Rule | Enforced by`).
   - If an existing `CLAUDE.md` does not import `@AGENTS.md`, reconcile it with the user so both files never drift.
3. **Seed initial ratchets (optional, high ROI):** Scan the last 50 commits and existing code for 1 to 3 clear repeat pain patterns (e.g., `any`, `eslint-disable`, unsafe framework escape hatches, legacy API calls). Propose them with today's exact count as ceilings in `ratchet.baseline` and add matching rows to the Rule Table. Confirm with the user before committing noisy rules.

## Step 3B: Greenfield repo (brand new)

1. **Establish clean boundaries from Commit #1:** Keep pure domain logic and core types separate from routes, UI, and framework/IO adapters. Turn on strict typechecking and linting right away.
2. **Wire `./scripts/check`:** Connect `./scripts/ratchet.sh` + strict lint, typecheck, test, and build commands so local and CI checks match from the first PR.
3. **Keep `ratchet.baseline` empty:** New repos have zero legacy debt; ban bad patterns outright with types and lints instead of ratcheting.
4. **Tailor `AGENTS.md`:** Fill in Commands, the clean Folder Map, and the Rule Table with what CI enforces today (zero `<fill in>` placeholders).

## Step 4: Finalize and prove it works (both paths)

1. Replace `@org/eng-leads` in `.github/CODEOWNERS` with the team's real handle(s).
2. Confirm no `<fill in>` or `TODO` stubs remain in `AGENTS.md`, `scripts/check`, or `.github/CODEOWNERS`.
3. **Run `./scripts/check`** locally and prove it exits `0`. Fix any wiring error before handing off.
4. Confirm `.eng-playbook-version` and `.eng-playbook-manifest` exist at the repo root and no temporary setup files were left behind.

## Step 5: Optional live verification offer

If the app already boots locally and has no `.agents/skills/verify-*/` skill yet, offer once:
> *"Want me to run `.agents/skills/create-verification-skill/SKILL.md` now so agents can drive the app and prove changes end to end?"*

If no (or if greenfield with no runnable slice yet), stop and summarize what was set up, the exact `./scripts/check` output, and the next PR to open.
