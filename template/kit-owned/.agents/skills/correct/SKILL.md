---
name: correct
description: "Turn repeated mistakes in this repo into permanent guardrails (Rule of Two). Climbs the 4-rung ladder: architecture, types/lint/ratchet, behavioral test, then AGENTS.md Rule Table last. Use when corrected on a repeat mistake or auditing git history for recurring bug classes."
---
<!-- managed by eng-playbook, edit upstream -->

# Correct (Rule of Two)

When the same mistake or PR review comment happens twice, change the repo so the next contributor (human or agent) cannot repeat it.

Assume every contributor sees only the files they opened, copies the nearest example, and takes the shortest path that compiles. Design the repo so a change that looks right locally is right for the whole repo.

## 1. Find the mistake classes

Read recent commits, reverts, PR review comments, `AGENTS.md`, and comments explaining workarounds. Group mistakes into classes. A class counts once it has happened twice (or when explicitly named by a reviewer).

## 2. Fix at the highest rung that holds

1. **Architecture or data model:** Give each piece of state one owner and each task one supported way. Hide internals so the wrong import fails. Replace hand-synced lists with one source of truth. Delete old ways and dead code.
2. **Types, lint, or ratchet:** Make illegal states fail to compile. If bad code still compiles, add a lint rule or an entry in `ratchet.baseline` (checked by `./scripts/ratchet.sh`) whose error message names the exact file, type, or function to use instead. For brownfield repos where the bad pattern already exists, record today's count as the ceiling so CI fails only when a PR adds new occurrences.
3. **Behavioral test:** Write a test that passes the Two-Edit Test (fails if observable behavior breaks; stays green if only internals change). Rewrite or delete brittle mock tests.
4. **Prose rule in `AGENTS.md` (last resort):** Only for genuine judgment calls. Nothing fails when someone skips prose.

Human review is not on this ladder. Asking reviewers to catch the same mistake repeatedly is the failure this skill fixes.

## 3. Prove and lock it in

- Fix the highest-impact classes in small, separate commits.
- **Prove each new check fails on a real past mistake** before keeping it.
- Wire the rule into `./scripts/check`. Verify the same rule in CI when configured. Identify local-only checks explicitly.
- Inline exceptions must sit on the offending line with a reason, an expiry date, and a human approver:
  `ratchet-ignore: <rule_id> | <reason> | expires:YYYY-MM-DD | approved-by:@handle`

## 4. Update the Rule Table

Maintain the Rule Table in `AGENTS.md` (`Rule | Enforced by`). When corrected:
- Fix the mistake and add the rule.
- If the rule already exists in `AGENTS.md` with no automated enforcement, that is a repeat: upgrade it to rung 1, 2, or 3 in the same change.
- Delete a prose rule once architecture or types make the mistake impossible.

## Reply

List each mistake class with: evidence (`file:line` or commit SHA), the rung chosen, proof that the new check caught a real failure, and why a higher rung did not fit.
