<!-- managed by eng-playbook, edit upstream -->

# Playbook: Build and Check

The agent the user talks to is the lead. The lead owns the result, one subagent builds it, and a different one checks it.

## Lead

1. **Brief a builder.** Give it the goal, the done check, what must stay the same, the design and the files it may touch.
2. **Brief a checker** once the builder is done. Give it the goal, the done check, what must stay the same, the code and the steps to run. Don't share the builder's conclusions.
3. **Decide.** Read the code and the findings yourself. Send real problems to a builder, then have the fix checked again.
4. **Report** in your own words. You answer for their work.

Start each brief with: "Read sections 3 and 4 of `work/SKILL.md`, then your part of `build-and-check.md`." Give the full paths.

The builder and the checker can be different tools or models. If your tool has no subagents, build it yourself and check it in a fresh session. If you can't do that either, do both steps and say the check wasn't independent.

## Builder

- Do what the brief asks and nothing more. Report other ideas as suggestions.
- Prove it works on the real thing, then run `./scripts/check`.
- Report what changed, what you ran, what it printed and what you didn't check.

## Checker

- Try to break the change. Don't fix it.
- Run the steps yourself. Then try bad inputs, missing permissions, running it twice and what should not have changed.
- Break the code on purpose in a scratch copy. The tests should fail.
- Use realistic data and the real environment where you can.
- Report only what you proved, with the command and its output. Leave out style and guesses. "Found nothing" is a good answer.

## Builder and checker

- Do the work yourself. Don't start other agents.
- The brief is the whole bar. Don't add checks, approvals or documents to it.
- Work in your own copy or branch when others are editing the same repo.
