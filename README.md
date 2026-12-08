# eng-playbook

A lightweight, tool-agnostic SDLC starter kit for engineering teams. Works identically across Claude Code, Codex, Antigravity, Cursor, and hand-written code with zero plugin installs.

**Core principle:** Commit deterministic enforcement first (CI parity, ratchets, PR checks, `CODEOWNERS`), keep prose short, and prove changes on the real artifact.

---

## Add to Any Repo in 10 Minutes

```bash
# First-time setup (safe on brownfield repos; merges into existing AGENTS.md)
./scripts/init-repo.sh /path/to/your-repo

# Later, pull kit updates without touching repo-owned files
./scripts/init-repo.sh --update /path/to/your-repo
```

Then in your target repo:
1. Fill in `./scripts/check` with your lint, typecheck, test, and build commands.
2. Replace `@org/eng-leads` in `.github/CODEOWNERS` with your real team handles.
3. Fill in the Commands & Folder Map at the top of `AGENTS.md`.
4. Run `./scripts/check` locally and open your first PR.

---

## The 6-Stage SDLC

| Stage | How it works | Artifact / Skill |
| :--- | :--- | :--- |
| **1. Intake** | Tickets state the **goal + pass/fail done check** in plain words (use a `decision` issue label for cross-PR architectural choices). | GitHub Issues / Linear |
| **2. Understand** | Read-only trace of runtime behavior and git/PR history before touching unfamiliar code. | `.agents/skills/investigation/SKILL.md` |
| **3. Build** | Enforce repro-first bug fixes, data-shape-first features, and contract-pinned refactors. | `bug-fix`, `feature`, `refactoring` |
| **4. Verify** | Single local/CI command (`./scripts/check`) + live app verification (`verify-<app>`) + opt-in formal verification (`verify-<property>`) for the scariest ~5%. | `scripts/check`, `create-verification-skill`, `create-formal-verification-skill` |
| **5. Review & Ship** | Small green commits, comment/slop cleanup, blast-radius check on high-risk seams, <40-line PR briefing enforced by CI, human approval on gate files. | `opening-a-pr`, `pr-lint.yml`, `CODEOWNERS` |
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
| **Kit-owned** | `.agents/skills/{correct,investigation,bug-fix,feature,refactoring,opening-a-pr,create-*,maintain-*}`, `scripts/ratchet.sh`, `scripts/pr-lint.py`, `.github/workflows/{check,pr-lint}.yml`, marked block in `AGENTS.md` | Safely overwritten; version tracked in `.eng-playbook-version` |
| **Repo-owned** | `AGENTS.md` body & Rule Table, `CLAUDE.md`, `scripts/check`, `ratchet.baseline`, `.github/pull_request_template.md`, `.github/CODEOWNERS`, generated `.agents/skills/verify-*/` | Created once on init; **never overwritten** |

---

## Cross-Harness Discovery Canary Test

After running `init-repo.sh` on a repo, verify discovery in each AI tool your team uses by asking in a fresh session:

> *"What is this repo's check command, and which skill file do you read before fixing a bug?"*

Expected answer: `./scripts/check` and `.agents/skills/bug-fix/SKILL.md`.
- **Claude Code:** Reads `CLAUDE.md` (`@AGENTS.md` import, safe on macOS, Linux, and Windows).
- **Codex:** Reads `AGENTS.md` and auto-discovers `.agents/skills/*/SKILL.md`.
- **Cursor / Antigravity:** Reads `AGENTS.md` and follows the `.agents/skills/` router table. If a harness requires skills in its own folder, verify with the canary test above before announcing team-wide.

---

## Rollout Order (Start With 1 Brownfield Repo)

1. **Week 1 (Enforcement):** Run `init-repo.sh` on one active repo, wire `./scripts/check`, enable `check.yml` + `pr-lint.yml` + `CODEOWNERS`, and add your first 1 to 2 `ratchet.baseline` rules from recent PR pain.
2. **Week 2 (Live Proof):** Run `create-verification-skill` once on that repo so agents can verify changes end to end.
3. **Week 3 (Compounding):** Review the Rule Table in retro, run `correct` on any recurring review comments, and roll out to the next repos once the first pilot feels smooth.

See [NOTICE](NOTICE) for MIT attribution to Lauren Tan (`pstack`).
