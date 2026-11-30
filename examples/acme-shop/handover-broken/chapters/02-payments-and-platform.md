# Payments and platform

## What this part does

Talks to the payment provider (create a checkout, issue a refund), receives its webhooks, reads
settings from the environment, and packages everything into containers.

*Example (fictional):* when Dana pays, the provider calls `POST /api/payments/webhook` with a
signed body. The signature is checked and order 1 is marked paid.

## Who uses it and where

- The payment provider, through the webhook route (app/main.py:37-43).
- Operators, through `docker compose` and the environment file.

## End-to-end flow

1. `PaymentClient.from_settings` builds a client from the environment (app/payments/client.py:20-23).
2. `create_checkout` posts to `/checkouts` and returns `redirect_url` (app/payments/client.py:25-33).
3. The provider calls the webhook; `handle_event` checks the signature with `verify_signature` (app/payments/webhooks.py:13-16).
4. For `payment.succeeded`, `mark_paid` is called with the order reference (app/payments/webhooks.py:17-19).

## Data

No tables of its own. The provider's `payment_id` is stored on the order (app/orders/services.py:52).

## States and transitions

See the orders chapter. Webhook outcomes are `rejected`, `paid` or `ignored` (app/payments/webhooks.py:16-21).

## Background jobs

The crontab file runs the expiry job every 5 minutes (crontab:2) in the cron service (docker-compose.yml:17-22).

## External services and settings

Settings are loaded by `load_settings` (app/settings.py:14-22). Variable names only:
`DATABASE_URL`, `PAYMENT_API_URL`, `PAYMENT_API_KEY`, `PAYMENT_WEBHOOK_SECRET`, `ORDER_TTL_MINUTES`
(.env.example:2-6).

## Money, data and irreversible steps

- `refund` sends money back and cannot be undone from this code (app/payments/client.py:35-39).
- No idempotency key is sent with refunds; the code comment says a retry can refund twice (app/payments/client.py:36).

## Fragile spots and suspects

**Certain:**

- Refund without an idempotency key, as above.
- Failed and disputed payment events are ignored (app/payments/webhooks.py:20-21).

**Suspected:**

- The webhook handler parses the JSON body separately from the bytes it verifies (app/main.py:39-40). This looks consistent but has no test.
- The compose file hard-codes a placeholder database password (docker-compose.yml:13); whether production uses it is unknown.

## Tests

`tests/test_payments.py` checks `verify_signature` both ways (tests/test_payments.py:7-14). The
HTTP client is not tested, although `respx` is listed as a test dependency (pyproject.toml:13).

## Try it yourself

1. Compute a signature for a test body with any secret, set `PAYMENT_WEBHOOK_SECRET` to the same secret, and post it to `/api/payments/webhook` with an `x-signature` header.
2. Change one byte of the body and confirm the API answers 401 (app/main.py:41-42).

## File by file

| File | Role |
| --- | --- |
| .env.example | Names of the environment variables |
| Dockerfile | Image for the API and cron containers |
| app/payments/client.py | HTTP client for the provider: checkout and refund |
| app/payments/webhooks.py | Webhook signature check and event handling |
| app/settings.py | Settings from environment variables |
| crontab | Schedule for the expiry job |
| docker-compose.yml | Local stack: api, db, cron |
| pyproject.toml | Python package metadata and dependencies |
| tests/test_payments.py | Signature tests |

## Glossary

- **Webhook**: an HTTP call from the provider to the shop when something happens to a payment.
- **Idempotency key**: a value sent with a request so the provider can ignore duplicates.

## Open questions

- Who should handle disputed payments, given the code ignores them?
