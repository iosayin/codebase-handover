# Handover workflow

A step-by-step procedure for an AI coding agent (or a person) to write a handover guide to a
codebase, with deterministic checks between the steps. It is written for any agent that can read
files and run shell commands. The Claude Code skill in `skills/codebase-handover/` follows the
same steps.

The reader of the guide did not write the code: a founder taking over a company, an engineer on
their first week, a team receiving a project from an agency or from another agent.

## Principles

- **The model's report is not evidence. The checks are.** A chapter is done when the
  `codebase-handover` checks pass and the orchestrator has opened a sample of its citations,
  not when a writer says it is done.
- **Read only.** Nothing in this workflow changes the repository, a database or a live system.
- **No secret values, no personal names.** Variable names yes, values never. Roles, not people.
- **No guessing.** What the code does not show is written as **Not determinable from code** and
  becomes a question for the previous team.
- **Pin the commit.** The guide states, at the top, which commit it describes.

## Tooling

`codebase-handover` is a Node.js (20+) command with no dependencies. From a checkout of this
repository you can run `node bin/codebase-handover.mjs <command>`, or `npm link` once to get a
`codebase-handover` command on your PATH. All commands only read the repository and write to the
handover folder (`--out`, default `./handover`).

Templates live in `skills/codebase-handover/templates/`.

## Steps

Each step produces files. Do not start a step before the previous step's gate passes.

### 1. Scope -> `handover/00-scope.md`

Write down: repository, branch, full commit hash, date, who the guide is for, and what is out of
scope. If it is unclear what runs in production, say so plainly; do not infer it from a
`docker-compose.yml`.

Gate: the commit hash is recorded (`git rev-parse HEAD`), or the scope says why there is none.

### 2. Inventory -> `handover/inventory.json`, `handover/inventory.md`

```sh
codebase-handover scan . --out handover
```

In a git work tree the file list comes from git; otherwise the directory is walked and the usual
build and dependency folders are skipped. Add `--ignore <glob>` for generated or vendored code you
decide to leave out, and say so in the scope.

Gate: the command exits 0 and the totals look plausible for the repository.

### 3. System map -> `handover/01-system-map.md`

List the parts: back end, front end, database, queues and workers, scheduled jobs, file storage,
external services. For each: what it does, where it is in the repository, how it starts and how
it is deployed. Every claim gets a `path:line` citation. Parts the code refers to but does not
describe are marked **Not determinable from code**. A diagram (mermaid) is encouraged.

Gate: `codebase-handover verify citations --out handover` reports 0 broken.

### 4. Questions for the previous team -> `handover/questions-for-previous-team.md`

Only what someone who operated the system would know: manual steps, scripts that are not in the
repository, where production values of environment variables come from, the real shape of
production, who owns which account, backups and restores. One line of reason under each question.

### 5. Section plan -> `handover/sections.tsv`, `handover/02-section-plan.md`

```sh
codebase-handover plan init --out handover
# fill in the section column: every file in exactly one section
codebase-handover plan check --out handover --max-files 60
```

Choose 6-12 sections by business workflow (ordering, billing, onboarding, reporting...), not by
folder. Shared infrastructure (config, CI, build) can be its own section. Section names are
lowercase with dashes; they become chapter file names.

Gate: `plan check` exits 0 (no unassigned files, no file in two sections, no unknown paths).

### 6. Chapters -> `handover/chapters/NN-<section>.md`

One chapter per section, from `templates/chapter.md`, with these headings in this order:
what this part does (plain language, with a fictional example) · who uses it and where ·
end-to-end flow (numbered, with a diagram) · data · states and transitions · background jobs ·
external services and settings (variable names only) · money, data and irreversible steps ·
fragile spots and suspects (certain vs suspected) · tests · try it yourself · file by file ·
glossary · open questions.

One sub-agent per section is a good fit; run a few at a time, not all at once. Give each writer
the brief in `templates/writer-brief.md` with its file list filled in. The brief's rules are:
read only, no secret values, no personal names, no guessing, every claim cited, and the writer's
line numbers are checked, not trusted.

Gate, per chapter: `verify coverage` lists no missing files for the section, `verify citations`
lists no broken citations in the chapter.

### 7. Verification

```sh
codebase-handover verify all --out handover --strict --deny-file my-deny-list.txt
```

- **coverage**: each chapter mentions every file of its section by full path.
- **citations**: every `path:line` (or list such as `path:84,94-127`) points at an existing file
  and existing lines; when a name in backticks right next to it occurs in the cited file, it must be within `--window` lines of the range.
  Up to `--drift` lines away is reported as drift (stale line number, nearest line shown),
  further away as suspicious. `--strict` fails on drift, `--strict=all` also on suspicious.
- **privacy**: no e-mail addresses, IP addresses, key formats, high-entropy strings or deny-list
  terms in the guide.

A chapter with broken or drift citations is not done; fix drift by moving to the line the tool
suggests after reading it. The name check is a heuristic and some warnings are false alarms, so every warning is read before
anything is changed. Suspicious citations are checked by hand: fix them, or rephrase so the
name in backticks is the one the citation is about. Look at the "no identifier to check" count
too: those citations were only checked for existence. In addition, the orchestrator opens a few citations from every chapter and
reads the cited lines against the sentence, because the checks cannot tell whether an
explanation is correct.

The deny-list is a plain text file, one term per line: the client's name, product names, people's
names, internal host names. Keep it outside the handover folder.

### 8. Build -> `handover/index.html`

```sh
codebase-handover build --out handover
```

One self-contained HTML file: contents, search, light and dark theme, readable on a phone. It loads
nothing from the network. Mermaid blocks stay as code unless you pass `--mermaid <file-or-url>`.

## Looking at live systems

Sometimes the code is not enough and the agent is allowed to look at a running system or a cloud
account. Then:

- Use read-only credentials or read-only commands only (`describe`, `list`, `get`, `logs`).
- Do not read secret values (secret managers, `.env` files on servers, environment of running
  processes). Record that a secret exists and its name.
- Do not copy customer data, even into notes.
- Write down in the scope which systems were looked at, when, and with what access.

## What the checks do not tell you

The checks prove that files are covered, that cited lines exist, that named identifiers are near
them and that common secret patterns are absent. They do not prove that the explanation is right,
that nothing important was left out, or that the code behaves as described at run time. Treat the
guide as a map with references, and open the references before acting on anything that matters.
