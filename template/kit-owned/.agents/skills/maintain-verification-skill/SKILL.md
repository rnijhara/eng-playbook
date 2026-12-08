---
name: maintain-verification-skill
description: "Periodic audit that keeps a repo's verify-<app> skill and feature map honest: checks every feature against live source and drives every feature live. Outputs clean, changed (1 PR in skill dir only), or blocked. Never edits product code."
---
<!-- managed by eng-playbook, edit upstream -->

# Maintain a Verification Skill

A feature map drifts the moment product code changes. This skill audits `.agents/skills/verify-<app>/` against current source and live app behavior.

## Outcomes (pick one and state it)

- **clean:** Every mapped feature got source and live coverage; nothing needs updating. No branch, no PR.
- **changed:** One PR ships proven doc, harness, or feature-map corrections (confined strictly to `.agents/skills/verify-<app>/`).
- **blocked:** Coverage could not finish or a fix could not ship safely. State the exact blocker.

## Edit scope (hard rule)

Edit **only** inside `.agents/skills/verify-<app>/`. **Never edit product code during a maintenance run.** If the app no longer behaves the way a feature file describes, determine whether it is doc drift (update the map) or a real product regression (report the regression; never hide it by editing docs).

## Steps

1. **Locate the target:** Find `.agents/skills/verify-*/` (containing Launch/Doctor/Drive sections and `features/`). If none exists, stop and point to `create-verification-skill`.
2. **Index hygiene:** Compare `features/README.md` against files in `features/`. Fix missing, extra, duplicate, or dead entries.
3. **Source check:** For each feature file, inspect current source entry points (in parallel if subagents are available, read-only), flag likely doc drift with `file:line` citations, and note one concise live-verification recipe. Also scan recent git churn for new user-facing flows missing from the map.
4. **Live pass (required even when source looks clean):**
   - Follow the skill's Launch and Doctor rules: run Doctor before the first drive, on every fresh session, and after any failed drive. Reset or relaunch if UI state wedges.
   - Drive every mapped feature at least once.
   - Confirm captured evidence survives every cleanup, and clean up failed-iteration residue so no stray processes or ports remain.
   - If Doctor fails due to skill drift, fix the skill under edit scope and retry once before reporting `blocked`.
   - Mark unreachable features `verified-unreachable` only with the concrete prerequisite (auth, entitlement, OS, external state) and route attempted.
5. **Triage:**
   - Wrong or missing user-POV description -> doc drift (fix in map).
   - Working app behavior the harness cannot drive -> harness gap (fix and re-drive live).
   - Broken app behavior -> product regression (report clearly to the user; keep out of this PR).
6. **Ship or stop:** If `changed`, re-read every edited file and open one clean PR confined to `.agents/skills/verify-<app>/`. If `clean` or `blocked`, open no PR and report coverage and outcome honestly.
