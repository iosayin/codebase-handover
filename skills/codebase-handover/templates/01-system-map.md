# System map

```mermaid
flowchart LR
  user[Users] --> frontend[Front end]
  frontend --> backend[Back end]
  backend --> db[(Database)]
```

## Parts

One row per part. Use "None found in the code" when a kind of part does not exist, and
**Not determinable from code** when the code points at something it does not describe.

| Part | What it does | Where in the repository | How it starts / is deployed |
| --- | --- | --- | --- |
| Back end | | path:line | |
| Front end | | | |
| Database | | | |
| Queue / workers | | | |
| Scheduled jobs | | | |
| File storage | | | |
| External services | | | |

## Deployment

<Only what the code shows: build files, CI workflows, infrastructure-as-code, with citations.>

## Configuration

<Where settings are read, with citations. Variable NAMES only, never values.>
