import httpx

from app.settings import load_settings


class PaymentError(Exception):
    pass


class PaymentClient:
    """Thin wrapper around the Northwind Payments HTTP API (fictional provider)."""

    def __init__(self, base_url: str, api_key: str, timeout: float = 10.0):
        self._http = httpx.Client(
            base_url=base_url,
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=timeout,
        )

    @classmethod
    def from_settings(cls) -> "PaymentClient":
        s = load_settings()
        return cls(s.payment_api_url, s.payment_api_key)

    def create_checkout(self, order_id: int, amount_cents: int, return_url: str) -> str:
        """Start a hosted checkout and return the URL the customer is sent to."""
        resp = self._http.post(
            "/checkouts",
            json={"reference": str(order_id), "amount": amount_cents, "currency": "EUR", "return_url": return_url},
        )
        if resp.status_code != 201:
            raise PaymentError(f"checkout failed: {resp.status_code}")
        return resp.json()["redirect_url"]

    def refund(self, payment_id: str, amount_cents: int) -> None:
        # No idempotency key is sent: a retried request can refund twice.
        resp = self._http.post(f"/payments/{payment_id}/refunds", json={"amount": amount_cents})
        if resp.status_code not in (200, 201):
            raise PaymentError(f"refund failed: {resp.status_code}")
