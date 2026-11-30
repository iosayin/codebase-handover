# Acme Shop: handover guide

> This is a worked example. Acme Shop, Northwind Payments and every name in it are fictional.

## What this guide describes

| | |
| --- | --- |
| Repository | `examples/acme-shop/repo` in the codebase-handover repository |
| Branch / commit | Not a git repository of its own; the files as they are in this folder |
| Written for | Someone taking over the shop who did not write it |
| Written by | An AI coding agent following `WORKFLOW.md`, checked with `codebase-handover verify all` |

## What runs in production

**Not determinable from code.** The repository contains a `docker-compose.yml` with an API,
a database and a cron container (docker-compose.yml:1-22), but nothing says whether production
uses this file, another orchestrator, or a managed database. See
[questions for the previous team](questions-for-previous-team.md).

## Out of scope

- The payment provider's own dashboard and account settings.
- Any infrastructure outside this repository (DNS, TLS, backups).

## How to read this guide

1. [System map](01-system-map.md): the parts and how they connect.
2. [Section plan](02-section-plan.md): how the files are split into chapters.
3. The chapters: [Orders](chapters/01-orders.md) and [Payments and platform](chapters/02-payments-and-platform.md).

Every claim about the code carries a `path:line` citation that `codebase-handover verify citations`
has checked against the files. The check proves the cited lines exist and that a named identifier
appears near them. It does not prove the explanation is right: open the citation when it matters.
