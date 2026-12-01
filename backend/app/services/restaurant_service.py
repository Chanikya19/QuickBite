"""Restaurant preparation order-management service."""

from __future__ import annotations

from datetime import datetime, timezone
from fastapi import HTTPException
from sqlmodel import Session

from backend.app.models.domain import DeliveryEvent, Order, Restaurant

RESTAURANT_STAGE_MAP = {
    "accepted": (1, "Restaurant accepted", 0.08, 0),
    "preparing": (2, "Preparing", 0.18, 45),
    "food_ready": (3, "Food ready", 0.36, 100),
    "handed_to_driver": (4, "Driver picked up", 0.44, 100),
}


def update_restaurant_order_status(
    session: Session,
    order_id: int,
    action: str,
    prep_progress_pct: int | None = None,
    kitchen_workload: float | None = None,
) -> tuple[Order, str]:
    """Update restaurant preparation state and persist stage timestamps."""
    order = session.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if order.status == "Delivered":
        raise HTTPException(status_code=400, detail="Order is already delivered.")

    rest = session.get(Restaurant, order.restaurant_id)
    now = datetime.now(timezone.utc)

    if kitchen_workload is not None:
        order.kitchen_workload = max(0.05, min(1.0, float(kitchen_workload)))
        if rest:
            rest.current_kitchen_workload = order.kitchen_workload
            session.add(rest)

    if action not in RESTAURANT_STAGE_MAP:
        raise HTTPException(status_code=400, detail=f"Unsupported restaurant action: {action}")

    stage_idx, stage_name, stage_prog, default_pct = RESTAURANT_STAGE_MAP[action]
    order.stage_index = max(order.stage_index, stage_idx)
    order.status = stage_name
    order.stage_progress = max(order.stage_progress, stage_prog)
    pct = prep_progress_pct if prep_progress_pct is not None else default_pct
    order.prep_progress_pct = max(0, min(100, pct))

    if action == "accepted":
        order.restaurant_accepted_at = now
        order.elapsed_min = round(order.elapsed_min + 1.0, 1)
        order.prep_remaining_ratio = 0.95
        desc = f"{rest.name if rest else 'Restaurant'} accepted the order"
    elif action == "preparing":
        if not order.restaurant_accepted_at:
            order.restaurant_accepted_at = now
        order.prep_started_at = now
        order.elapsed_min = round(order.elapsed_min + 2.5, 1)
        order.prep_remaining_ratio = round(max(0.1, 1.0 - (order.prep_progress_pct / 100.0)), 2)
        desc = f"Kitchen preparation in progress ({order.prep_progress_pct}% complete)"
    elif action == "food_ready":
        if not order.prep_started_at:
            order.prep_started_at = now
        order.food_ready_at = now
        order.prep_remaining_ratio = 0.0
        order.elapsed_min = round(
            max(order.elapsed_min + 2.0, float(rest.avg_prep_time_min if rest else 14) * 0.85), 1
        )
        order.prep_duration_min = order.elapsed_min
        desc = "Food is packed and ready for courier pickup"
    else:  # handed_to_driver
        if not order.food_ready_at:
            order.food_ready_at = now
        order.handed_to_driver_at = now
        order.prep_remaining_ratio = 0.0
        order.elapsed_min = round(order.elapsed_min + 1.5, 1)
        if not order.prep_duration_min:
            order.prep_duration_min = order.elapsed_min
        desc = "Order handed over to courier"

    order.updated_at = now
    session.add(order)
    session.add(
        DeliveryEvent(
            order_id=order.id,
            actor="restaurant",
            event_type=f"restaurant_{action}",
            stage_name=order.status,
            description=desc,
        )
    )
    session.commit()
    session.refresh(order)
    return order, desc
