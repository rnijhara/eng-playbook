---
name: create-formal-verification-skill
description: "Generate a repo-owned formal verification skill (.agents/skills/verify-<property>/) for high-risk concurrency, retries, locks, state machines, or invariants that normal tests rarely reach. Proves the check fails on a deliberate scratch bug, renders a Mermaid statechart, and pins a sync commit."
---
<!-- managed by eng-playbook, edit upstream -->

# Create a Formal Verification Skill

Normal tests check cases someone thought to write. Formal verification checks every case within a stated scope (every event ordering in a model, generated inputs against real code, or an unbounded proof). Use this for the critical ~5% of a repo where bugs are costly and tests rarely hit the failure path.

## 1. Pick the target from the code

If the user named a subsystem or bug, start there. Otherwise inspect the repo for the strongest target (not the easiest):
- Status lifecycles, locks, leases, or distributed state machines
- Concurrency, retries, webhooks, multi-tab/multi-device sync, idempotency
- Auth/permission boundaries, billing, tenant isolation, or custom parsers/schedulers

## 2. Let the question choose the tool

Pick the lowest-cost tool that answers the real question and that the team can install and run:
- **"Can events happen in a bad order?"** (races, retries, sync, lifecycles) -> **TLA+ (TLC model checker)** is the default in any language.
- **"Does the real code obey an invariant across arbitrary inputs/actions?"** -> Code-level verifier (`CBMC`, `Kani`) or **property-based testing** (`fast-check`, `hypothesis`, UI fuzzing) run directly against real code.
- **"Must this algorithm hold for every input size?"** -> Proof assistant (**Lean 4**, Dafny).

State clearly which tool you chose and why.

## 3. Quality bar

- **True to the code:** Every model variable and action cites exact `file:line` pointers; one indivisible model step equals one indivisible code step.
- **Able to fail:** Demonstrate the check failing on a broken variant of the code (for example, removing a guard or reordering a step). A check you have never seen fail proves nothing.
- **Findings stay findings:** If current code breaks the property, report the counterexample as short steps in the code's own words. Never weaken the property or model to pass, and do not change product code unless asked.
- **Honest scope:** Document exact bounds, assumptions, and what is NOT covered.
- **Readable without learning the tool:** State the property and the harm in one plain sentence each, and include a plain-English **Mermaid `stateDiagram-v2`** showing the state transitions (highlighting any invariant-violating state and shortest path to it).
- **Cheap to rerun:** One command with a pinned/reproducible tool version.

## 4. Generate `.agents/skills/verify-<property>/SKILL.md`

Write a repo-owned skill with YAML frontmatter (`name: verify-<property>`, `description` naming the covered subsystem and when to invoke it) containing:
- Exact covered files/functions and the **`sync commit`** SHA where the check was last confirmed true to the code
- One-command run instructions and expected output
- Bounds, assumptions, and plain-English property + Mermaid statechart
- How to tell a real code bug from a modeling error, and instruction to advance `sync commit` only after confirming the model still matches code

## 5. Prove it before handoff

Follow the generated skill once on a deliberate scratch change in the real code that violates the property. Confirm the check catches it, then revert the scratch change and confirm the check returns to its baseline state. An unexecuted skill is a draft.

Point the user to `maintain-formal-verification-skill` for keeping the check in sync after future refactors or merges.
