# Section plan

The repository is small, so it is split into two sections. Every file is in exactly one section
(`codebase-handover plan check` passes on `sections.tsv`).

| Section | Chapter | Files | Why together |
| --- | --- | ---: | --- |
| `orders` | [Orders](chapters/01-orders.md) | 12 | The order life cycle from cart to expiry, including the API routes and the schema |
| `payments-and-platform` | [Payments and platform](chapters/02-payments-and-platform.md) | 9 | Talking to the payment provider, settings, and how the containers are built and started |
