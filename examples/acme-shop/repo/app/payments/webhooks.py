import hashlib
import hmac

from app.orders.services import mark_paid
from app.settings import load_settings


def verify_signature(body: bytes, signature: str, secret: str) -> bool:
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def handle_event(body: bytes, signature: str, event: dict) -> str:
    """Process one webhook call from the payment provider."""
    if not verify_signature(body, signature, load_settings().payment_webhook_secret):
        return "rejected"
    if event.get("type") == "payment.succeeded":
        mark_paid(int(event["reference"]), event["payment_id"])
        return "paid"
    # Other event types (failed, disputed) are ignored for now.
    return "ignored"
