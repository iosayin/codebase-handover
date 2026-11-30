from app.orders.models import OrderStatus, can_transition


def test_pending_can_be_paid_cancelled_or_expired():
    for target in (OrderStatus.PAID, OrderStatus.CANCELLED, OrderStatus.EXPIRED):
        assert can_transition(OrderStatus.PENDING, target)


def test_paid_order_can_only_be_refunded():
    assert can_transition(OrderStatus.PAID, OrderStatus.REFUNDED)
    assert not can_transition(OrderStatus.PAID, OrderStatus.CANCELLED)


def test_final_states_are_final():
    for state in (OrderStatus.CANCELLED, OrderStatus.EXPIRED, OrderStatus.REFUNDED):
        assert not can_transition(state, OrderStatus.PAID)
