<!-- managed by eng-playbook, edit upstream -->

# Playbook: Refactoring

The structure changes; observable behavior does not. If cleanup reveals a real bug or missing feature, split it out and ship the structural change first against the pinned contract.

## Steps

1. **Pin the behavior contract first.** Trace the affected subsystem and capture current behavior with a characterization test, fixture output or `verify-*` baseline before moving code. For UI work, include the rendered states and interactions the refactor could affect.
2. **Subtract before you add:** Delete dead code, collapse single-caller wrappers, drop redundant internal validators, and remove unused abstractions first. Boring code stays when the shape is already clear and local; the reshape must delete branches or invalid states, not add indirection. Never keep speculative "might be useful later" code.
3. **Build the lever for repetitive sweeps:** If the refactor touches many similar sites, do 1 unit by hand, then write a small rerunnable script or codemod and prove it on that unit instead of hand-editing dozens of files.
4. **Move in small green steps:** Keep `./scripts/check` green after each step. When reshaping an internal API, migrate every caller and delete the old API in the same wave. Spot-check renames in strings, configs, and docs.
5. **Prove zero behavior change.** Re-run the pinned checks and `./scripts/check` against the real artifact. For UI work, compare before and after visually with the same data, states and viewport sizes. Treat unintended differences as regressions.
6. **Confirm lower reader load (30-second test):** A new reader should be able to answer *"where does X come from?"* and *"what can change X?"* in under 30 seconds. If the diff added layers without removing branches or invalid states, revert it.

Finish with `playbooks/opening-a-pr.md`.
