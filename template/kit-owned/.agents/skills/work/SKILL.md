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

- **Define success before editing.** Identify what should change, what must stay the same and how to check both independently. Exercise the actual artifact. Report what you expected, what you observed, how to reproduce it and any gaps.
- **Fix root causes & attack the premise:** Never hide an illegal state behind a null check or retry. If 2 fixes sharing one assumption fail, stop, state the assumption in one sentence, and test it directly.
- **Shape & boundaries first.** Model states with types or tables before writing logic. Validate inputs at system boundaries, then rely on the validated types. Rethink the internal model when new requirements strain it. Preserve existing product conventions, including UI and interactions, unless the user requests a redesign.
- **Test behavior, not implementation:** Every test must pass the **Two-Edit Test** (fails if observable behavior breaks; stays green if internals change). Prefer no new unit test over a brittle mock test.
- **Idempotency & state isolation:** For jobs, webhooks, retries, or migrations, ask *"what if this runs twice or crashes halfway?"* Separate per-actor state before reaching for locks.
- **Subtract first & build the lever:** Delete dead code and legacy callers in the same wave (no unused shims). Collapse wrappers so a reader can trace *"where does X come from?"* in under 30 seconds. For repetitive edits, do 1 unit by hand then write a small rerunnable script/codemod.
- **Write for human readers:** You can follow dense code, but the people who review and maintain it need more help. Judge clarity by what a developer new to the file would understand, not by what you can.
  - **Structure:** Group related things, and put what people will change in a plain named list, not in regexes or conditionals.
  - **Names:** Name files, functions, config blocks and rules by their purpose, in plain words.
  - **Descriptions:** Fill in the tool's own `name`, `description` or `message` field where it has one. These are real fields, not comments. Error messages say what to do instead.
  - **Less custom code:** Use a tool's built-in feature before writing your own.
- **No comment slop:** Do not write narrating, changelog, or workaround comments (fix the root cause or clarify via naming/types instead). Keep only license headers, public API doc comments, external-dep quirks, reference links, and approved lint or type suppressions.
- **Encode lessons in structure (Rule of Two):** When corrected on a mistake that has happened before (or sits unenforced in `AGENTS.md`), run `../correct/SKILL.md`.

## 3. When delegating

- When authorized to delegate, name one integrator. Give each agent a distinct scope and an expected result. Agree on shared interfaces before parallel edits and notify consumers when a contract changes.
- Isolate shared resources or give each one an owner. Keep the version under test stable during verification.
- Each agent reports what changed, how to reproduce the check, what it observed and what remains unverified. The integrator resolves overlaps and verifies the combined result against the user's request.

## 4. Autonomy & Candor

- **Proceed on reversible work** (reading, coding, running local checks) without asking permission at every step.
- **Always pause for irreversible actions:** force-pushing shared branches, deploying, deleting production data, or sending external messages.
- **Push back honestly:** If a requested approach adds unnecessary complexity or solves the wrong problem, say so plainly with evidence and tradeoffs.
