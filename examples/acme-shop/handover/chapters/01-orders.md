# Orders

## What this part does

A customer fills a cart on the storefront and presses **Pay**. The API stores an order as
`pending`, asks the payment provider for a checkout page and sends the customer there. When
the provider reports a successful payment the order becomes `paid`. A pending order that is not
paid within the TTL becomes `expired`.

*Example (fictional):* Dana orders two mugs at 12.00 each. An order with `total_cents = 2400`
is created as `pending`; Dana pays; the webhook marks it `paid`. Had Dana closed the tab, the
cron job would have marked it `expired` within about 35 minutes.

## Who uses it and where

- Customers: the storefront page (web/index.html:1-17) and its script (web/checkout.js:14-28).
- Support staff: `POST /api/orders/{id}/cancel` (app/main.py:28-34). No admin interface was found.

## End-to-end flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as Database
  participant P as Payment provider
  B->>A: POST /api/orders (email, items, return_url)
  A->>D: insert order (pending) and items
  A->>P: create checkout
  P-->>A: redirect_url
  A-->>B: checkout_url
  B->>P: customer pays
  P->>A: webhook payment.succeeded
  A->>D: status = paid
```

1. The form submit handler `submitCheckout` posts the cart to `/api/orders` (web/checkout.js:14-21).
2. `post_order` creates the order and a checkout (app/main.py:13-16).
3. `create_order` sums the line items and inserts the order and its items in one transaction (app/orders/services.py:10-24).
4. The browser is sent to the provider's checkout URL (web/checkout.js:26-27).
5. On success the webhook calls `mark_paid` (app/orders/services.py:47-54); see the payments chapter.

## Data

| Table | Key columns | Defined at |
| --- | --- | --- |
| `orders` | `id`, `customer_email`, `total_cents`, `status`, `payment_id`, `created_at` | migrations/001_init.sql:1-8 |
| `order_items` | `order_id`, `sku`, `quantity`, `unit_cents` | migrations/001_init.sql:10-15 |

`customer_email` is personal data. `status` is free text in the database; the allowed values are
only enforced in Python (app/orders/models.py:5-10).

## States and transitions

```text
pending --> paid --> refunded
pending --> cancelled
pending --> expired
```

The allowed moves are in `TRANSITIONS` (app/orders/models.py:14-17) and checked by
`can_transition` (app/orders/models.py:29-30). `set_status` raises `InvalidTransition` for
anything else (app/orders/services.py:38-40).
Every status change in this file goes through `set_status` (app/orders/services.py:38-44, 54, 63-64).

## Background jobs

`expire_unpaid` sets `pending` orders older than `ORDER_TTL_MINUTES` to `expired`
(app/jobs/expire_unpaid.py:6-14). It is run every 5 minutes from cron; see the payments and platform chapter.

## External services and settings

- `DATABASE_URL`, read by `connect` (app/db.py:9-11).
- `ORDER_TTL_MINUTES`, read by `expire_unpaid` (app/jobs/expire_unpaid.py:7).

## Money, data and irreversible steps

- **Order total comes from the browser.** `create_order` multiplies `unit_cents` sent by the client (app/orders/services.py:11); the cart comment says prices come from the page (web/checkout.js:1). A customer can change the price they pay.
- On a paid order, `cancel_order` (app/orders/services.py:60-63) calls the provider's refund before changing the status.

## Fragile spots and suspects

**Certain (read in the code):**

- Client-supplied prices, as above.
- `expire_unpaid` updates rows with raw SQL (app/jobs/expire_unpaid.py:9-13), so the transition table is not consulted.

**Suspected (not confirmed by running anything):**

- A payment that succeeds after the order expired: `mark_paid` calls `set_status` (app/orders/services.py:54), which rejects `expired -> paid`. The webhook would then fail and the customer may have paid for an expired order.
- `status` has no database constraint, so a typo in SQL elsewhere would not be caught (migrations/001_init.sql:5).

## Tests

`tests/test_orders.py` checks the transition table only (tests/test_orders.py:4-16). No test touches
the database, the API routes or the storefront.

## Try it yourself

1. `cp .env.example .env` and start the stack: `docker compose up --build`.
2. Create an order: `curl -X POST localhost:8000/api/orders -H 'Content-Type: application/json' -d '{"email":"dana@example.com","items":[{"sku":"MUG","quantity":2,"unit_cents":1200}],"return_url":"http://localhost:8000/"}'`.
3. Read it back with `curl localhost:8000/api/orders/1` and watch it turn `expired` after the TTL.

## File by file

| File | Role |
| --- | --- |
| README.md | Short project description and local run instructions |
| app/__init__.py | Package marker |
| app/db.py | `connect` context manager: one connection per call, commit or roll back |
| app/main.py | API routes and static file mount |
| app/jobs/expire_unpaid.py | Scheduled expiry of unpaid orders |
| app/orders/models.py | `OrderStatus`, `Order` and the transition table |
| app/orders/services.py | Create, load, pay, cancel orders |
| migrations/001_init.sql | Initial schema |
| tests/test_orders.py | Transition table tests |
| web/index.html | Storefront page |
| web/checkout.js | Cart rendering and checkout submit |
| web/styles.css | Storefront styles |

## Glossary

- **TTL**: how long an order may stay `pending` before it is expired.
- **Checkout URL**: the provider-hosted payment page the customer is redirected to.

## Open questions

- Should prices be looked up on the server? (Product decision; see "Money" above.)
- See also [questions for the previous team](../questions-for-previous-team.md).
