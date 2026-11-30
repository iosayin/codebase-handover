---
name: codebase-handover
description: Write a verified handover guide to a codebase for someone who did not write it (new owner, new engineer, incoming team). Produces scope, system map, questions for the previous team, a section plan and one chapter per section, each gated by deterministic checks (file coverage, file:line citation checks, privacy scan), then bundles them into one HTML page. Use when asked to document, explain or hand over an existing repository.
---

# Codebase handover

You orchestrate the writing of a handover guide and keep it honest. The guide is for a reader
who did not write the code. Your writers' reports are not evidence; the `codebase-handover`
checks and your own reading of cited lines are.

## Tool

Use the `codebase-handover` command if it is on PATH. Otherwise run it from a checkout:
`node <checkout>/bin/codebase-handover.mjs`. It needs Node.js 20+ and has no dependencies. It
only reads the repository and writes to `--out` (default `./handover`).

## Hard rules

- Read only: do not edit, format, install, migrate, build, deploy or run state-changing commands.
- Never copy secret values (keys, passwords, tokens, connection strings, `.env` contents).
  Variable names only.
- No personal names, e-mail addresses or customer data. Use roles. Example data is fictional.
- No guessing. Write **Not determinable from code** and add a question for the previous team.
- Record the commit hash at the top of the guide.
- If you are given access to live systems: read-only commands only, no secret values, note what
  you looked at in the scope.

## Steps and gates

Do the steps in order. Do not start a step until the previous gate passes.

1. **Scope** -> `handover/00-scope.md` from `templates/00-scope.md`. Record repository, branch,
   `git rev-parse HEAD`, reader, out-of-scope items. If what runs in production is unclear, say so.
2. **Inventory**: `codebase-handover scan <repo> --out handover`. Gate: exit 0.
3. **System map** -> `handover/01-system-map.md` from `templates/01-system-map.md`. Every claim
   cited as `path:line`. Gate: `codebase-handover verify citations --out handover` has 0 broken.
4. **Questions** -> `handover/questions-for-previous-team.md` from the template: only what an
   operator would know (manual work, scripts outside the repo, env value sources, production
   shape, account ownership, backups), one line of reason each.
5. **Section plan**: `codebase-handover plan init --out handover`, then assign every file to
   one of 6-12 workflow-based sections in `handover/sections.tsv` and write
   `handover/02-section-plan.md`. Gate: `codebase-handover plan check --out handover` exits 0.
6. **Chapters** -> `handover/chapters/NN-<section>.md` from `templates/chapter.md`, all headings
   kept. Prefer one sub-agent per section, a few at a time. Give each the brief in
   `templates/writer-brief.md` with the section's file list pasted in. When a writer returns,
   run `verify coverage` and `verify citations` before accepting the chapter.
7. **Verify**: `codebase-handover verify all --out handover --strict` (add `--deny-file` with
   client, product and people names if you have them). A chapter with broken or drift citations is
   not done; read each suspicious one and fix or rephrase it. Then open at least three citations per chapter yourself and read the cited lines
   against the sentence; fix what does not match.
8. **Build**: `codebase-handover build --out handover`. Tell the user where `index.html` is.

## Reporting to the user

Report the commit the guide describes, the check results as printed by the tool (not
paraphrased into "all good"), the open questions for the previous team, and anything you could
not determine. Do not claim the explanations are verified; the checks verify references, not
meaning.
