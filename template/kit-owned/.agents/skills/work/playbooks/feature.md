<!-- managed by eng-playbook, edit upstream -->

# Playbook: Feature

1. **Find the closest thing that exists** and trace how it works. For UI, reuse its components, layout and interactions. Redesign only when asked.
2. **Design it.** Start from the caller or user: what do they do and see, including loading, empty and error states? Then choose the types or tables. If the current design forces special cases, use the simplest one that fits both. For a new table, service or custom check, show the owner a short design before building.
3. **Build and check** with `playbooks/build-and-check.md`. Make the smallest clean change, with tests for what users can see and for errors at the edges.
4. **Prove it works** on the real thing: the new behavior and what must stay the same. For UI, compare screens in the same state and size.

More than one PR? Start with `playbooks/large-work.md`. Finish with `playbooks/opening-a-pr.md`.
