---
name: refactoring
description: "Restructure code with zero behavior change: pin the existing contract first, subtract dead code before reshaping, move in small green steps, and prove observable output is unchanged."
---
<!-- managed by eng-playbook, edit upstream -->

# Refactoring

The structure changes; the observable behavior does not. If cleanup reveals a real bug or missing feature, split it out and ship the structural change first against the pinned contract.

## Steps

1. **Pin the behavior contract first:** Trace the affected subsystem and record current behavior (characterization test, saved fixture output, or `verify-*` baseline) before moving code.
2. **Subtract before you add:** Delete dead code, collapse single-caller wrappers, drop redundant internal validators, and remove unused abstractions first. Never keep speculative "might be useful later" code.
3. **Move in small green steps:** Keep `./scripts/check` green after each step. When reshaping an internal API, migrate every caller and delete the old API in the same wave. Spot-check renames in strings, configs, and docs.
4. **Prove zero behavior change:** Re-run the pinned contract check and `./scripts/check` against the real artifact (not just "it compiles").
5. **Confirm lower reader load:** A new reader should be able to answer *"where does X come from?"* and *"what can change X?"* in under 30 seconds. If the diff added layers without removing branches or invalid states, revert it.

Finish with the `opening-a-pr` skill when ready to ship.
