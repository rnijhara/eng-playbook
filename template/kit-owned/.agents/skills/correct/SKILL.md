---
name: correct
description: "Turn repeated mistakes in this repo into permanent guardrails (Rule of Two). Climbs the 4-rung ladder: architecture, types/lint/ratchet, behavioral test, then AGENTS.md Rule Table last. Use when corrected on a repeat mistake or auditing git history for recurring bug classes."
---
<!-- managed by eng-playbook, edit upstream -->

# Correct (Rule of Two)

When the same mistake or PR review comment happens twice, change the repo so the next contributor (human or agent) cannot repeat it.

## 1. Find the mistake classes

Read recent commits, reverts, PR review comments, `AGENTS.md`, and comments explaining workarounds. Group mistakes by cause. Act when a mistake repeats or a reviewer explicitly flags it.

Trace the first wrong decision. Which example, default or API made it easy? Check what the contributor actually used and label guesses. Fix misleading examples at the source when in scope.

## 2. Fix at the highest rung that holds

1. **Architecture or data model:** Give each piece of state one owner and each task one supported way. Hide internals so the wrong import fails. Replace hand-synced lists with one source of truth. Delete old ways and dead code.
2. **Types, lint, or ratchet:** Make illegal states fail to compile. If bad code still compiles, add a lint rule or an entry in `ratchet.baseline` (checked by `./scripts/ratchet.sh`) whose error message names the exact file, type, or function to use instead. Use a count ceiling to limit total violations. If every new occurrence is forbidden, check additions even when another violation is removed.
3. **Behavioral test:** Write a test that passes the Two-Edit Test (fails if observable behavior breaks; stays green if only internals change). Rewrite or delete brittle mock tests.
4. **Prose rule in `AGENTS.md` (last resort):** Only for genuine judgment calls. Nothing fails when someone skips prose.

Justify [gate changes](../work/playbooks/opening-a-pr.md#5-reviewer-checklist-what-humans-check), including Rule Table edits, and obtain explicit approval from a human owner.

## 3. Prove and lock it in

- Fix the highest-impact classes in small, separate commits.
- **Replay a real past mistake.** Confirm the check fails for the intended reason, then passes on the fix and a similar legitimate case.
- Wire the rule into `./scripts/check`. Verify the same rule in CI when configured. Identify local-only checks explicitly.
- Inline exceptions must sit on the offending line with a reason, an expiry date, and a human approver:
  `ratchet-ignore: <rule_id> | <reason> | expires:YYYY-MM-DD | approved-by:@handle`

## 4. Review existing guidance

Maintain the Rule Table in `AGENTS.md` (`Rule | Enforced by`). When corrected:
- Record the rule and where it is enforced. Update an existing entry before adding one.
- Treat a missed rule already in `AGENTS.md` as a repeat. Upgrade it to rung 1, 2 or 3 where feasible.
- Remove redundant advice once a verified safeguard covers it. Delete a row once architecture or types make the mistake impossible. Keep enforcement references current for remaining rules.

When guidance accumulates or conflicts, try the same representative tasks in isolated runs with and without one optional instruction. Keep checks and success criteria fixed. Compare outcomes and corrections needed. Prune only consistently ineffective or obsolete advice within your authority. Keep safety and approval requirements intact.

## Reply

For each cause, cite the evidence (`file:line` or commit SHA), explain why a stronger rung would not fit and report the failing and passing cases. Justify any guidance removed.
