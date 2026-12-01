"""Driver GPS location ingestion, route-geometry simulation, and tracking mode control."""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from typing import Any
from fastapi import HTTPException
from sqlmodel import Session, select

from backend.app.core.config import settings
from backend.app.models.domain import DeliveryEvent, Driver, DriverLocation, Order

# Global runtime mode switchable by admin ("simulated" | "gps")
_TRACKING_MODE_STATE = {"mode": settings.driver_tracking_mode}


def get_tracking_mode() -> str:
    return _TRACKING_MODE_STATE["mode"]


def set_tracking_mode(mode: str) -> str:
    if mode not in ("simulated", "gps"):
        raise ValueError("tracking mode must be 'simulated' or 'gps'")
    _TRACKING_MODE_STATE["mode"] = mode
    return mode


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return max(0.0, 2 * r * math.asin(math.sqrt(a)))


def interpolate_along_route(geometry: list[list[float]], fraction: float) -> tuple[float, float]:
    """Interpolate (lat, lng) along actual calculated route polyline [[lng, lat], ...]."""
    if not geometry:
        return 37.78, -122.41
    f = max(0.0, min(1.0, fraction))
    if len(geometry) == 1 or f <= 0.0:
        return float(geometry[0][1]), float(geometry[0][0])
    if f >= 1.0:
        return float(geometry[-1][1]), float(geometry[-1][0])

    # Compute cumulative segment distances
    seg_lengths: list[float] = []
    total_len = 0.0
    for i in range(len(geometry) - 1):
        d = _haversine_km(geometry[i][1], geometry[i][0], geometry[i + 1][1], geometry[i + 1][0])
        seg_lengths.append(d)
        total_len += d

    if total_len <= 1e-6:
        return float(geometry[0][1]), float(geometry[0][0])

    target = f * total_len
    acc = 0.0
    for i, sl in enumerate(seg_lengths):
        if acc + sl >= target or i == len(seg_lengths) - 1:
            local_t = (target - acc) / max(1e-6, sl)
            lng = geometry[i][0] + (geometry[i + 1][0] - geometry[i][0]) * local_t
            lat = geometry[i][1] + (geometry[i + 1][1] - geometry[i][1]) * local_t
            return round(float(lat), 6), round(float(lng), 6)
        acc += sl
    return float(geometry[-1][1]), float(geometry[-1][0])


def record_driver_location(
    session: Session,
    driver_id: int,
    order_id: int,
    latitude: float,
    longitude: float,
    accuracy_m: float | None = None,
    tracking_mode: str = "gps",
) -> dict[str, Any]:
    """Persist a driver GPS or simulated route coordinate and update remaining distance."""
    order = session.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if order.status == "Delivered":
        raise HTTPException(status_code=400, detail="Delivery is already completed; tracking stopped.")

    driver = session.get(Driver, driver_id)
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found.")

    now = datetime.now(timezone.utc)
    order.driver_lat = latitude
    order.driver_lng = longitude
    order.tracking_mode = tracking_mode

    # Recompute remaining distance to customer dropoff
    straight_rem = _haversine_km(latitude, longitude, order.dropoff_lat, order.dropoff_lng)
    road_rem = round(max(0.1, min(order.route_distance_km or order.distance_km, straight_rem * 1.24)), 2)
    if order.stage_index >= 4:
        order.remaining_distance_km = road_rem
        total_dist = max(0.5, order.route_distance_km or order.distance_km)
        travel_frac = max(0.0, min(0.98, 1.0 - (road_rem / total_dist)))
        order.stage_progress = round(0.42 + 0.56 * travel_frac, 2)

    order.updated_at = now
    session.add(order)

    loc = DriverLocation(
        driver_id=driver_id,
        order_id=order_id,
        latitude=latitude,
        longitude=longitude,
        accuracy_m=accuracy_m,
        delivery_status=order.status,
        tracking_mode=tracking_mode,
        recorded_at=now,
    )
    session.add(loc)
    session.commit()
    session.refresh(order)

    return {
        "order_id": order.id,
        "driver_id": driver_id,
        "latitude": latitude,
        "longitude": longitude,
        "accuracy_m": accuracy_m,
        "tracking_mode": tracking_mode,
        "delivery_status": order.status,
        "remaining_distance_km": order.remaining_distance_km,
        "stage_progress": order.stage_progress,
        "recorded_at": now.isoformat(),
    }


def step_simulated_driver(session: Session, order: Order) -> dict[str, Any] | None:
    """Advance simulated driver along the stored calculated route geometry."""
    if order.status == "Delivered" or order.stage_index < 4 or order.stage_index >= 7:
        return None

    try:
        geometry = json.loads(order.route_geometry_json or "[]")
    except Exception:
        geometry = []
    if not geometry:
        geometry = [[order.pickup_lng, order.pickup_lat], [order.dropoff_lng, order.dropoff_lat]]

    total_dist = max(0.5, order.route_distance_km or order.distance_km)
    current_frac = max(0.0, min(0.95, 1.0 - (order.remaining_distance_km / total_dist)))
    next_frac = min(0.96, current_frac + 0.14)
    lat, lng = interpolate_along_route(geometry, next_frac)

    order.remaining_distance_km = round(max(0.15, total_dist * (1.0 - next_frac)), 2)
    order.stage_progress = round(0.42 + 0.54 * next_frac, 2)
    order.elapsed_min = round(order.elapsed_min + 1.5, 1)
    if next_frac >= 0.85 and order.stage_index < 6:
        order.stage_index = 6
        order.status = "Arriving"
        session.add(
            DeliveryEvent(
                order_id=order.id,
                actor="system",
                event_type="stage_update",
                stage_name="Arriving",
                description="Courier approaching customer dropoff along route",
            )
        )

    return record_driver_location(
        session=session,
        driver_id=order.driver_id,
        order_id=order.id,
        latitude=lat,
        longitude=lng,
        accuracy_m=15.0,
        tracking_mode="simulated",
    )


def get_driver_assigned_orders(session: Session, driver_id: int) -> list[Order]:
    return list(
        session.exec(
            select(Order).where(Order.driver_id == driver_id).order_by(Order.placed_at.desc())
        ).all()
    )
