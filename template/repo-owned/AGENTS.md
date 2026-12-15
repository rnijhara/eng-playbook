# Repository Guide

<1-line summary of what this repo/app does and its primary language/stack>

## Commands

- Full check: `./scripts/check`
- Dev / run locally: `<fill in non-obvious dev command, or remove if obvious>`

## Rule Table (Repo-Owned)

Keep this table short. Move repeated prose rules into architecture, types, lints, or `ratchet.baseline`, then record what enforces each rule here. Delete a row once architecture or types make the mistake impossible.

| Rule | Enforced by |
| :--- | :--- |
| No increase in legacy anti-patterns | `./scripts/ratchet.sh` + `ratchet.baseline` |
| Local verification and opted-in CI | `./scripts/check` |

## Non-Obvious Gotchas

<!-- Optional: 2 to 4 genuine constraints or traps that ls and package.json cannot show (delete this section if none). -->

<!-- eng-playbook:start -->
## Workflow (Managed Block)

Do not edit between these markers manually; update via `eng-playbook/scripts/init-repo.sh --update`.

- **Default workflow:** For any non-trivial task (investigation, bug fix, feature, refactor, or PR), read `.agents/skills/work/SKILL.md` first and follow the matching playbook under `.agents/skills/work/playbooks/`. Skip for trivial 1-line questions or typo fixes.
- **Explicit maintenance skills:**
  - Repeat mistake or recurring review comment (Rule of Two): `.agents/skills/correct/SKILL.md`
  - Live app verification (create / maintain): `.agents/skills/create-verification-skill/SKILL.md` / `.agents/skills/maintain-verification-skill/SKILL.md`
  - Formal verification for critical ~5% (create / maintain): `.agents/skills/create-formal-verification-skill/SKILL.md` / `.agents/skills/maintain-formal-verification-skill/SKILL.md`
<!-- eng-playbook:end -->
