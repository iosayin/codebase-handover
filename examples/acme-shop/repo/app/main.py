from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.staticfiles import StaticFiles

from app.orders.models import OrderStatus
from app.orders.services import InvalidTransition, cancel_order, create_order, load_order
from app.payments.client import PaymentClient
from app.payments.webhooks import handle_event

app = FastAPI(title="Acme Shop")


@app.post("/api/orders")
def post_order(payload: dict):
    order = create_order(payload["email"], payload["items"])
    url = PaymentClient.from_settings().create_checkout(order.id, order.total_cents, payload["return_url"])
    return {"order_id": order.id, "checkout_url": url}


@app.get("/api/orders/{order_id}")
def get_order(order_id: int):
    try:
        order = load_order(order_id)
    except KeyError:
        raise HTTPException(status_code=404)
    return {"id": order.id, "status": order.status.value, "total_cents": order.total_cents}


@app.post("/api/orders/{order_id}/cancel")
def post_cancel(order_id: int):
    try:
        order = cancel_order(order_id)
    except InvalidTransition as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    return {"id": order.id, "status": order.status.value}


@app.post("/api/payments/webhook")
async def payment_webhook(request: Request, x_signature: str = Header(default="")):
    body = await request.body()
    result = handle_event(body, x_signature, await request.json())
    if result == "rejected":
        raise HTTPException(status_code=401)
    return {"result": result}


app.mount("/", StaticFiles(directory="web", html=True), name="web")
