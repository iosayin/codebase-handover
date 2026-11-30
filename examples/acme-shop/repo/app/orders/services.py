from app.db import connect
from app.orders.models import Order, OrderStatus, can_transition
from app.payments.client import PaymentClient


class InvalidTransition(Exception):
    pass


def create_order(customer_email: str, items: list[dict]) -> Order:
    total = sum(item["unit_cents"] * item["quantity"] for item in items)
    with connect() as conn:
        row = conn.execute(
            "INSERT INTO orders (customer_email, total_cents, status) "
            "VALUES (%s, %s, 'pending') RETURNING id",
            (customer_email, total),
        ).fetchone()
        for item in items:
            conn.execute(
                "INSERT INTO order_items (order_id, sku, quantity, unit_cents) "
                "VALUES (%s, %s, %s, %s)",
                (row[0], item["sku"], item["quantity"], item["unit_cents"]),
            )
    return Order(id=row[0], customer_email=customer_email, total_cents=total, status=OrderStatus.PENDING)


def load_order(order_id: int) -> Order:
    with connect() as conn:
        row = conn.execute(
            "SELECT id, customer_email, total_cents, status, payment_id FROM orders WHERE id = %s",
            (order_id,),
        ).fetchone()
    if row is None:
        raise KeyError(order_id)
    return Order(row[0], row[1], row[2], OrderStatus(row[3]), row[4])


def set_status(order: Order, target: OrderStatus) -> Order:
    if not can_transition(order.status, target):
        raise InvalidTransition(f"{order.status.value} -> {target.value}")
    with connect() as conn:
        conn.execute("UPDATE orders SET status = %s WHERE id = %s", (target.value, order.id))
    order.status = target
    return order


def mark_paid(order_id: int, payment_id: str) -> Order:
    order = load_order(order_id)
    if order.status == OrderStatus.PAID:
        return order  # webhook retries arrive more than once
    with connect() as conn:
        conn.execute("UPDATE orders SET payment_id = %s WHERE id = %s", (payment_id, order_id))
    order.payment_id = payment_id
    return set_status(order, OrderStatus.PAID)


def cancel_order(order_id: int, client: PaymentClient | None = None) -> Order:
    """Cancel a pending order, or refund and cancel a paid one."""
    order = load_order(order_id)
    if order.status == OrderStatus.PAID:
        # Refund first: if the refund call fails the order stays paid.
        (client or PaymentClient.from_settings()).refund(order.payment_id, order.total_cents)
        return set_status(order, OrderStatus.REFUNDED)
    return set_status(order, OrderStatus.CANCELLED)
