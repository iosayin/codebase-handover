import hashlib
import hmac

from app.payments.webhooks import verify_signature


def test_signature_round_trip():
    body = b'{"type": "payment.succeeded"}'
    sig = hmac.new(b"test-secret", body, hashlib.sha256).hexdigest()
    assert verify_signature(body, sig, "test-secret")


def test_wrong_signature_is_rejected():
    assert not verify_signature(b"{}", "0" * 64, "test-secret")
