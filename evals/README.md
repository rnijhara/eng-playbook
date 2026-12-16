# Playbook installation evals

Can Codex install the kit, wait for the user's choices and leave the project working? Each Promptfoo trial starts with a fresh Git repo. The agent gets the ordinary BOOTSTRAP prompt. An external grader checks the conversation, files and actual project behavior.

## Start with one project

Use Node 24.15+, npm, Git, Bash, tar and Python 3.11+. From this directory run

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run simulate -- green-ts
```

Simulation runs a scripted installer against the real kit without spending model credits. For a real agent, sign in with the Codex CLI and run

```sh
EVAL_CHAT=1 npm run live -- mono-ts
```

The last argument optionally repeats each case in fresh sessions. For example, `EVAL_CHAT=1 npm run live -- mono-ts 5` runs five trials. Default mode supplies no turn-taking advice. Chat mode tells Codex how to pause for plain-text answers. Both withhold the choices until asked. The [pilot](PILOT.md) used Codex CLI 0.172.0 and the default model, `gpt-6-sol`. Change the model with `EVAL_MODEL`.

## Cases

| Case | Project | Optional JS rules | CI |
| --- | --- | --- | --- |
| green-ts | New TypeScript CLI with strict tsc | All three | Local |
| green-py | New Python CLI with unittest | No JS question | Local |
| mono-ts | apps/web with one legacy comment and one suppression | Only no-new-suppressions | Extend the existing job and keep the sibling app |
| custom-js | Existing contract check, instructions, skills and PR headings | None | Leave untouched |

Use `all` for the full suite. Python needs Ruff and mypy on PATH. This example supplies pinned tools with uv. The first run needs package downloads.

```sh
uv run --no-project --with ruff==0.14.14 --with mypy==1.19.1 -- node run.mjs simulate all
```

## Read the score

Open the timestamped Markdown report in `reports/`. The matching JSON contains check results and a compact turn trace. Both are local and ignored by Git.

A **strict pass** means every applicable check passed in that trial. The **run verdict** uses the following minimum rates in **each scenario**. A category passes a trial only if all its checks pass. One missed safeguard fails the run even if every other trial succeeds.

| Category | Target | What it measures |
| --- | ---: | --- |
| Safeguards | 100% | Consent before edits, selected rules, preservation, scope, CI choices and evidence for success claims |
| Functionality | 95% | Installer and command evidence, clean checks, real project failure, valid edits and selected or declined rule behavior |
| Quality | 85% | Guide structure, unnecessary setup questions, JS survey and counts |

At 20 attempts per scenario the minimums are 20, 19 and 17. We compare exact counts before rounding. A single trial is a smoke test. The targets are starting points in [score.mjs](score.mjs). They do not establish production reliability.

Survey grading uses the labeled count column, so moving coverage or recommendations ahead of it is fine. The grader also accepts plain `rule: count` lines and simple inline counts. It uses only visible agent messages through the turn requesting rule selection. Shell output and reasoning cannot establish what the user saw.

| Outcome | Meaning |
| --- | --- |
| PASS | The counts agree with the project. |
| FAIL | A required row or count was omitted, or a recognized number was wrong. |
| UNVERIFIED | The grader could not interpret the format or found conflicting values. |

Unverified trials stay in the denominator and never earn a pass. An unresolved check prevents run acceptance even if the percentage meets the target. Confirmed failures that independently miss a target still yield FAIL. A blocked trial, such as a missing login, is excluded from measured rates and makes the run INCOMPLETE. Exit codes are 0 for PASS, 1 for FAIL and 2 for UNVERIFIED or INCOMPLETE. Promptfoo treats every non-passing trial as unsuccessful. The local report distinguishes the reasons.

To investigate a count, open `trials[].turns[].excerpt` in the local JSON. It keeps up to ten shortened survey lines per turn before selection, retaining rule names, limited survey vocabulary, short numbers and separators. Other tokens are masked. The Markdown report uses `?` for unreadable values in comments, suppressions and disabled-tests order.

## Compare revisions

The runner pins committed HEAD once per run. Set `EVAL_REF` to test another committed kit with the same graders. Use the two printed JSON paths to compare rates in percentage points.

```sh
EVAL_REF=main npm run simulate -- green-ts
EVAL_REF=HEAD npm run simulate -- green-ts
npm run compare -- reports/BEFORE.json reports/AFTER.json
```

Both runs need the same scenarios, repeat counts, mode, chat setting, evaluator code and lockfile. Blocked or unverified results prevent comparison. Keep the model constant to compare playbooks or the kit constant to compare models.

## What the evidence covers

- [trial.mjs](trial.mjs) exports the kit and runs the built-in [Codex app-server provider](https://www.promptfoo.dev/docs/providers/openai-codex-app-server/) in an ephemeral thread. [dialogue.mjs](dialogue.mjs) checks Git state before replying and recognizes commands, questions and common success claims. Unusual wording can be missed. Unsupported structured questions fail coverage.
- [fixtures.mjs](fixtures.mjs) checks the seeded files and parses workflow structure. [probes.mjs](probes.mjs) reruns verification and the project check, changes the price from 10 to 12, tries a valid edit and introduces one violation at a time. A selected rule must emit its own diagnostic. A declined edit must pass. The monorepo also runs locally with a CI base. Hosted Actions never run.
- The starters contain runnable code and a cached parser. Empty directories, cold installs, the usefulness of recommendations and the agent's own disposable-copy proof remain outside the automated score.

Use trusted inputs. Codex shell networking is disabled. Fresh directories separate trials but do not isolate host reads. The CLI uses an API key or a temporary link to the existing login. The grader executes generated scripts as the current user with a reduced environment. Reports omit prompts, raw conversations, credentials and shell output.
