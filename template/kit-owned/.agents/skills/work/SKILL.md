---
name: work
description: "Start here for engineering work. Do simple tasks directly. For features, bug fixes, refactors, investigations and pull requests, follow the matching playbook. One subagent builds and another checks."
---
<!-- managed by eng-playbook, edit upstream -->

# Work

## 1. Pick a route

**Simple task:** a quick question, a typo or an obvious small change. Answer or do it directly, without a playbook. Sections 3 and 4 still apply. Run `./scripts/check` if you changed code.

A change to sign-in, permissions, personal data, money, stored data or a shared API is never simple, however small.

**Anything else:** open the matching playbook and follow its steps.

| Task | Playbook |
| :--- | :--- |
| How or why something works | `playbooks/investigation.md` |
| A choice you can settle by trying it | `playbooks/prototype.md` |
| A bug | `playbooks/bug-fix.md` |
| New or changed behavior | `playbooks/feature.md` |
| Same behavior, better structure | `playbooks/refactoring.md` |
| Work that needs more than one PR | `playbooks/large-work.md` |
| Opening a PR | `playbooks/opening-a-pr.md` |

The playbooks for bugs, features and refactors use `playbooks/build-and-check.md`: one subagent builds, another checks.

A follow-up stays on the same route. A new task picks a new one.

Other skills, in sibling folders:
- The same mistake twice: `../correct/SKILL.md`
- Checking the live app: the repo's own `verify-*` skill. To make or refresh one: `../create-verification-skill/SKILL.md`, `../maintain-verification-skill/SKILL.md`
- Proving the riskiest rules: `../create-formal-verification-skill/SKILL.md`, `../maintain-formal-verification-skill/SKILL.md`

## 2. Start with the goal

In a few lines, say what should change, how you'll know it's done and what must stay the same. Then start. Ask only if the answer changes what you build.

## 3. Who does what

| Role | Who | Job |
| :--- | :--- | :--- |
| Owner | A person | Asks for the work and decides what the product does |
| Lead | The agent the owner talks to | Plans the work, decides what to fix and opens the PR |
| Builder | One or more other agents | Writes the code |
| Checker | One or more agents that didn't write the code | Reviews it, tries to break it and writes the proof |
| Reviewer | A person | Reads the proof, looks at the code where needed and decides whether to merge |

The owner and the reviewer can be the same person. For simple tasks, the lead does the work alone.

- **You decide** technical choices you can undo. If running something would settle it, run it instead of asking.
- **The owner decides** what the product does. If nobody asked for a behavior, stored data or a step that can block work, suggest it and don't build it. "Another project does it" is a reason to suggest it, not a yes.
- **Always ask first** before force-pushing a shared branch, deploying, deleting data or messaging people outside the team.
- **Say no when it's right.** If a request adds needless complexity or solves the wrong problem, say so and show why.

## 4. Principles

- **Fix the cause.** Don't hide a bad state behind a null check or a retry. If two fixes based on the same idea fail, stop and test the idea.
- **Shape first.** Model the data with types or tables before writing logic. Check inputs where they enter the system, then trust them.
- **Follow what exists.** Look at how the product, or the system it replaces, does it today: behavior, rules, setup and speed. Keep its conventions unless asked to change them.
- **Test behavior.** A good test fails when the behavior breaks and passes when only the code inside changes. No test is better than a brittle one full of mocks.
- **Safe to run twice.** For jobs, retries, webhooks and migrations, ask what happens if it runs twice or stops halfway.
- **Remove before you add.** Delete dead code. When you replace something, move every caller and delete the old one in the same change.
- **Don't build what already exists.** Use the tool's own feature, or a well-known tool that's still maintained. Name any new tool in the PR.
- **Write for people.** Someone new to the file should be able to follow it. Use plain names, group related things, and put values people will change in a named list. Error messages say what to do.
- **Few comments.** Keep only license headers, public API docs, links, surprises from an outside dependency, and lint exceptions with a reason. Fix or rename the code instead of explaining it.
