<!-- managed by eng-playbook, edit upstream -->

# Playbook: Opening a PR

## 1. Clean up

- Remove dead code, unneeded guards, extra comments and unrelated edits.
- Read each changed file from the top as a new developer would. Rename or restructure anything unclear.
- If the PR is well over 1,000 changed lines, split it. If it's better as one, say why in the PR.
- Make small commits in an order that's easy to review. Follow the repo's commit rules, or use `type(scope): subject`.

## 2. Check what else could break

Do this for changes to stored data, sign-in, permissions, shared APIs, feature flags or major dependencies. Name the one or two facts that make the change safe. Prove each by running something. If you can't, mark it `unproven` in the PR.

## 3. Prove it

Run `./scripts/check`, and the repo's `verify-*` skill if it has one. Then the checker writes the proof from its own runs, so the reviewer can see that the change works.

Add one row for each thing the change should do, must not change or must never do. A small change may need only one.

| It should | What happened | Proof |
| :--- | :--- | :--- |
| Export every order | The file downloads with all 1,204 orders | Screenshot, query and row count |
| Refuse people without access | It returned "not found" and read nothing | Response and log lines |

- If people will see the change, add screenshots or a short video, before and after. Attach them to the PR, don't commit them.
- Put the details in a collapsed section: only what proves the row, and how to check it again.
- If you say something got better, such as faster or cheaper, compare before and after under the same conditions.
- Say what the checker tried to break and what it found.
- Say how the test setup differs from real use, and what wasn't checked.

## 4. Write the PR

Use the repo's template. Without one, use `What and why`, `Proof` and `How to test`. Add `Tradeoffs` or `Rollback` only when needed. Write it in plain words, short enough to read in a couple of minutes. Put long output in a collapsed section.

List any behavior that wasn't in the request, such as something copied from another project. Put work that must happen after merge in the team's tracker and link it.

If this change taught you something for the second time, run `../../correct/SKILL.md`.

## 5. For reviewers

- It solves the stated problem, and the proof supports every claim.
- A new developer could follow every changed file.
- The final commit passes `./scripts/check` and CI.
- A person approves changes to `scripts/check`, lint or type rules, CI, `CODEOWNERS` and the Rule Table.
