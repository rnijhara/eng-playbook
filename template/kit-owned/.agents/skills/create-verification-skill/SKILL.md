---
name: create-verification-skill
description: "Generate a repo-owned verification skill (.agents/skills/verify-<app>/) that launches, health-checks, drives, and captures live proof from the real app, plus a 3-5 file feature map. Proves the generated skill end to end once before handoff."
---
<!-- managed by eng-playbook, edit upstream -->

# Create a Verification Skill

Every serious repo needs a scripted way to drive the real app like a user and capture proof. This skill generates `.agents/skills/verify-<app>/` (repo-owned, never overwritten by kit updates) written for a cold-start contributor or agent who has never seen the app.

## 1. Interview the repo, not the user

Answer these from the codebase and ask a human only for what cannot be observed:
- **Surface:** What does a user actually touch (web UI, CLI/TUI, API, desktop app, mobile app, infra/CDK)? Pick the primary one and note the rest.
- **Run:** How does the app start locally (dev command, ports, env vars, DB migrations, seed data, auth)?
- **Drive:** What can drive it programmatically? Prefer existing harnesses (Playwright/Cypress/CDP, PTY/expect, curl/HTTP scripts) before inventing a new one.
- **Observe:** What proof can be captured (screenshots/video, terminal output, HTTP responses, exit codes, DB state, logs)?
- **Isolate:** Can two instances run side by side (ephemeral ports, isolated data dirs/profiles)? If not, state that explicitly so runs refuse to corrupt a shared session.

If the checkout does not build or boot as-is, fix or report that first. Never write a verification skill against a broken base.

## 2. Generate `.agents/skills/verify-<app>/SKILL.md`

Include YAML frontmatter (`name: verify-<app>`, `description` naming the app, surface, and when to invoke it) and these 6 sections, grounded in real repo commands and selectors (zero placeholders):
- **Launch:** Exact command to reach a usable state from an empty data dir (including migrations and seed data), how to tell it is ready (not merely listening), and teardown. For short-lived CLIs, launch means build once and run each drive in an isolated session.
- **Doctor:** One read-only health check answering *"is this instance worth driving?"* (process up, right build/version, port owned by us, auth valid).
- **Drive:** Real commands and stable selectors (ARIA roles/labels, `data-*` attributes, route paths, CLI flags) rather than brittle coordinates or sleeps.
- **Evidence:** What artifacts prove behavior and where they are saved. Require exercising real user paths (not test-only internal setters), capturing both action and resulting state, and verifying real side effects (DB rows, files written, network calls).
- **Cleanup:** How to tear down only processes/containers this run started (never kill globally by process name) without deleting captured evidence.
- **Helpers:** Any helper script must be executable, committed under `.agents/skills/verify-<app>/`, and documented with its exact invocation.

## 3. Seed the Feature Map

Create `.agents/skills/verify-<app>/features/README.md` (index) plus one file per core user-facing feature (top 3 to 5 features to start). Use these 4 `##` headings in each feature file:
- `## Sub-features`
- `## How to get to it (user POV)`
- `## Driving it with <harness>`
- `## Gotchas`

If seed data lacks a precondition a journey needs, record the failure and document the gap in `Gotchas`. Never weaken the journey to make it pass.

## 4. Prove it end to end before handoff

Execute the generated skill's own instructions once: Launch -> Doctor -> drive ONE mapped feature -> capture evidence -> Cleanup -> confirm the evidence survived cleanup. Fix anything that fails (running cleanup after failed attempts too). An unexecuted skill is a draft, not a deliverable.

## 5. Point to maintenance

Tell the user to run `maintain-verification-skill` periodically (or on a weekly schedule) to keep the map and harness aligned as the app evolves.
