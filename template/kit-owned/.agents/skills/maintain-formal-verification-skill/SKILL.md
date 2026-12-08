---
name: maintain-formal-verification-skill
description: "Keep a repo's formal verification skill aligned with code changes since its pinned sync commit: diffs covered files, updates models from code, re-proves the check catches a scratch bug, and separates verification drift from real code bugs."
---
<!-- managed by eng-playbook, edit upstream -->

# Maintain a Formal Verification Skill

A formal check proves a property of what it describes. If product code changes without updating the check, a green run can silently verify code that no longer exists. This skill brings `.agents/skills/verify-<property>/` back into sync after merges and refactors.

## Outcomes (pick one per check)

- **in sync:** No change since `sync commit` alters modeled behavior, and the check passes.
- **updated:** Code changed, the verification now matches current code, and the check passes.
- **bug:** The verification accurately describes current code, and current code violates the property. (A check can be both `updated` and `bug`.)
- **blocked:** Could not resync or run the check. State the exact reason.

## Edit scope (hard rule)

Edit **only** the verification artifacts (models, harnesses, property files, and `.agents/skills/verify-<property>/`). **Never edit product code unless asked**, and never weaken a property or model to force a pass.

## Steps

1. **Locate the checks:** Find project-local formal verification skills under `.agents/skills/verify-*/`. Read the covered files/functions, property, bounds, run command, and `sync commit`. If none exists, stop and point to `create-formal-verification-skill`.
2. **Run as-is:** Run each check once before editing anything and record the baseline result. Do not classify failures yet.
3. **Diff covered code since `sync commit`:** Inspect every commit touching covered files, renamed/moved functions, or new code mutating guarded state. Classify each change:
   - **No effect:** Formatting, comments, or unmodeled paths (verify against the model, not just commit messages).
   - **Model drift:** Step atomicity changed, a branch/guard moved, or a new path writes guarded state.
   - **Intended promise change:** Evidence in tests, docs, or commit/PR explicitly states the guarantee changed.
   - **Potential bug:** Behavior changed with no evidence that the promise was meant to change.
4. **Update from code, not from results:** Update the model/harness and Mermaid statechart to match current code (preserving 1:1 indivisible steps and `file:line` citations). Change a property only for an evidenced intentional promise change, recording old wording, new wording, and evidence.
5. **Rerun and verify:**
   - **If passing:** Inject a deliberate scratch break in the real code (remove a guard or reorder a step), prove the updated check still catches it, then revert the scratch break.
   - **If failing:** Replay the counterexample step by step against real code. If a step is impossible in code, fix the modeling error. If every step is real, report it as a **bug** with the introducing commit SHA, plain-English counterexample steps, and one-sentence harm.
6. **Advance `sync commit`:** Update covered paths, bounds, assumptions, and `sync commit` to the checked HEAD (never advance `sync commit` for a `blocked` check). Re-run the skill instructions once to confirm they work cold.

## Report

For each check, report: outcome, commits inspected, what changed in the verification and why, rerun + scratch-bug proof result, any real bugs found (counterexample + harm + introducing commit), and what remains outside scope. Ship verification updates in their own PR separate from product fixes.
