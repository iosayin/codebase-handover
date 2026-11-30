CREATE TABLE orders (
    id             BIGSERIAL PRIMARY KEY,
    customer_email TEXT        NOT NULL,
    total_cents    INTEGER     NOT NULL CHECK (total_cents >= 0),
    status         TEXT        NOT NULL DEFAULT 'pending',
    payment_id     TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE order_items (
    order_id   BIGINT  NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    sku        TEXT    NOT NULL,
    quantity   INTEGER NOT NULL CHECK (quantity > 0),
    unit_cents INTEGER NOT NULL CHECK (unit_cents >= 0)
);

CREATE INDEX orders_status_created_idx ON orders (status, created_at);
