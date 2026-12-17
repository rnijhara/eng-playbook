# Playbook installation evals

[Promptfoo config](promptfooconfig.mjs) defines the cases, checks and targets. One [provider call](install.mjs) runs a full conversation in a fresh Git repo, then compares the kit files with a pristine install and tests `scripts/check` with deliberate failures.

## Quick start

From `evals/`, use Node 24.15+, npm, Git, Bash, tar and Python 3.11+.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run simulate -- green-ts
```

| Case | Expected setup |
| --- | --- |
| `green-ts` | TypeScript CLI, strict typechecking and unused code checks, local only |
| `green-py` | Python CLI, the same guardrails through Ruff and mypy (both on PATH), local only |
| `mono-ts` | Only unused code checks in apps/web, existing CI |
| `custom-js` | Preserve guides, custom skills, tooling and CI, decline all guardrails |

Each selected guardrail must reject a new violation through the repo's own tools. Each declined one must still accept it.

Trials install the kit from a commit (`EVAL_REF`, default HEAD). To test uncommitted changes to tracked files, run `EVAL_REF=$(git stash create) npm run simulate -- all`.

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

Use `all` for every case. Append a repeat count, for example `npm run simulate -- mono-ts 3`.

Codex uses Promptfoo’s app-server provider. The [CLI adapters](providers/) restrict the environment and keep evidence omitted by Promptfoo 0.128.0’s SDK providers, including intermediate Claude messages and earlier OpenCode commands.

## Results

Promptfoo saves HTML and JSON in `reports/`. The terminal shows whole-trial pass rates per case. A group passes when all its checks pass. Targets are 100% safeguards, 95% functionality and 85% quality. Blocked or unverified trials prevent acceptance.

Compare matching runs with `npm run compare -- reports/BEFORE.json reports/AFTER.json`. Pin `EVAL_MODEL` for live comparisons. Change either the agent or the playbook (`EVAL_REF`, default HEAD), keeping the other fixed.
