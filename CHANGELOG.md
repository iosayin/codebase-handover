# Changelog

## 0.1.0 - 2026-11-30

First version.

- `scan`: file inventory from git or a directory walk, with kind and language per file.
- `plan init` / `plan check`: one section per file, checked against the inventory.
- `verify coverage`: each chapter mentions every file of its section.
- `verify citations`: `path:line` and `path:start-end` checked against the code, with an
  optional identifier-near-the-lines check.
- `verify privacy`: pattern scan for e-mail, IPv4, key formats, high-entropy strings and a
  deny-list, with masked output.
- `verify all`, `build` (self-contained HTML).
- Claude Code skill, agent-neutral `WORKFLOW.md`, templates, and a fictional worked example.

### Identifier check (citations)

- Candidates are the inline code spans before a citation on the same line, nearest first; the
  first one that occurs in the cited file is used. If none occurs, the citation is valid but
  counted as "no identifier to check" (`unchecked`) instead of being reported as suspicious.
- Paths, file names, `ENV_VAR_NAMES`, names under 3 characters and a small stop list of generic
  words are not used as candidates.
- New `drift` status: the name is outside `--window` but within `--drift` lines (default 15);
  the nearest line is suggested. Further away stays `suspicious`.
- Ranges: a name anywhere inside `a-b` is ok; the window applies to both ends.
- Whole-word, case-sensitive matching.
- `--strict` fails on broken and drift; `--strict=all` also on suspicious. JSON output has
  `distance`, `checked`, `candidates`, and the totals `drift` and `unchecked`.
- Line lists: `path:84,94-127` and `path:13, 21-27` are one citation with several parts (`ranges`
  in JSON). Each part is checked for existence and bounds; the name may be near any part.
  An open-ended `path:183-` is broken.
- Adjacency rule: a code span is a candidate only if no other citation, no more than
  `--adjacent` characters (default 60), no sentence or clause break and no table cell boundary
  stand between it and the citation. A citation written in backticks looks before its own span.
- Drift and suspicious results print an excerpt of the sentence and why the name was chosen.
- README states plainly that the name check is a heuristic and every warning needs reading.
