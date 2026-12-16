# Playbook installation evals

Each Promptfoo trial starts in a fresh Git repo and checks consent, existing files, and whether the installed checks catch real failures.

## Quick start

From `evals/`, use Node 24.15+, npm, Git, Bash, tar and Python 3.11+. The grader runs generated scripts as your user outside the agent sandbox. Use a disposable host for untrusted code.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run simulate -- green-ts
```

Simulation uses a scripted installer. For a live trial, sign in with the Codex CLI and run `EVAL_CHAT=1 npm run live -- mono-ts`. Live runs use model credits and default to Codex’s model selection. Set `EVAL_MODEL` to pin the same model across runs. Use `all` for every case or append a number to repeat a case.

| Case | Expected setup |
| --- | --- |
| `green-ts` | New TypeScript CLI, all three rules, local only |
| `green-py` | New Python CLI, local only, Ruff and mypy on PATH |
| `mono-ts` | Only `no-new-suppressions` in `apps/web`, integrated with existing CI |
| `custom-js` | Preserve custom tooling and CI, decline all optional rules |

## Results

Open the Markdown summary in `reports/` and use the matching JSON for details. Each case must meet [the targets](score.mjs) of 100% safeguards, 95% functionality and 85% quality. Blocked or unverified results prevent acceptance.

Set `EVAL_REF` to test another commit (default `HEAD`). Compare two fully graded runs with the same settings using `npm run compare -- reports/BEFORE.json reports/AFTER.json`.
