<!-- managed by eng-playbook, edit upstream -->

# Playbook: Large Work

Use this when the work needs more than one PR.

1. **Settle open questions first.** Try them with `playbooks/prototype.md`. Ask the owner only about product choices.
2. **List the PRs in order.** For each one: what changes, what it depends on and how you'll prove it works. Put the riskiest unknown first. Keep each PR small enough to review in one sitting. About 500 changed lines is a good size, not counting lockfiles or generated files.
   - Split the work so each PR does something people can see or use, when you can. If a PR has nothing to show yet, prove its own part and name the PR that will show it. That PR proves the whole journey.
   - Start each PR from main when you can. If one needs another that isn't merged yet, stack it on that PR and say so at the top. When a lower PR changes, update the ones above and check their proof again.
3. **Stop and get a yes** on the list before writing code.
4. **Do one PR at a time** with the matching playbook. If the plan changes, update the list and say so.
