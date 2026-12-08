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
  5. Active `ratchet-ignore` lines with reason, expiry date, and approver
- **Story-ordered green commits:** Rebase into small, landable commits. Follow the repo's `.commitlintrc*` rules if present (including required scopes or ticket footers such as `PROJ-1234`); otherwise use `type(scope): subject`, naming the real symbol. Example: failing test commit then fix commit inside one PR; subtraction commit before reshape commit. Every merged PR keeps `main` green.

## 2. Blast-radius check (conditional, 5 minutes)

Run this whenever the diff touches **DB schemas/stored JSON, auth/permissions, wire/API formats, framework/SDK bumps, or feature flags**:
1. Identify the 1 or 2 safety facts the change relies on (what grep will not show, such as old stored rows, teardown timing, or dependency internals).
2. Prove each safety fact by running real code or a quick test against the pinned code/data (never trust a static read alone). If you cannot run it, label it `unproven` explicitly in `## Blast Radius`.

## 3. Run full local/CI parity

Run `./scripts/check` and confirm zero errors. Run the repo's `.agents/skills/verify-*/` skill when user-facing behavior changed.

## 4. Write the PR briefing (<40 lines)

If the repo already has `.github/pull_request_template.md`, follow its title format and required headings (such as Jira ticket links and `## What Changed` / `## Test Evidence`) while keeping real proof in the verification/evidence section.

Otherwise, use title `type(scope): subject`, open ready (`draft: false` unless explicitly WIP), and include:

Required headings (enforced by CI):
- `## Why` (the goal or user problem, in 1 to 3 sentences)
- `## Verification` (exact commands run + observed output, screenshots/video, or DB readback; never "tests pass" or "it compiles")

Optional headings (include only when non-empty; drop empty ones):
- `## What changed`
- `## Scope`
- `## Tradeoffs` (only rejected alternatives a reviewer would otherwise ask about; for cross-PR decisions, also link a `decision`-labeled issue)
- `## Blast Radius`

## 5. Reviewer checklist (what humans check)

Reviewers focus on:
- Product intent matches `## Why`
- Real proof exists in `## Verification`
- Core types, boundaries, and data shapes are clean
- **Gate changes require explicit human approval:** any edit to `ratchet.baseline`, `scripts/check`, lint/typecheck configs, `.github/workflows/`, `CODEOWNERS`, or the `AGENTS.md` Rule Table must be justified and approved by a human owner.
