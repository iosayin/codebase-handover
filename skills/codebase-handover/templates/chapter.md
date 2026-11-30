# <Section title>

Commit: <hash>. Every claim below is cited as `path:line` or `path:start-end`.

## What this part does

<Plain language, no jargon. Then one short fictional example that walks through it, with
invented names and data.>

## Who uses it and where

<Roles (customer, staff, admin, another system) and the screens, routes or commands they use.>

## End-to-end flow

```mermaid
sequenceDiagram
  participant A as <Actor>
  participant B as <Component>
  A->>B: <step>
```

1. <Step, with citation>
2. <Step, with citation>

## Data

| Table / collection / file | Key fields | Defined at |
| --- | --- | --- |

<Mark personal data.>

## States and transitions

<States, allowed transitions and where they are enforced. "None" if the part has no state.>

## Background jobs

<Schedulers, workers, queues, retries. "None found in the code" if there are none.>

## External services and settings

<Each external service and the environment variable NAMES it needs. Never values.>

## Money, data and irreversible steps

<Anything that charges, refunds, sends messages, deletes or overwrites data, or cannot be undone.>

## Fragile spots and suspects

**Certain (read in the code):**

- <Finding, citation>

**Suspected (not confirmed):**

- <Finding, citation, and what would confirm it>

## Tests

<What is tested, what is not, how to run them.>

## Try it yourself

<Safe steps for a local or staging environment. Never production.>

## File by file

Every file assigned to this section, by full path.

| File | Role |
| --- | --- |

## Glossary

- **<Term>**: <meaning in this codebase>

## Open questions

- <What the code could not answer for this part>
