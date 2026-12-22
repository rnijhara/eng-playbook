<!-- managed by eng-playbook, edit upstream -->

# Playbook: Bug Fix

Be scientific. Every shipped line must trace to observed runtime evidence. Belt-and-suspenders that "might help" is a hypothesis, not a fix, and does not ship. When evidence refutes a hypothesis, revert what it motivated.

## Steps

1. **Reproduce first:** Reproduce the failure on the real surface (failing test, CLI command, API request, or the project’s verification skill) before editing production code. Record the exact failing output.
2. **Find the root cause:** Trace backward to the first place the system made a wrong decision or entered an illegal state.
   - Ask whether the state that triggered the symptom is legitimate. If it should never exist, adding a null check or retry where it crashed hides the bug. Fix what produced the bad state.
   - **Attack the premise:** If two fixes sharing one assumption fail, stop. Write down the shared assumption in one sentence and test it directly before trying a third fix.
3. **Lock down a behavioral check:**
   - If there is a cheap local test path, write the smallest failing test first and confirm it fails for the intended reason. The test must pass the **Two-Edit Test**: fails if observable behavior breaks, stays green if internals change.
   - Prefer no new unit test over a brittle mock-heavy test. If a unit test requires heavy fake scaffolding, use a real executable command or `verify-*` check instead.
4. **Fix the fault and sibling sites:** Land the smallest production fix that resolves the root cause. For retries, webhooks, jobs, or writes, check **idempotency** (*"what if this runs twice or crashes halfway?"*). Check whether the same fault exists elsewhere in the repo.
5. **Re-verify on the same surface.** Re-run the original repro where it failed, then run `./scripts/check`. An inconclusive result or a check on a different surface leaves the bug unverified. Include the repro steps and the actual failing and passing output in your report.
6. **Show the regression in Git history.** When you have a focused regression test, commit the failing test first and follow it immediately with the fix in the same PR.
7. **Check for repeats:** If this bug class has happened twice, run `../../correct/SKILL.md` so types, lint, or a behavioral test block it permanently.

Finish with `playbooks/opening-a-pr.md`.
