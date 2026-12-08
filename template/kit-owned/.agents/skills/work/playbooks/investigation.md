<!-- managed by eng-playbook, edit upstream -->

# Playbook: Investigation

Investigation requests are strictly read-only. Deliver a cited explanation or tradeoffs recommendation without editing files.

## Steps

1. **Trace current behavior from source:** Read entry points, runtime flow, core types, and non-obvious edge cases. Cite exact `file:line` paths.
2. **Check history when rationale matters:** Read `git log`, `git blame`, and PR descriptions/threads (`gh pr view`) for the files involved. Quote what authors actually wrote, label your own inferences explicitly as inferences, and state plainly when the record does not answer why.
3. **Separate evidence from hypotheses:** List what you directly observed (code paths, logs, commits, reproduced output) separately from your hypotheses.
4. **For options or design choices:** Return a short tradeoffs table and a clear recommendation. If an open question can be settled by a quick throwaway experiment instead of guessing, say so.

## Done

State the answer plainly, name the files/commits/data inspected, and stop without editing code. For "are we sure?" questions, give your real judgment with reasons and push back if the premise itself is wrong. Once findings point to a fix, switch to `playbooks/bug-fix.md` or `playbooks/feature.md`.
