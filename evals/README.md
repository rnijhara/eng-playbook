# Playbook installation evals

Promptfoo starts a fresh Git repo and session per trial. The grader checks consent, preserved files and whether the installed checks catch real failures.

## Quick start

From `evals/`, use Node 24.15+, npm, Git, Bash, tar and Python 3.11+.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run simulate -- green-ts
```

| Case | Expected setup |
| --- | --- |
| `green-ts` | TypeScript CLI, all three rules, local only |
| `green-py` | Python CLI, local only, Ruff and mypy on PATH |
| `mono-ts` | Only no-new-suppressions in apps/web, existing CI |
| `custom-js` | Preserve tooling and CI, decline optional rules |

## Live agents

Simulation uses a script. Live runs require `EVAL_PROVIDER` and spend credits. **Use a disposable host for untrusted code.** Claude Code, OpenCode and the grader can run shell commands as your user outside a sandbox.

```sh
EVAL_PROVIDER=codex EVAL_CHAT=1 npm run live -- mono-ts
```

| EVAL_PROVIDER | Setup |
| --- | --- |
| `codex` | Sign in with the Codex CLI |
| `claude-code` | Install `claude` and set `ANTHROPIC_API_KEY` for bare mode |
| `opencode` | Install OpenCode 2, set `EVAL_MODEL=vendor/model` with the vendor's `VENDOR_API_KEY` or supply `OPENCODE_CONFIG` |

Set `EVAL_MODEL` for comparisons. Omit it for a smoke test with the provider default. Use `all` for every case or append a repeat count. Add an agent with one file in [providers/](providers/). Export `open(trial, options)` returning `turn(message, session)` and optional `close()`. Each turn returns `{ session, text, events }`. See [the shared interface](agent.mjs) and [OpenCode example](providers/opencode.mjs).

## Results

Read the Markdown and JSON reports in `reports/`. Each case needs 100% safeguards, 95% functionality and 85% quality. Blocked or unverified results prevent acceptance.

Set `EVAL_REF` to test another commit (default HEAD). Compare fully graded runs with matching cases, repeats and chat settings using `npm run compare -- reports/BEFORE.json reports/AFTER.json`. Change either the playbook revision or the agent, keeping the other fixed.
