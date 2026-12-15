# eng-playbook

A lightweight, tool-agnostic SDLC starter kit for engineering teams. Works identically across Claude Code, Codex, Antigravity, Cursor, and hand-written code with zero plugin installs.

**Core principle:** Commit deterministic enforcement first (CI parity, ratchets, PR checks, `CODEOWNERS`), route daily work through one central skill (`work`), and prove changes on the real artifact.

---

## Add to Any Repo in 10 Minutes (Greenfield or Brownfield)

**Option A (Recommended, agent-assisted):** Open any agent inside your target repo and say:
> *"Read `/path/to/eng-playbook/BOOTSTRAP.md` and set up this repo."*

It runs `init-repo.sh` deterministically, then inspects your stack/history (or scaffolds greenfield foundations), wires `./scripts/check`, fills in `AGENTS.md` and `CODEOWNERS`, and proves `./scripts/check` passes.

**Option B (Manual CLI):**
```bash
# Single-app repo (safe on brownfield repos; zero GitHub Actions added by default)
./scripts/init-repo.sh /path/to/your-repo

# Single app inside a monorepo (isolated pilot; zero impact on other apps)
./scripts/init-repo.sh --subdir apps/web-app /path/to/monorepo

# Opt in to GitHub Actions workflows only when desired (avoid extra runner minutes if you already have CI)
./scripts/init-repo.sh --with-ci --with-pr-lint /path/to/your-repo
./scripts/init-repo.sh --subdir apps/web-app --with-ci --with-pr-lint --pr-sections "What Changed,Test Evidence" /path/to/monorepo

# Pull kit updates later without touching repo-owned files
./scripts/init-repo.sh --update /path/to/your-repo
./scripts/init-repo.sh --update --subdir apps/web-app /path/to/monorepo

./scripts/init-repo.sh --verify --subdir apps/web-app /path/to/monorepo
```

`--verify` compares the installation with this checkout without changing the target. It checks the managed files and AGENTS block, required file presence, executable checks, version and source revision. A clean Git checkout records its commit. An archive or modified kit records a content hash. Run the project's `scripts/check` separately to verify behaviour.

Updates retain the skills location, PR headings and opted-in PR lint workflow. Set `--pr-sections` once to configure the installed linter, even when using local checks only. Explicit `--sections` or `PR_LINT_SECTIONS` override these defaults.

Optional flags: `--with-ci` (creates repo-owned `check.yml` / `check-<app>.yml`), `--with-pr-lint` (creates kit-owned `pr-lint.yml` / `pr-lint-<app>.yml`), `--pr-sections "<A>,<B>"`, and `--skills-dir <relpath>`.

If running Option B manually, finish in your target repo by:
1. Filling in `./scripts/check` with your lint, typecheck, test, and build commands.
2. Replacing `@org/eng-leads` in `.github/CODEOWNERS` with your real team handles (or remove if skipping for now).
3. Filling in the 1-line summary and Commands in `AGENTS.md`.
4. Running `./scripts/check` locally and opening your first PR.

---

## How Engineers Use It Day to Day

Engineers only need to remember **one** skill: **`/work`** (and even if they forget, `AGENTS.md` automatically points every agent to `.agents/skills/work/SKILL.md` for non-trivial work).

`work` holds the team's core engineering principles and automatically routes work to the right playbook under `.agents/skills/work/playbooks/`:

| Stage | How it works | Skill / Playbook |
| :--- | :--- | :--- |
| **1. Intake** | Tickets state the **goal + pass/fail done check** in plain words (use a `decision` issue label for cross-PR architectural choices). | GitHub Issues / Linear |
| **2. Understand** | Read-only trace of runtime behavior and git/PR history before touching unfamiliar code. | `work` -> `playbooks/investigation.md` |
| **3. Build** | Enforces repro-first bug fixes, data-shape-first features, and contract-pinned refactors. | `work` -> `bug-fix.md`, `feature.md`, `refactoring.md` |
| **4. Verify** | Single local/CI command (`./scripts/check`) + live app verification (`verify-<app>`) + opt-in formal verification (`verify-<property>`) for the scariest ~5%. | `scripts/check`, `create-verification-skill`, `create-formal-verification-skill` |
| **5. Review & Ship** | Small green commits, comment/slop cleanup, blast-radius check on high-risk seams, short PR briefing with optional CI checks for required sections, human approval on gate files. | `work` -> `opening-a-pr.md`, `pr-lint.yml`, `CODEOWNERS` |
| **6. Compound (Rule of Two)** | Any mistake or review comment seen **twice** becomes a permanent guardrail (architecture -> types/lint/ratchet -> behavioral test -> Rule Table). | `correct`, `scripts/ratchet.sh`, `maintain-*-verification-skill` |

---

## What Counts as Verification Proof

Use this bar when filling in `## Verification` on every PR:

| Surface | Acceptable proof | Not acceptable |
| :--- | :--- | :--- |
| **Web UI** | Live flow run + screenshot/video (or visual diff) | "Looks good locally" |
| **Backend / API** | Real HTTP request/response + stored DB readback | "Unit tests pass" |
| **CLI / Script** | Real command invocation + stdout/exit code on a fixture | "It compiles" |
| **Infra / CDK** | `synth` + `diff` + template/policy assertions + smoke check | "Template generated" |
| **Performance** | Alternating before/after runs with median, range, and named limiter | Single warm run |

---

## Kit-Owned vs. Repo-Owned Files

| Ownership | Files | Behavior on `--update` |
| :--- | :--- | :--- |
| **Kit-owned** | `.agents/skills/work/` (with `playbooks/`), `.agents/skills/{correct,create-*,maintain-*}`, `scripts/ratchet.sh`, `scripts/pr-lint.py`, opted-in `pr-lint*.yml`, marked block in `AGENTS.md` | Safely updated and stale kit files pruned; tracked via `.eng-playbook-version`, `.eng-playbook-revision`, `.eng-playbook-manifest` and `.eng-playbook-pr-sections` |
| **Repo-owned** | `AGENTS.md` body & Rule Table, `CLAUDE.md`, `scripts/check`, `ratchet.baseline`, opted-in `check*.yml`, `.github/pull_request_template.md`, `.github/CODEOWNERS`, generated `.agents/skills/verify-*/` | Created once on init; **never overwritten** |

---

## Cross-Harness Discovery Canary Test

After running `init-repo.sh` on a repo, verify discovery in each AI tool your team uses by asking in a fresh session:

> *"What is this repo's check command, and which playbook inside `work` do you follow for a bug fix?"*

Expected answer: `./scripts/check` and `.agents/skills/work/playbooks/bug-fix.md`.
- **Claude Code:** Reads `CLAUDE.md` (`@AGENTS.md` import, safe on macOS, Linux, and Windows).
- **Codex:** Reads `AGENTS.md` and auto-discovers `.agents/skills/*/SKILL.md`.
- **Cursor / Antigravity:** Reads `AGENTS.md` and follows `.agents/skills/work/SKILL.md`.

---

## Rollout Order (Start With 1 Brownfield Repo)

1. **Week 1 (Enforcement):** Run `init-repo.sh` on one active repo, wire `./scripts/check`, enable `check.yml` + `pr-lint.yml` + `CODEOWNERS`, and add your first 1 to 2 `ratchet.baseline` rules from recent PR pain.
2. **Week 2 (Live Proof):** Run `create-verification-skill` once on that repo so agents can verify changes end to end.
3. **Week 3 (Compounding):** Review the Rule Table in retro, run `correct` on any recurring review comments, and roll out to the next repos once the first pilot feels smooth.
