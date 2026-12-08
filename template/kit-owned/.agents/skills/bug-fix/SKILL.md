---
name: bug-fix
description: "Reproduce a defect first, trace it to its root cause, write a focused behavioral regression check, fix the underlying fault (not a symptom guard), and verify on the real artifact."
---
<!-- managed by eng-playbook, edit upstream -->

# Bug Fix

Every shipped line must trace to observed runtime evidence. Speculative guards that "might help" hide bugs instead of fixing them.

## Steps

1. **Reproduce first:** Reproduce the failure on the real surface (failing test, CLI command, API request, or project `verify-*` skill) before editing production code. Record the exact failing output.
2. **Find the root cause:** Trace backward to the first place the system made a wrong decision or entered an illegal state.
   - Ask whether the state that triggered the symptom is legitimate. If it should never exist, adding a null check or retry where it crashed hides the bug. Fix what produced the bad state.
   - If two fixes sharing one assumption fail, stop. Write down the shared assumption in one sentence and test it directly before trying a third fix.
3. **Lock down a behavioral check:**
   - If there is a cheap local test path, write the smallest failing test first and confirm it fails for the intended reason. The test must pass the **Two-Edit Test**: it fails if observable behavior breaks, and stays green if internals change.
   - Prefer no new unit test over a brittle mock-heavy test. If a unit test requires heavy fake scaffolding, use a real executable command or `verify-*` check instead.
4. **Fix the fault and sibling sites:** Land the smallest production fix that resolves the root cause, and check whether the exact same fault exists elsewhere in the repo.
5. **Re-verify:** Re-run the failing check/repro to confirm it now passes, then run `./scripts/check`.
6. **Check for repeats:** If this bug class has happened twice, run the `correct` skill so CI or types block it permanently.

Finish with the `opening-a-pr` skill when ready to ship.
