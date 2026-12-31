<!-- managed by eng-playbook, edit upstream -->

# Playbook: Bug Fix

Every line you ship must come from something you saw happen. A change that "might help" is a guess, so leave it out.

1. **Reproduce it** where it happens, before changing code. Save the exact output.
2. **Find the cause.** Go back to the first place that went wrong. List the possible causes and rule them out by running things. Undo any change whose idea turned out wrong.
3. **Write a failing test** if there's a cheap way. Make sure it fails for the right reason. Otherwise keep the steps that show the bug.
4. **Fix it with `playbooks/build-and-check.md`.** Make the smallest fix for the cause, and look for the same bug elsewhere.
5. **Run the same steps again** in the same place. A pass somewhere else doesn't count.
6. **Commit the failing test first**, then the fix, in the same PR.

Finish with `playbooks/opening-a-pr.md`.
