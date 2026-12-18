# eng-playbook

A lightweight, tool-agnostic SDLC starter kit for engineering teams. Works identically across Claude Code, Codex, Antigravity, Cursor, and hand-written code with zero plugin installs.

**Core principle:** Commit deterministic enforcement first (one local/CI check command backed by your own linters, types, and tests), route daily work through one central skill (`work`), and prove changes on the real artifact.

---

## Add to Any Repo in 10 Minutes (Greenfield or Brownfield)

**Option A (Recommended, agent-assisted):** Open any agent inside your target repo and say:
> *"Read `/path/to/eng-playbook/BOOTSTRAP.md` and set up this repo."*

It inspects your stack and history, asks a few setup choices (CI, starter guardrails), runs `init-repo.sh`, wires `./scripts/check`, fills in `AGENTS.md`, and proves `./scripts/check` passes.

**Option B (Manual CLI):**
```bash
# Single-app repo (safe on brownfield repos)
./scripts/init-repo.sh /path/to/your-repo

# Single app inside a monorepo (root files and other apps stay untouched)
./scripts/init-repo.sh --subdir apps/web-app /path/to/monorepo

# Pull kit updates later without touching repo-owned files
./scripts/init-repo.sh --update /path/to/your-repo
./scripts/init-repo.sh --update --subdir apps/web-app /path/to/monorepo
```

| Option | What it does |
| :--- | :--- |
| `--update` | Refreshes kit-owned files and the managed `AGENTS.md` block, and prunes kit files that no longer ship. Without it, the installer stops before changing anything if it would have to remove such files. |
| `--subdir <relpath>` | Installs everything inside one monorepo app. Pass it again on `--update`. |
| `--link-claude` | Symlinks each kit skill from `.claude/skills/` to `.agents/skills/` so Claude Code lists it as a native `/skill`. Custom skills already there are kept, and `--update` preserves the links. For macOS and Linux (Windows needs git symlink support). |

The installer never creates or changes CI workflows, with one exception: updating a v0.2.x root install removes the kit-managed `pr-lint.yml`. If running Option B manually, finish in your target repo by:
1. Wiring your lint, typecheck, test, and build commands in `./scripts/check`. It fails until you do.
2. Filling in the 1-line summary and Commands in `AGENTS.md`.
3. Running `./scripts/check` locally, then calling it from your CI when you are ready.

### Upgrading from v0.2.x

The ratchet, PR lint, and JS/TS check scripts no longer ship, so `--update` removes them. Before updating:
1. Remove the `./scripts/ratchet.sh` call from your `scripts/check`. The update stops without changing anything until you do. Move rules you still need into your native linter.
2. With `--subdir`, delete any root `.github/workflows/pr-lint-<app>.yml` yourself and drop its line from the app's `.eng-playbook-manifest`. Updates never delete files outside the app.
3. If you used `--skills-dir` with a folder other than `.agents/skills` or `.claude/skills`, delete the old kit skills there and drop their lines from the manifest. The update lists them.

After updating, delete what is left over: `ratchet.baseline`, `.eng-playbook-version`, `.eng-playbook-revision`, `.eng-playbook-pr-sections`, and `.eng-playbook-js-checks.json`. `CODEOWNERS` and `check*.yml` workflows are yours to keep or edit.

### Starter guardrails

The kit ships no linter of its own. During bootstrap the agent compares this list with what your repo already enforces, then configures only the gaps you choose, in your existing tools (ESLint, Biome, Ruff, mypy, `tsconfig.json`, `go vet`, etc.):

- Strict typechecking
- No disabled or focused tests
- No unreasoned lint or type suppressions
- No unused imports, locals, or dead code
- Non-mutating lint and format check in `./scripts/check`

On brownfield repos it counts current violations first and recommends rules that are clean today, or your linter's own baseline for the rest.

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
| **5. Review & Ship** | Small, ordered commits, comment/slop cleanup, blast-radius check on high-risk seams, short PR briefing, human approval on gate files. | `work` -> `opening-a-pr.md` |
| **6. Compound (Rule of Two)** | Any mistake or review comment seen **twice** becomes a permanent guardrail (architecture -> types/lint -> behavioral test -> Rule Table). | `correct`, `maintain-*-verification-skill` |

---

## What Counts as Verification Proof

For a bug fix, a focused regression test can show the failure in Git history. Commit the failing test first and the fix immediately after it in the same PR. Include the failing and passing output from the same reproduction, even when there's no test to commit.

For a behavior-preserving refactor, keep the pinned behavior checks and `./scripts/check` green after every step. Before merging any PR, verify that `./scripts/check` and all required CI checks pass on the final PR head.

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
| **Kit-owned** | `.agents/skills/work/` (with `playbooks/`), `.agents/skills/{correct,create-*,maintain-*}`, opted-in `.claude/skills/<kit-skill>` links, marked block in `AGENTS.md` | Safely updated and stale kit files pruned; tracked via `.eng-playbook-manifest` |
| **Repo-owned** | `AGENTS.md` body & Rule Table, `CLAUDE.md`, `scripts/check`, `.github/pull_request_template.md` (not created with `--subdir`), generated `.agents/skills/verify-*/`, custom `.claude/skills/*` | Created once on init if missing; **never overwritten** |

---

## Cross-Harness Discovery Canary Test

After running `init-repo.sh` on a repo, verify discovery in each AI tool your team uses by asking in a fresh session:

> *"What is this repo's check command, and which playbook inside `work` do you follow for a bug fix?"*

Expected answer: `./scripts/check` and `.agents/skills/work/playbooks/bug-fix.md`.
- **Claude Code:** Reads `CLAUDE.md` (`@AGENTS.md` import, safe on macOS, Linux, and Windows).
- **Codex:** Reads `AGENTS.md` and auto-discovers `.agents/skills/*/SKILL.md`.
- **Cursor / Antigravity:** Reads `AGENTS.md` and follows `.agents/skills/work/SKILL.md`.

---

## Working on This Kit

Run `./scripts/check` before opening a PR. It tests the installer and the [install evals](evals/README.md), and CI runs the same command. Install the eval dependencies once with `cd evals && npm ci --ignore-scripts`. Linting also needs `ruff` and `shellcheck`, or `uv` to fetch them.

---

## Rollout Order (Start With 1 Brownfield Repo)

1. **Week 1 (Enforcement):** Run `init-repo.sh` on one active repo, wire `./scripts/check` locally and in CI, and enable the 1 to 2 native lint or type rules that would have caught recent PR pain.
2. **Week 2 (Live Proof):** Run `create-verification-skill` once on that repo so agents can verify changes end to end.
3. **Week 3 (Compounding):** Review the Rule Table in retro, run `correct` on any recurring review comments, and roll out to the next repos once the first pilot feels smooth.
