---
name: feature
description: "Design and build new behavior cleanly: settle core data shapes and boundaries first, plan multi-PR work before coding, delete legacy paths in the same wave, and verify on the real app."
---
<!-- managed by eng-playbook, edit upstream -->

# Feature

Get the data shape and boundaries right before writing logic, and verify both the new behavior and what must remain unchanged.

## Steps

1. **Trace the affected subsystem:** Read existing callers, core types, and boundaries before proposing edits.
2. **Name the data shape and boundaries first:**
   - Encode rules in types or data structures (discriminated unions, state machines, tables) instead of scattered conditionals and synced booleans.
   - Validate external inputs once at system boundaries; trust internal types inside.
   - Keep business logic pure and framework shells thin.
   - If a layout, interaction, or algorithm fork is uncertain, test 2 quick throwaway options instead of debating in prose.
3. **Scope multi-PR work before coding:** If the change spans more than one reviewable PR, write a short plan listing each PR in landing order, its dependencies, and its per-PR verification proof, then pause for approval before implementing.
4. **Implement cleanly:**
   - Make the smallest clean change that meets the goal.
   - When replacing an internal API, migrate every caller and delete the legacy API in the same wave (no unused compatibility shims or parallel old/new paths).
   - Write behavioral tests covering observable outputs and boundary errors (Two-Edit Test).
5. **Prove it works:** Run `./scripts/check` and prove the feature live on the real artifact (real CLI output, API/DB readback, or the repo's `verify-*` skill). Verify both the new path and unchanged paths.

Finish with the `opening-a-pr` skill when ready to ship.
