# System map

```mermaid
flowchart LR
  browser[Storefront page\nweb/] -->|POST /api/orders| api[API\napp/main.py]
  api --> db[(PostgreSQL\norders, order_items)]
  api -->|create checkout, refund| provider[Northwind Payments\nfictional provider]
  provider -->|webhook payment.succeeded| api
  cron[cron container\nevery 5 min] -->|expire_unpaid| db
```

## Parts

| Part | What it does | Where | How it starts |
| --- | --- | --- | --- |
| Storefront | Static page with a cart kept in the browser and a checkout form | web/index.html:1-17, web/checkout.js:1-31 | Served by the API as static files (app/main.py:46) |
| API | FastAPI app: create order, read order, cancel, payment webhook | app/main.py:12-43 | `uvicorn app.main:app` in the container (Dockerfile:8) |
| Database | PostgreSQL with two tables, `orders` and `order_items` | migrations/001_init.sql:1-17 | `postgres:16` service; the migration runs on first start (docker-compose.yml:9-16) |
| Payment provider | Hosted checkout and refunds over HTTP | app/payments/client.py:10-39 | External service; base URL and key come from settings (app/settings.py:14-22) |
| Scheduled job | Marks orders pending longer than the TTL as expired | app/jobs/expire_unpaid.py:6-14 | The cron service runs it every 5 minutes (crontab:2, docker-compose.yml:17-22) |
| Queue | None found in the code | - | - |
| File storage | None found in the code | - | - |

## Deployment

The only deployment description in the repository is `docker-compose.yml` and the `Dockerfile`.
How and where production is deployed is **not determinable from code**.

## Configuration

Settings are read from environment variables in `load_settings` (app/settings.py:14). The names are
listed in `.env.example` (.env.example:2-6). No values are reproduced in this guide.
