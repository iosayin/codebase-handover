import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    database_url: str
    payment_api_url: str
    payment_api_key: str
    payment_webhook_secret: str
    order_ttl_minutes: int


def load_settings() -> Settings:
    """Read configuration from environment variables. Missing values fail fast."""
    return Settings(
        database_url=os.environ["DATABASE_URL"],
        payment_api_url=os.environ["PAYMENT_API_URL"],
        payment_api_key=os.environ["PAYMENT_API_KEY"],
        payment_webhook_secret=os.environ["PAYMENT_WEBHOOK_SECRET"],
        order_ttl_minutes=int(os.environ.get("ORDER_TTL_MINUTES", "30")),
    )
