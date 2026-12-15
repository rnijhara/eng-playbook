<!-- managed by eng-playbook, edit upstream -->

# Playbook: Feature

Get the data shape and boundaries right before writing logic, and verify both the new behavior and what must remain unchanged.

## Steps

1. **Find the closest existing workflow.** Trace its callers, types and boundaries. For UI work, reuse the closest screen’s components, layout and interactions. If it cannot run, inspect its source. For a first screen, follow the requested outcomes and any available design system. Redesign only at the user’s explicit direction.
2. **Design the shape and boundaries first:**
   - **Consumer first (internal UIs & shared APIs):** Design from the caller's side before implementing. For a shared API or package, sketch how a colleague imports and uses it first (clean signatures, actionable errors). For an internal UI, handle real states (loading, empty, error, user feedback) instead of shipping a happy-path-only screen.
   - **Rethink internals when needed.** If the existing model forces special cases, design the simplest model that supports both workflows. Preserve user-facing conventions outside the requested change.
   - **Model the domain:** Encode rules in types or data structures (discriminated unions, state machines, tables) instead of scattered conditionals and synced booleans.
   - **Boundary discipline:** Validate external inputs once at system boundaries; trust internal types inside. Keep business logic pure and framework shells thin.
   - **Idempotency & concurrency:** For jobs, retries, webhooks, or migrations, derive steps from current state vs. goal so re-runs converge safely. Separate per-actor state before reaching for locks (*"we need a lock"* is a smell to check first).
   - **Prototype unresolved choices.** When existing conventions leave a question open, compare small throwaway variants against the requested outcome.
3. **Scope multi-PR work before coding:** If the change spans more than one reviewable PR, write a short plan listing each PR in landing order, dependencies, and per-PR verification proof, then pause for approval before implementing.
4. **Implement cleanly:**
   - Make the smallest clean change that meets the goal.
   - When replacing an internal API, migrate every caller and delete the legacy API in the same wave (no unused compatibility shims or parallel old/new paths).
   - Write behavioral tests covering observable outputs and boundary errors (Two-Edit Test).
5. **Prove it works.** Run `./scripts/check` and exercise the new and unchanged paths on the real artifact (CLI output, API/DB readback or `verify-*`). Compare rendered screens at matching states and viewport sizes. With no reference, check the first screen against the requested outcomes. Fix unintended differences. If a live comparison is blocked, report what remains unverified and why.

Finish with `playbooks/opening-a-pr.md`.
