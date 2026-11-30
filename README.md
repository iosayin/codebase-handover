# codebase-handover

[![npm](https://img.shields.io/npm/v/codebase-handover?color=cb3837&logo=npm)](https://www.npmjs.com/package/codebase-handover) [![ci](https://github.com/iosayin/codebase-handover/actions/workflows/ci.yml/badge.svg)](https://github.com/iosayin/codebase-handover/actions/workflows/ci.yml) [![license](https://img.shields.io/github/license/iosayin/codebase-handover)](LICENSE) ![node](https://img.shields.io/badge/node-%E2%89%A520-339933?logo=node.js&logoColor=white) ![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)

**Have an AI coding agent write a handover guide to a codebase you did not write, then check the guide against the code instead of trusting it.**

<p align="center"><img src="https://raw.githubusercontent.com/iosayin/codebase-handover/main/docs/demo.gif" width="720" alt="Terminal demo on a fictional shop: scan the repository, check the section plan, catch one broken and one suspicious line citation in an AI-written guide, pass all checks on the fixed guide, and build the HTML page"></p>

```text
$ codebase-handover verify citations --out handover-broken
BROKEN     chapters/01-orders.md:62  app/orders/models.py:29-34  - line 34 is past the end of the file (30 lines)
SUSPICIOUS chapters/01-orders.md:79  app/orders/services.py:24  - `cancel_order` is 33 lines from 24 (window 3)
           text: ...paid order, `cancel_order` (app/orders/services.py:24) calls the provider's refu...
           why:  `cancel_order` is the nearest adjacent code span that occurs in the file (2 characters before the citation)
           `cancel_order` appears at app/orders/services.py:57

Citations: 62 total, 60 valid, 1 broken, 0 drift, 1 suspicious (window +/-3, drift up to 15)
39 of the valid citations had no identifier to check (only file and line range were checked)
```

`codebase-handover` is two things:

1. **A workflow** ([`WORKFLOW.md`](WORKFLOW.md), and a Claude Code skill in [`skills/codebase-handover/`](skills/codebase-handover/SKILL.md)) that walks an agent through scope, system map, questions for the previous team, a section plan and one chapter per section, with fixed templates.
2. **A small command-line tool** (Node.js 20+, no dependencies) that runs deterministic checks between those steps and bundles the result into one HTML page.

## Who it is for

People who inherit code they did not write:

- a founder taking over a product built by someone else,
- an engineer in their first week on an unfamiliar repository,
- a team receiving a project from an agency or from an earlier AI agent.

## How it differs from repo map / knowledge graph tools

Tools that build a repository map or a knowledge graph help an agent find its way around. This
one is about the document a person will read afterwards, and about not taking the model's word
for it:

- **Coverage**: every file is assigned to exactly one section, and each chapter is checked to
  mention every file of its section.
- **Citations**: every `path:line` in the guide is checked against the code; if a function name
  stands next to the citation, the tool checks that the name is actually near those lines.
- **Privacy**: the guide is scanned for e-mail addresses, IP addresses, key formats, high-entropy
  strings and your own deny-list before anyone shares it.

## Quick start

Nothing to install. With Node.js 20 or newer:

```sh
npx codebase-handover --help
```

The examples below write `codebase-handover` for short. Put `npx` in front, or install it once
with `npm install -g codebase-handover`.

Then, in the repository you are taking over:

```sh
codebase-handover scan . --out handover      # inventory.json + inventory.md
codebase-handover plan init --out handover   # sections.tsv skeleton
# ...the agent (or you) fills in sections.tsv and writes the chapters...
codebase-handover plan check --out handover
codebase-handover verify all --out handover --strict
codebase-handover build --out handover       # handover/index.html
```

To have Claude Code do the writing, copy
[`skills/codebase-handover/`](skills/codebase-handover/) from this repository into your skills
folder (for example `.claude/skills/` in the repository you are taking over) and ask it to write
a handover guide. Other
agents can be pointed at [`WORKFLOW.md`](WORKFLOW.md) and the templates.

## Commands

All commands only read the repository. Everything they write goes to `--out` (default
`./handover`). Every command has `--help`. Exit codes: `0` passed, `1` a check failed, `2` usage
or input error.

| Command | What it does |
| --- | --- |
| `scan [repo]` | Lists files (from git when inside a work tree: tracked plus untracked-but-not-ignored; otherwise a directory walk that skips `node_modules`, `.git`, `dist`, `build`, `vendor`, `.venv` and similar). Per file: path, bytes, lines (text only), kind (`code`, `config`, `docs`, `test`, `asset`, `other`) and language. Binary files are detected and not read as text. `--ignore <glob>` (repeatable), `--no-git`. |
| `plan init` | Writes `sections.tsv` (`section<TAB>path`) with an empty section column. |
| `plan check` | Unassigned files, files in more than one section, paths not in the inventory, malformed lines, files per section. `--max-files N` warns about large sections. |
| `verify coverage` | For each section, finds `chapters/<section>.md`, `chapters/<section>-*.md` or the same with a number prefix (`03-<section>.md`), and checks that every file of the section is mentioned by its full path. |
| `verify citations` | Finds `path:line`, `path:start-end` and lists such as `path:84,94-127` in every Markdown file under `--out`, in prose or code blocks; each part is checked, and an open-ended `path:183-` is broken. Only paths in the inventory count, so `http://host:8080` is not a citation. Checks that the file exists and the lines are inside it. Then an identifier check (see below): inside the range or within `--window` lines (default 3) is ok, within `--drift` lines (default 15) is **drift** with the nearest real line shown, further away is **suspicious**. `--strict` fails on broken and drift, `--strict=all` also on suspicious. Drift and suspicious results show the sentence around the citation and why that name was chosen. `--json` includes `ranges` and `distance` per citation. `--adjacent`, `--repo`. |
| `verify privacy` | Scans `.md`, `.txt` and `.tsv` files under `--out` for e-mail addresses (except reserved example domains), IPv4 addresses (except documentation ranges, loopback and netmasks), private key headers, common cloud and service key formats, credentials in URLs, long high-entropy strings (hex hashes, UUIDs, paths and identifiers are exempt), and the terms in `--deny-file` (one per line, case-insensitive). Prints `file:line:column` and a masked preview, never the value. |
| `verify all` | Coverage, citations and privacy, then one summary. |
| `build` | Bundles all Markdown under `--out` into `index.html`: contents sidebar, heading anchors, client-side search, light and dark theme via `prefers-color-scheme`, phone layout. Links between the Markdown files become in-page links. Loads nothing from the network. Mermaid blocks stay as labelled code unless you pass `--mermaid <file-or-url>` (a file is inlined; a URL is added as a script tag). |

## The workflow in short

Each step writes files, and the next step starts only when the check passes.

| Step | Output | Gate |
| --- | --- | --- |
| 1. Scope | `00-scope.md`: repository, branch, commit, reader; "not determinable from code" where production is unclear | commit recorded |
| 2. Inventory | `inventory.json`, `inventory.md` | `scan` |
| 3. System map | `01-system-map.md`: parts, where they live, how they start and deploy, every claim cited | `verify citations` |
| 4. Questions | `questions-for-previous-team.md`: only what an operator would know | - |
| 5. Section plan | `sections.tsv`, `02-section-plan.md`: 6-12 workflow-based sections | `plan check` |
| 6. Chapters | `chapters/NN-<section>.md` from a fixed template, one writer per section | `verify coverage`, `verify citations` |
| 7. Verification | | `verify all`, plus the orchestrator opening citations by hand |
| 8. Build | `index.html` | `build` |

The chapter template has these headings: what this part does (with a fictional example), who uses
it and where, end-to-end flow, data, states and transitions, background jobs, external services
and settings (variable names only), money, data and irreversible steps, fragile spots and suspects
(certain vs suspected), tests, try it yourself, file by file, glossary, open questions. The writer
brief ([`templates/writer-brief.md`](skills/codebase-handover/templates/writer-brief.md)) tells
each writer: read only, no secret values, no personal names, no guessing, every claim cited.

## Example

[`examples/acme-shop/`](examples/acme-shop/) is a small, entirely fictional shop (Python API,
PostgreSQL schema, a static storefront, a cron job, a fictional payment provider) with a
hand-written guide:

- `repo/`: the 21-file example repository.
- `handover/`: scope, system map, questions, section plan, two chapters, `sections.tsv`, and the
  built `index.html`. It passes `verify all --strict=all`.
- `handover-broken/`: a copy with one citation past the end of a file and one citation whose
  function name is not near the cited line.

Run from `examples/acme-shop/`:

```text
$ codebase-handover scan repo --out handover --no-git
Scanned 21 files (429 lines) via walk.

By kind:
  code              13 files      328 lines
  config             5 files       54 lines
  test               2 files       30 lines
  docs               1 file        17 lines
...

$ codebase-handover plan check --out handover
Sections: 2
  orders                          12 files
  payments-and-platform            9 files

plan check: OK

$ codebase-handover verify all --out handover-broken
...
== summary ==
coverage   OK      2 sections, 0 unmentioned files, 0 sections without a chapter
citations  FAILED  62 total, 1 broken, 0 drift, 1 suspicious, 39 with no identifier to check
privacy    OK      0 findings

$ echo Northwind > deny.txt
$ codebase-handover verify privacy --out handover --deny-file deny.txt
00-scope.md:3:40  deny-term          No******* (9 chars)
01-system-map.md:7:45  deny-term          No******* (9 chars)

Privacy: 2 finding(s) in 8 file(s) scanned
verify privacy: FAILED
```

## What it verifies, and what it does not

It verifies:

- that every inventoried file is assigned to exactly one section;
- that each chapter mentions every file of its section by full path;
- that each `path:line` citation names a file in the inventory that still exists, and lines that
  exist in it;
- that a function or variable name written in backticks before a citation occurs near the cited
  lines, for the citations where such a name can be found in the cited file;
- that the guide contains none of the patterns listed above for `verify privacy`.

It does **not** verify:

- that an explanation is correct. A citation can point at the right lines and the sentence next
  to it can still be wrong. The workflow asks the orchestrator to read a sample of citations for
  this reason;
- that nothing important is missing. Coverage only means each file is mentioned;
- run-time behaviour. Nothing is executed;
- citations written in other forms (`path#L10`, `path:L10`, bare file names without their
  directory, paths with spaces) - they are not recognised, and so not checked;
- secrets that do not match a pattern. The privacy scan is a safety net, not a guarantee. Use a
  deny-list with the names that matter to you, and read the guide before sharing it.

### How the identifier check works, and its limits

**This check is a heuristic. Some of its warnings will be false alarms, and every warning has to
be read by a person before anything is changed.** It is meant to point at citations worth
opening, not to decide which ones are wrong.

For each citation it looks for a function or variable name written in backticks *next to* the
citation. A code span counts only if it is adjacent:

- no other citation stands between the span and the citation;
- at most `--adjacent` characters (default 60) of text are in between;
- there is no sentence or clause break in between (`. `, `! `, `? `, `; `, ` - `);
- it is in the same table cell (no `|` in between).

If the citation itself is written in backticks, the search starts before that code span. Spans
that look like paths or file names, `ENV_VAR_NAMES`, names shorter than 3 characters and a short
list of generic words (`data`, `id`, `name`, `type`, `value`, `String`...) are skipped. The
remaining spans are tried nearest first, and the first one that occurs in the cited file as a
whole word, case-sensitive, is used (`connect` does not match `disconnect` or `Connect`).

A citation can list several parts (`path:84,94-127`). The distance is measured to the nearest
part, so the name may be in any of them.

- Inside a cited part, or within `--window` lines of either end of one: ok.
- Within `--drift` lines: **drift**. Most likely the code moved and the line number is stale; the
  nearest line where the name occurs is printed.
- Further away: **suspicious**. The citation may point at the wrong place, or the name may occur
  elsewhere in the file for an unrelated reason.
- No adjacent name that occurs in the cited file: the name is not checked. The citation counts
  as valid (file and lines exist) and shows up in the "no identifier to check" count. When that
  count is high, this check adds little.

Each drift or suspicious result prints about 80 characters of the sentence around the citation
and the reason that name was chosen, so you can decide quickly. "Valid" means "the lines exist,
and the adjacent name matched when there was one to compare"; it does not mean the citation was
checked against what the sentence says.

## Security and privacy

- The tool reads files and runs `git ls-files` / `git rev-parse`. It does not make network
  requests, does not execute code from the repository, and writes only to `--out`.
- `inventory.json` stores repository-relative paths. The repository location is stored only as a
  short relative path from the handover folder (`../repo`); when the two are far apart it is
  left out and you pass `--repo`.
- `verify privacy` never prints matched values.
- The generated `index.html` escapes all HTML in the Markdown, turns images into links, and
  neutralises `javascript:` and `data:` links.
- The guide you produce describes someone's system. Treat it as confidential until you have read
  it and run `verify privacy` with your own deny-list.

## Development

```sh
git clone https://github.com/iosayin/codebase-handover.git
cd codebase-handover
npm test    # node --test, no dependencies
```

The checks live in `src/`, one module each (`scan`, `plan`, `coverage`, `citations`, `privacy`,
`markdown`, `build`); `src/cli.mjs` wires them to the command line.

## See also

- [claude-code-notebook](https://github.com/iosayin/claude-code-notebook) keeps Claude Code's working notes across context compaction, which helps on a long guide-writing session.
- [agent-load-brake](https://github.com/iosayin/agent-load-brake) queues headless Claude Code sessions while the machine is overloaded, for when several chapter writers run in parallel.

## License

[MIT](LICENSE)
