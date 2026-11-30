"""Expire orders that stayed pending longer than ORDER_TTL_MINUTES. Run by cron every 5 minutes."""
from app.db import connect
from app.settings import load_settings


def expire_unpaid() -> int:
    ttl = load_settings().order_ttl_minutes
    with connect() as conn:
        cur = conn.execute(
            "UPDATE orders SET status = 'expired' "
            "WHERE status = 'pending' AND created_at < now() - make_interval(mins => %s)",
            (ttl,),
        )
        return cur.rowcount


if __name__ == "__main__":
    print(f"expired {expire_unpaid()} orders")
