## Why
<!-- Required: 1 to 3 sentences explaining the user problem or goal. -->

## Verification
<!-- Required: paste real proof, never "tests pass" or "N/A" alone.
  For bug fixes, include the same repro steps with failing output before the fix and passing output after it.

  - Web UI: live flow run + screenshot/video
  - Backend/API: real request/response + DB readback
  - CLI: real command invocation + output on fixture
  - Infra/CDK: synth + diff + policy/smoke check
  - Perf: alternating runs with median, range, and named limiter
-->

<!-- Optional headings below: delete any that are empty so the PR stays under 40 lines. -->

## What changed

## Tradeoffs
<!-- Only rejected alternatives a reviewer would otherwise ask about. For cross-PR decisions, link a `decision`-labeled issue. -->

## Blast Radius
<!-- Required if touching DB schema/stored JSON, auth, wire formats, deps, or feature flags. Note what safety fact you proved by running code (or label unproven). -->

<details>
<summary>Reviewer Checklist</summary>

- [ ] Intent matches `## Why`
- [ ] `## Verification` contains real observed proof (not just "tests pass")
- [ ] Core types, boundaries, and data shapes are clean
- [ ] Any edit to gate files (`ratchet.baseline`, `scripts/check`, lint configs, `.github/workflows/`, `AGENTS.md` Rule Table) is explicitly justified and human-approved

</details>
