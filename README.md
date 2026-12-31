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

# One app in a monorepo that other teams share (root files and other apps stay untouched)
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

The installer never creates or changes CI workflows. If running Option B manually, finish in your target repo by:
1. Wiring your lint, typecheck, test, and build commands in `./scripts/check`. It fails until you do.
2. Filling in the 1-line summary and Commands in `AGENTS.md`.
3. Running `./scripts/check` locally, then calling it from your CI when you are ready.

### Starter guardrails

The kit ships no linter of its own. During bootstrap the agent compares this list with what your repo already enforces, then configures only the gaps you choose, in your existing tools (ESLint, Biome, Ruff, mypy, `tsconfig.json`, `go vet`, etc.):

- Strict typechecking
- No disabled or focused tests
- No unreasoned lint or type suppressions
- No unused imports, locals, or dead code
- No committed secrets
- Non-mutating lint and format check in `./scripts/check`

On brownfield repos it counts current violations first and recommends rules that are clean today, or your linter's own baseline for the rest.

---

## How Engineers Use It Day to Day

Engineers only need to remember **one** skill: **`/work`** (and even if they forget, `AGENTS.md` automatically points every agent to `.agents/skills/work/SKILL.md` for non-trivial work).

`work` picks the route:

| Task | What happens |
| :--- | :--- |
| **Simple** (a question, a typo, an obvious small change) | The agent answers or does it directly. No playbook. |
| **Real work** (a bug, feature or refactor) | It follows a playbook. One agent builds it. Another reviews it, tries to break it and writes the proof. |
| **Large** (more than one PR) | It lists the PRs in order and waits for a yes before coding. |

The builder and the checker can be different tools or models. Without subagents, a fresh session does the check.

What else is there:

| Need | Skill / Playbook |
| :--- | :--- |
| Understand code before touching it | `work` -> `investigation.md` |
| Settle a choice by trying it | `work` -> `prototype.md` |
| Open a small PR with real proof | `work` -> `opening-a-pr.md` |
| Check the live app | `create-verification-skill`, `maintain-verification-skill` |
| Prove the riskiest rules (about 5% of code) | `create-formal-verification-skill`, `maintain-formal-verification-skill` |
| Stop a mistake that happened twice | `correct` |

---

## What Counts as Proof

Every PR has a small table: what the change should do, what happened and the proof. An agent that didn't write the code fills it in from its own runs, and a person decides whether to merge. The format is in [`opening-a-pr.md`](template/kit-owned/.agents/skills/work/playbooks/opening-a-pr.md#3-prove-it).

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
