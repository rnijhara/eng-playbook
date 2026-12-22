<!-- managed by eng-playbook, edit upstream -->

# Playbook: Opening a PR

Run this before pushing and opening any PR.

## 1. Clean the diff before committing

- **Remove slop:** Delete dead code, unused compatibility shims, defensive guards for impossible states, and unrelated edits outside scope.
- **Strip non-essential comments:** Delete narrating comments, changelog comments, and comments excusing workarounds (fix the root cause instead). Keep only:
  1. License headers
  2. Public API / library doc comments
  3. Links to external specs, issues, or upstream bugs
  4. Non-obvious behavior forced by an external dependency you cannot reshape
  5. Approved lint or type suppressions with a reason, expiry date, and approver
- **Reread as a human reviewer:** Read each changed file from the top, including config and scripts. If a developer would need to ask what something does, restructure it, rename it, or fill in the tool's own `name`, `description` or `message` field. Don't add a comment to explain it, unless it's one of the kinds allowed above. If the reason can't be shown in code, put it in the PR description.
- **Order small commits so reviewers can verify each step.** Follow the repo's commit rules, including required scopes and ticket footers. Otherwise use `type(scope): subject`.
  - For a bug fix, a focused regression test can fail for the expected reason in its own commit. Follow it immediately with the fix in the same PR.
  - For a refactor, remove dead code before reshaping what remains. Keep the pinned behavior checks and `./scripts/check` green after every step.

## 2. Blast-radius check (conditional, 5 minutes)

Run this whenever the diff touches **DB schemas/stored JSON, auth/permissions, wire/API formats, framework/SDK bumps, or feature flags**:
1. Identify the 1 or 2 safety facts the change relies on (what grep will not show, such as old stored rows, teardown timing, or dependency internals).
2. Prove each safety fact by running real code or a quick test against the pinned code/data (never trust a static read alone). If you cannot run it, mark it `unproven` in the template’s evidence section or `## Proof`.

## 3. Run full local/CI parity

Run `./scripts/check` and confirm zero errors. For user-facing changes, run the project’s applicable verification skills and confirm which paths actually ran.

## 4. Write the PR briefing

Follow the repository’s PR template, including its title and headings. Aim for fewer than 40 lines in the summary.

Compare the expected outcome with what you observed, using the template’s evidence section if present. Give the command or steps to reproduce it. Label any simulated inputs. Mention the environment only when it affects the claim, such as a check against a shared dev database. Leave out commit hashes and tool versions, because CI and the repo already record them. State what remains unverified and why.

For bug fixes, include the failing and passing output from the same repro.

Choose evidence reviewers can inspect and safely share. Check that linked material is accessible to them. Keep incidental reports and recordings out of the source tree.

If there is no template, use title `type(scope): subject` and open ready (`draft: false` unless explicitly WIP). Include these headings:

- `## What and why` (the ticket link if there is one, then what changes, for whom, and why)
- `## Proof` (the evidence above)
- `## How to test` (steps a reviewer can follow, and what they should see)

Add these only when they apply:
- `## Tradeoffs` (only rejected alternatives a reviewer would otherwise ask about; for cross-PR decisions, also link a `decision`-labeled issue)
- `## Rollback` (how to undo the change when reverting the PR is not enough)

## 5. Reviewer checklist (what humans check)

Reviewers focus on:
- The change addresses the stated user problem.
- The evidence supports each claim within the scope actually tested.
- Before merging, verify that the final PR head passes `./scripts/check` and all required CI checks. Recheck after any changes to the head.
- Core types, boundaries, and data shapes are clean.
- A developer new to the code can follow every changed file, including config and scripts, without asking the author or an agent.
- **Gate changes require explicit human approval:** any edit to `scripts/check`, lint/typecheck configs or baselines, `.github/workflows/`, `CODEOWNERS`, or the `AGENTS.md` Rule Table must be justified and approved by a human owner.
