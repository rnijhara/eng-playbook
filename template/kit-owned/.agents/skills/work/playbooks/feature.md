<!-- managed by eng-playbook, edit upstream -->

# Playbook: Feature

Get the data shape and boundaries right before writing logic, and verify both the new behavior and what must remain unchanged.

## Steps

1. **Trace the affected subsystem:** Read existing callers, core types, and boundaries before proposing edits.
2. **Design the shape and boundaries first:**
   - **Consumer first (internal UIs & shared APIs):** Design from the caller's side before implementing. For a shared API or package, sketch how a colleague imports and uses it first (clean signatures, actionable errors). For an internal UI, handle real states (loading, empty, error, user feedback) instead of shipping a happy-path-only screen.
   - **Redesign from first principles:** If the new requirement clashes with an old design, ask *"if we built this from scratch with this requirement, what would it look like?"* instead of bolting on extra flags or special cases.
   - **Model the domain:** Encode rules in types or data structures (discriminated unions, state machines, tables) instead of scattered conditionals and synced booleans.
   - **Boundary discipline:** Validate external inputs once at system boundaries; trust internal types inside. Keep business logic pure and framework shells thin.
   - **Idempotency & concurrency:** For jobs, retries, webhooks, or migrations, derive steps from current state vs. goal so re-runs converge safely. Separate per-actor state before reaching for locks (*"we need a lock"* is a smell to check first).
   - **Prototype uncertain forks:** If a layout, interaction, or algorithm choice is unclear, test 2 quick throwaway variants instead of debating in prose.
3. **Scope multi-PR work before coding:** If the change spans more than one reviewable PR, write a short plan listing each PR in landing order, dependencies, and per-PR verification proof, then pause for approval before implementing.
4. **Implement cleanly:**
   - Make the smallest clean change that meets the goal.
   - When replacing an internal API, migrate every caller and delete the legacy API in the same wave (no unused compatibility shims or parallel old/new paths).
   - Write behavioral tests covering observable outputs and boundary errors (Two-Edit Test).
5. **Prove it works:** Run `./scripts/check` and verify the feature live on the real artifact (CLI output, API/DB readback, or `.agents/skills/verify-*/`). Verify both the new path and unchanged paths.

Finish with `playbooks/opening-a-pr.md`.
