# Acme Shop

A small storefront: customers put items in a cart, check out, and pay through
Northwind Payments (a fictional payment provider). Orders that are not paid
within 30 minutes are expired by a scheduled job.

## Run locally

    cp .env.example .env
    docker compose up --build

The API listens on port 8000. The static storefront is served from `web/`.

## Tests

    pip install -e .[test]
    pytest
