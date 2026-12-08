<!-- managed by eng-playbook, edit upstream -->

# Playbook: Refactoring

The structure changes; observable behavior does not. If cleanup reveals a real bug or missing feature, split it out and ship the structural change first against the pinned contract.

## Steps

1. **Pin the behavior contract first:** Trace the affected subsystem and record current behavior (characterization test, saved fixture output, or `verify-*` baseline) before moving code. If the area has no coverage, write the pin before touching structure. Typecheck and lint are not a pin.
2. **Subtract before you add:** Delete dead code, collapse single-caller wrappers, drop redundant internal validators, and remove unused abstractions first. Boring code stays when the shape is already clear and local; the reshape must delete branches or invalid states, not add indirection. Never keep speculative "might be useful later" code.
3. **Build the lever for repetitive sweeps:** If the refactor touches many similar sites, do 1 unit by hand, then write a small rerunnable script or codemod and prove it on that unit instead of hand-editing dozens of files.
4. **Move in small green steps:** Keep `./scripts/check` green after each step. When reshaping an internal API, migrate every caller and delete the old API in the same wave. Spot-check renames in strings, configs, and docs.
5. **Prove zero behavior change:** Re-run the pinned contract check and `./scripts/check` against the real artifact (not just "it compiles").
6. **Confirm lower reader load (30-second test):** A new reader should be able to answer *"where does X come from?"* and *"what can change X?"* in under 30 seconds. If the diff added layers without removing branches or invalid states, revert it.

Finish with `playbooks/opening-a-pr.md`.
