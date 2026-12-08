# Repository Guide

## Commands

- Full check (local/CI parity): `./scripts/check`
- Dev server / run locally: `<fill in command>`

## Folder Map

- `<src/core/>`: pure domain logic and types
- `<src/app/>`: entry points, routes, and framework adapters

## Rule Table (Repo-Owned)

Keep this table short. Move repeated prose rules into architecture, types, lints, or `ratchet.baseline`, then record what enforces each rule here.

| Rule | Enforced by |
| :--- | :--- |
| No increase in legacy anti-patterns | `./scripts/ratchet.sh` + `ratchet.baseline` |
| PR descriptions include real `Why` and `Verification` | `.github/workflows/pr-lint.yml` |

<!-- eng-playbook:start -->
## Engineering Playbook (Managed Block)

Do not edit between these markers manually; update via `eng-playbook/scripts/init-repo.sh --update`.

### Core Judgment Calls

- **Prove it on the real artifact:** Never declare done off "it compiles" or "tests pass." Run `./scripts/check` and verify real behavior (live command, API/DB readback, or `.agents/skills/verify-*/`).
- **Autonomy boundary:** Proceed on reversible edits without blocking. Always pause before force-pushing shared branches, deleting production data, deploying, or sending external messages.
- **Rule of Two:** If you are corrected on a mistake that has happened before (or already sits unenforced in the Rule Table), run `.agents/skills/correct/SKILL.md` to fix it structurally.

### Task Skills (`.agents/skills/`)

Read the matching `SKILL.md` before starting:

| Task | Skill |
| :--- | :--- |
| Read-only code or history question | `.agents/skills/investigation/SKILL.md` |
| Fixing a bug | `.agents/skills/bug-fix/SKILL.md` |
| Building a feature | `.agents/skills/feature/SKILL.md` |
| Refactoring (zero behavior change) | `.agents/skills/refactoring/SKILL.md` |
| Preparing and opening a PR | `.agents/skills/opening-a-pr/SKILL.md` |
| Turning a repeat mistake into a guardrail | `.agents/skills/correct/SKILL.md` |
| Creating or auditing live app verification | `.agents/skills/create-verification-skill/SKILL.md` / `maintain-verification-skill/SKILL.md` |
| Creating or auditing formal verification (critical ~5%) | `.agents/skills/create-formal-verification-skill/SKILL.md` / `maintain-formal-verification-skill/SKILL.md` |
<!-- eng-playbook:end -->
