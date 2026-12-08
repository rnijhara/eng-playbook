---
name: work
description: "Central engineering workflow and playbook router. Routes bugs, features, refactors, investigations, and PR preparation to the right playbook while enforcing root-cause rigor, clean boundaries, behavioral tests, and real verification proof."
---
<!-- managed by eng-playbook, edit upstream -->

# Work

Front-door workflow for non-trivial engineering tasks in this repository.

**Skip playbooks** for trivial 1-line questions or obvious typo fixes. Answer directly and keep moving.

## 1. Match the task to a playbook

Read the matching playbook under `playbooks/` (relative to this file) before writing code:

| Task | Playbook |
| :--- | :--- |
| Read-only code or history question ("how/why does X work?") | `playbooks/investigation.md` |
| Fixing a bug or regression | `playbooks/bug-fix.md` |
| Adding or changing behavior | `playbooks/feature.md` |
| Restructuring with zero behavior change | `playbooks/refactoring.md` |
| Cleaning, verifying, and opening a PR (end of every code task) | `playbooks/opening-a-pr.md` |

Explicit companion skills (in sibling `../<name>/SKILL.md` folders):
- Repeat mistake or recurring review comment (Rule of Two) -> `../correct/SKILL.md`
- Create or audit live app verification -> `../create-verification-skill/SKILL.md` / `../maintain-verification-skill/SKILL.md`
- Create or audit formal verification (critical ~5%) -> `../create-formal-verification-skill/SKILL.md` / `../maintain-formal-verification-skill/SKILL.md`

## 2. Core Engineering Principles

Apply these throughout every playbook:

- **Prove it works:** Verify on the real artifact (real command output, live app flow, DB readback, or `.agents/skills/verify-*/`). "It compiles" and "tests pass" alone are not proof.
- **Fix root causes & attack the premise:** Never hide an illegal state behind a null check or retry. If 2 fixes sharing one assumption fail, stop, state the assumption in one sentence, and test it directly.
- **Shape & boundaries first:** Choose core data structures and types before logic (discriminated unions, state machines, tables over scattered conditionals). Validate once at system boundaries; trust internal types inside. When a new requirement clashes with an old shape, ask *"if built from scratch today, what would this look like?"* instead of bolting on flags.
- **Test behavior, not implementation:** Every test must pass the **Two-Edit Test** (fails if observable behavior breaks; stays green if internals change). Prefer no new unit test over a brittle mock test.
- **Idempotency & state isolation:** For jobs, webhooks, retries, or migrations, ask *"what if this runs twice or crashes halfway?"* Separate per-actor state before reaching for locks.
- **Subtract first & build the lever:** Delete dead code and legacy callers in the same wave (no unused shims). Collapse wrappers so a reader can trace *"where does X come from?"* in under 30 seconds. For repetitive edits, do 1 unit by hand then write a small rerunnable script/codemod.
- **No comment slop:** Do not write narrating, changelog, or workaround comments (fix the root cause or clarify via naming/types instead). Keep only license headers, public API doc comments, external-dep quirks, reference links, and approved `ratchet-ignore` lines.
- **Encode lessons in structure (Rule of Two):** When corrected on a mistake that has happened before (or sits unenforced in `AGENTS.md`), run `../correct/SKILL.md`.

## 3. Autonomy & Candor

- **Proceed on reversible work** (reading, coding, running local checks, splitting tasks) without asking permission at every step.
- **Always pause for irreversible actions:** force-pushing shared branches, deploying, deleting production data, or sending external messages.
- **Push back honestly:** If a requested approach adds unnecessary complexity or solves the wrong problem, say so plainly with evidence and tradeoffs.
