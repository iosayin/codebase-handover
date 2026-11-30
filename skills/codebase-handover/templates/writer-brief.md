# Writer brief: chapter "<section>"

You are writing one chapter of a handover guide for someone who did not write this code.

- Repository: <path>, commit <hash>
- Section: `<section>`
- Files in this section (all of them must appear in the file-by-file table, by full path):

```text
<paste the paths from sections.tsv for this section>
```

- Template: `templates/chapter.md`. Keep every heading, in the same order. Write "None" or
  "None found in the code" rather than dropping a heading.
- Output: `handover/chapters/<NN>-<section>.md`

## Rules

1. **Read only.** Do not modify, format, install, migrate, build or run anything that changes
   state. Reading files and running read-only commands (`git log`, `grep`) is fine.
2. **No secret values.** Never copy a password, token, key, connection string or the content of
   `.env`-style files. Name the variable, not its value.
3. **No personal names.** Refer to roles ("the previous lead", "the payment provider's
   support"), not to people. Do not copy e-mail addresses, phone numbers or customer data you
   find in code, fixtures or history.
4. **No guessing.** If the code does not show something, write **Not determinable from code**
   and add it to Open questions. Do not fill gaps with what such systems usually do.
5. **Every claim is cited** as `path:line` or `path:start-end`, using the repository-relative
   path exactly as in `sections.tsv`. When a sentence is about a function, class or variable,
   put its name in backticks directly before the citation, in the same clause and table cell
   (`cancel_order` (path:57)), so the checker can confirm the name is near the cited lines.
   Several places in one file can be cited together: `path:84,94-127`. Do not write open-ended
   ranges such as `path:183-`.
6. **Separate certain from suspected.** "Certain" means you read it in the code. "Suspected"
   means you inferred it; say what would confirm it.
7. **Example data is invented.** Use fictional people, companies and values.
8. **Report back** a list of the citations you are least sure of. The orchestrator will open them.

## Before you hand in

```sh
codebase-handover verify citations --out handover
codebase-handover verify coverage --out handover
```

Both must pass for your chapter. Fix broken citations by opening the file and finding the real
line; do not delete a claim just to make the check pass unless the claim was wrong.
