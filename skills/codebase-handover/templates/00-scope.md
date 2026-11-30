# <Project name>: handover guide

## What this guide describes

| | |
| --- | --- |
| Repository | <name or URL as the reader knows it> |
| Branch | <branch> |
| Commit | <full commit hash the guide was written against> |
| Date written | <YYYY-MM-DD> |
| Written for | <who takes over: founder, new engineer, incoming team> |
| Written by | <agent and model, or person>, checked with `codebase-handover verify all` |

## What runs in production

<What the code shows about deployment, with `path:line` citations. If the repository does not
say what is live, write **Not determinable from code** and add a question for the previous team.>

## Out of scope

- <Systems, repositories or accounts this guide does not cover>

## How to read this guide

1. System map
2. Section plan
3. Chapters, one per section

Every claim about the code carries a `path:line` citation checked by `codebase-handover verify
citations`. The check proves the lines exist and that a named identifier is near them; it does
not prove the explanation is right.
