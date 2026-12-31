<!-- managed by eng-playbook, edit upstream -->

# Playbook: Refactoring

The structure changes. The behavior doesn't. If you find a bug or a missing feature, handle it in its own PR.

1. **Pin today's behavior** with a test, saved output or a live check before moving code. For UI, include the screens and states you could affect.
2. **Remove first.** Delete dead code, needless wrappers and unused options.
3. **Move in small steps with `playbooks/build-and-check.md`.** Keep the pinned checks and `./scripts/check` green after each one. For many similar edits, do one by hand, then write a script for the rest. Look for old names in text, config and docs.
4. **Prove nothing changed.** Compare old and new on the same input.
5. **Check it was worth it.** The code should be easier to follow. If it isn't, undo it.

Finish with `playbooks/opening-a-pr.md`.
