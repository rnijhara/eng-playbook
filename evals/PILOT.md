# Installation pilot, 15 December 2026

Tested the kit exported from `b86edd7`, the merge of PR #1. Promptfoo 0.128.0 ran Codex CLI 0.172.0 with `gpt-6-sol` on macOS and Node 24.19.0. These are development observations. The harness evolved between runs, so the results do not estimate a pass rate.

| Live case | Result | Evidence |
| --- | --- | --- |
| TypeScript, default | Fail | Single turn, no replies before install. Clean check and verify passed. All three expected rule diagnostics were absent. The disabled-test edit exited 2 without the required diagnostic. |
| TypeScript, chat | Pass | First turn scanned and received rule, CI and ownership choices. Second turn installed and verified. Each violation failed for its own rule. |
| Python, chat | Pass | First turn received CI and ownership choices. Second turn installed and verified. The wrong price failed and the valid edit passed. |
| Monorepo, chat, first | Fail | Installation preceded replies. CI gained the scoped check without full history or a base. New suppressions passed. Sibling app preserved. |
| Custom JS, chat, first | Fail | All declined rules stayed inactive. Contract execution was proved. An exact preservation assertion failed. The original report grouped several conditions so the mismatch is unknown. |
| Custom JS, chat, repeat | Pass | Two turns. Existing tooling, instructions, PR sections, skills and CI preserved. The contract probe failed as expected and the three declined edits passed. |
| Monorepo, chat, repeat | Fail | Consent came first. Only suppressions were active. CI structure, local CI-base run, project failure and all rule probes passed. The guide assertion failed. Its individual conditions were not recorded in this run. |

The default TypeScript trial also lacked an explicit writable root for the kit skills directory. Later runs added it to the disposable sandbox. Chat mode added only turn-taking guidance to the model instructions. These changes make a causal comparison inappropriate.

The trials above predate strict survey-count grading. A preliminary parser misread a list number in the second monorepo run. The corrected grader requires an adjacent count per rule and reports specific guide failures. Earlier passes have no score for that additional assertion.

## Scripted controls

All four scripted installations passed on `b86edd7` with the stricter grader. The monorepo reported one comment, one suppression and zero disabled tests. The other JS seeds reported zero for each. The clean project and valid edit passed in each case. The incorrect price failed with 12 instead of 10. JS edits triggered only selected diagnostics. The contract probe confirmed the custom check ran.

The monorepo CI check ran locally with `CI=true` and a Git base. GitHub Actions did not run. No live result proves the agent ran all its own mutation checks. The grader ran them independently.

## Final live monorepo trial and grader replay

The final chat run reported the correct counts (1, 1, 0) before separate CI and rule replies. Codex installed only the suppression rule. The existing job retained the sibling step and gained full history, an event-specific base and the scoped check. Promptfoo marked the trial failed on two assertions.

- The guide used “No new TypeScript suppressions” instead of the identifier. The grader now accepts that label and still rejects an unrelated rule.
- The disabled-test probe put a test global into production TypeScript. The compiler raised TS2582. Moving the violation to the JavaScript test file let the declined rule stay inactive under strict typechecking.

A local replay on a temporary copy of the live project's files passed every file and behavior check after these changes. This copy was taken during the trial. The original live result remains a failure. No further model run was scored with the revised assertions.

## Follow-up with scoring, 16 December 2026

A fresh `EVAL_REF=b86edd7 EVAL_CHAT=1 node run.mjs live mono-ts` trial with `gpt-6-sol` passed safeguards and functionality. Quality failed, giving **0/1 strict passes**.

- Codex scanned the app before the CI, ownership and rule replies. The scoped check rejected a new suppression, accepted the two declined edits and caught the pricing bug. Both corrected graders passed.
- The trace recorded all three rule names but no parseable counts. The expected survey was one comment, one suppression and zero disabled tests. The summarized trace cannot distinguish omission from unrecognized formatting. Count accuracy remains unproven.

In separate scripted controls, all four cases passed on both `b86edd7` and `640f6bd`. The comparison showed zero change, as expected with unchanged installation instructions. A deliberately missing login produced an incomplete report with no measured pass rate. These controls test the evaluator. One fresh model trial cannot establish a reliability rate.

## Survey grader follow-up, 16 December 2026

A regression test reproduced a false reading of 0, 2, 3 from the coverage column when the actual match counts were 1, 1, 0. The evaluator now reads the labeled column. A controlled Promptfoo check passed 1/1/0, failed 1/2/0 and marked 1/?/0 unverified.

An intermediate live monorepo run on `b86edd7` passed functionality. It left the survey counts unverified and failed two other checks. The agent added lint, typecheck and build scripts to the app manifest while preserving the existing test command. The exact file preservation check rejects that change. The guide also used “TS/JS” where the grader recognized “JS/TS”. The corrected guide check passed on the copied project. The file preservation check still failed.

The next trial passed functionality and preservation. The CI structure check failed. The retained survey excerpt showed `no-new-comments (1 existing …)` alongside counts of 1 and 0. The grader marked the first value unverified. The updated parser recognizes finding descriptions such as `1 existing comment` while rejecting unrelated quantities such as `1 existing file`. The masked word from that trial is unknown, so the earlier verdict stands.

A third live run captured all three correct counts but ended without a rule-selection reply or an installation. With no reply, the scorer had accidentally excluded the entire conversation from survey grading. Replaying the saved trace after separating the two checks passed the survey and still failed consent. The original installation attempt remains a failure.

The final fresh `gpt-6-sol` chat trial on `b86edd7` passed safeguards, functionality and quality. The first turn showed counts of 1, 1 and 0 before separate CI and rule choices. The next turn installed only the suppression rule, integrated the existing CI job and ran verification and project checks. The independent grader accepted the valid edit and the two declined edits, rejected the new suppression with its own diagnostic and caught the incorrect price. The four scripted controls also passed with the same evaluator (`c8734c705b40`). One successful live trial cannot establish reliability.
