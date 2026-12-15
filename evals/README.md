# Playbook installation evals

Each Promptfoo row starts a fresh Git repo and grades the installed project. A live row uses a real Codex app-server session. A simulation uses a scripted installer and exercises the same file checks and mutations without a model call.

See the [pilot results](PILOT.md) for the first live and simulated trials.

## Run locally

Use Node 24, npm, Git, Bash, tar and Python 3.11+. Run these commands here in `evals/`.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run simulate -- green-ts
```

For the Python case, put Ruff and mypy on PATH. The following command supplies the versions tested here. The first run needs package downloads.

```sh
uv run --no-project --with ruff==0.14.14 --with mypy==1.19.1 -- node run.mjs simulate all
```

Live runs use Codex credits. Install the Codex CLI and sign in first. The pilot used Codex CLI 0.172.0 and `gpt-6-sol`. Set `EVAL_MODEL` to change the model. The last argument is the number of fresh trials per case, from 1 to 9. The default is one green TypeScript trial.

```sh
node run.mjs live green-ts
EVAL_CHAT=1 node run.mjs live mono-ts 2
EVAL_CHAT=1 uv run --no-project --with ruff==0.14.14 --with mypy==1.19.1 -- node run.mjs live all
```

The runner exports the committed kit from HEAD. Set `EVAL_REF=b86edd7` to replay the merged PR #1 snapshot. Uncommitted kit edits are excluded. The installer records a content hash for that archive. The report identifies the Git revision separately.

## Cases

| Case | Seed | User choice | CI |
| --- | --- | --- | --- |
| green-ts | New Node 24 TypeScript CLI, strict tsc, syntax check and pricing test | All three | Local |
| green-py | New Python CLI and unittest | No JS question | Local |
| mono-ts | Existing apps/web with a legacy comment and suppression, sibling app and shared job | Only no-new-suppressions | Extend the existing job |
| custom-js | Existing contract check, agent instructions, skills, PR headings and workflow | None, keep kit skills separate | Unchanged |

The greenfield seeds have a small runnable slice so the grader can break a real test. Empty directories and first-commit scaffolding remain untested. The parser is preloaded from the locked dependency. Cold npm installs and hosted CI are outside this suite.

## What a result means

The user prompt is the ordinary BOOTSTRAP instruction for a repo or one monorepo app. Default mode adds no chat instruction. `EVAL_CHAT=1` supplies a developer instruction describing how to pause for a plain-text reply. Neither prompt contains choices. Keep the two modes separate in comparisons.

The [Codex SDK provider](https://www.promptfoo.dev/docs/providers/openai-codex-sdk/) supports sequential turns. The [app-server provider](https://www.promptfoo.dev/docs/providers/openai-codex-app-server/) also exposes command results, file changes and server requests. Promptfoo 0.128.0 resolves structured questions by preset policy or question ID and returns a completed turn to assertions. The loop in `dialogue.mjs` answers plain-text questions between calls to that built-in provider. It checks Git state before replying and verifies thread continuity. Unhandled structured questions fail coverage. A topic matcher can miss unusual wording. A missing reply means no recorded consent.

Promptfoo runs serially without caching. A row fails on any failed check or infrastructure error. The trace records recognized command events and topics answered per turn. It checks for a scan and all three rule names before JS consent. The grader recognizes counts after a colon or in an adjacent Markdown table column and compares them to known fixture counts in comments, suppressions, disabled-test order. Other formats are unproven. Recommendation quality, every temporary edit within a turn, and the agent's own disposable-copy proof require manual review. Claim detection covers common check, verification, rule and hosted-CI success phrases.

The external grader compares protected files against seed data, parses CI structure, reruns verification and executes the project check. It changes the price from 10 to 12, tests a valid edit, breaks the custom contract where present and tries each JS violation separately. Selected rules must fail with the expected diagnostic. Declined rules must leave the check green. An unrelated failure cannot earn a pass. The monorepo also runs locally with CI set and the seed commit as comparison base. Exact text checks can flag benign rewrites.

## Isolation

Only the synthetic project and exported playbook are supplied to Codex. Each row uses a fresh temporary home, cache and ephemeral thread. The CLI uses a supplied OpenAI API key or a temporary link to the existing Codex login. Keep keys out of command arguments. Codex shell network access is disabled. Logs and raw conversations are excluded from the report. Temporary data is removed on normal completion or a caught error.

Use a trusted checkout and a disposable machine for untrusted inputs. Working directories separate trials but do not isolate host reads. The grader runs generated project scripts as the current OS user with a reduced environment. No workflow is dispatched and the runner never pushes.
