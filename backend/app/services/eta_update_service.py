"""Dynamic ETA Engine orchestrating live routing, traffic, weather, DNN inference, and WebSockets."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Any
from fastapi import HTTPException
from sqlmodel import Session, select

from backend.app.models.domain import (
    DeliveryEvent,
    Driver,
    ETAUpdate,
    EtaHistory,
    Order,
    Prediction,
    Restaurant,
    TrackingEvent,
)
from backend.app.services.explain_service import explain_instance
from backend.app.services.ml_service import TRAFFIC_MULTIPLIER_MAP
from backend.app.services.prediction_service import predict_stage_aware_eta
from backend.app.services.routing_service import calculate_route
from backend.app.services.traffic_service import analyze_route_traffic
from backend.app.services.weather_service import fetch_route_weather
from backend.app.services.ws_manager import ws_manager


def build_dnn_payload_from_order(order: Order, rest: Restaurant, drv: Driver) -> dict[str, Any]:
    return {
        "restaurant_id": order.restaurant_id,
        "driver_id": order.driver_id,
        "distance_km": order.distance_km,
        "route_distance_km": order.route_distance_km or order.distance_km,
        "remaining_distance_km": order.remaining_distance_km,
        "travel_time_min": order.travel_time_min or max(3.0, order.remaining_distance_km * 2.2),
        "freeflow_travel_time_min": order.freeflow_travel_time_min or max(2.5, order.remaining_distance_km * 1.8),
        "congestion_ratio": order.congestion_ratio or 1.2,
        "average_speed_kmh": order.average_speed_kmh or drv.avg_speed_kmh,
        "traffic_incident_count": order.traffic_incident_count,
        "temperature_c": order.temperature_c,
        "rainfall_mm": order.rainfall_mm,
        "humidity": order.humidity,
        "wind_speed_kmh": order.wind_speed_kmh,
        "base_prep_time_min": float(rest.avg_prep_time_min),
        "kitchen_workload": order.kitchen_workload,
        "prep_remaining_ratio": order.prep_remaining_ratio,
        "order_item_count": order.order_item_count,
        "order_complexity": order.order_complexity,
        "driver_experience_months": drv.experience_months,
        "driver_avg_speed_kmh": drv.avg_speed_kmh,
        "driver_on_time_rate": drv.on_time_rate,
        "traffic_level": order.traffic_level,
        "traffic_multiplier": order.traffic_multiplier,
        "weather_condition": order.weather_condition,
        "weather_severity": order.weather_severity,
        "time_of_day": order.time_of_day,
        "is_peak_hour": order.is_peak_hour,
        "is_weekend": order.is_weekend,
        "stage_progress": order.stage_progress,
    }


async def refresh_order_eta(
    session: Session,
    order_id: int,
    trigger_source: str = "dynamic_refresh",
    reason: str | None = None,
    refresh_external: bool = True,
) -> dict[str, Any]:
    """Refresh traffic + weather conditions, run stage-aware DNN inference, persist history, and broadcast via WS."""
    order = session.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if order.status == "Delivered":
        return {"order_id": order.id, "status": "Delivered", "remaining_eta_min": 0.0}

    rest = session.get(Restaurant, order.restaurant_id)
    drv = session.get(Driver, order.driver_id)
    assert rest is not None and drv is not None

    prev_remaining = float(order.current_remaining_eta_min)
    prev_total = round(order.elapsed_min + prev_remaining, 1)
    now = datetime.now(timezone.utc)

    freshness = json.loads(order.data_freshness_json or "{}")
    reasons: list[str] = []

    if refresh_external:
        origin_lat = order.driver_lat if order.stage_index >= 4 else order.pickup_lat
        origin_lng = order.driver_lng if order.stage_index >= 4 else order.pickup_lng
        route_res = await calculate_route(
            origin_lat, origin_lng, order.dropoff_lat, order.dropoff_lng, session=session, order_id=order.id
        )
        traffic_res = await analyze_route_traffic(
            origin_lat,
            origin_lng,
            order.dropoff_lat,
            order.dropoff_lng,
            route_res["route_distance_km"],
            route_res["travel_time_min"],
            route_res["freeflow_travel_time_min"],
            session=session,
            order_id=order.id,
        )
        weather_res = await fetch_route_weather(
            (origin_lat + order.dropoff_lat) / 2.0,
            (origin_lng + order.dropoff_lng) / 2.0,
            eta_offset_min=max(10.0, order.current_remaining_eta_min),
            session=session,
            order_id=order.id,
        )

        old_traffic = order.traffic_level
        old_weather = order.weather_condition

        order.remaining_distance_km = route_res["route_distance_km"]
        order.travel_time_min = route_res["travel_time_min"]
        order.freeflow_travel_time_min = route_res["freeflow_travel_time_min"]
        order.congestion_ratio = traffic_res["congestion_ratio"]
        order.average_speed_kmh = traffic_res["average_speed_kmh"]
        order.traffic_level = traffic_res["traffic_level"]
        order.traffic_multiplier = TRAFFIC_MULTIPLIER_MAP.get(traffic_res["traffic_level"], 1.28)
        order.traffic_incident_count = traffic_res["traffic_incident_count"]
        order.temperature_c = weather_res["temperature_c"]
        order.rainfall_mm = weather_res["rainfall_mm"]
        order.humidity = weather_res["humidity"]
        order.wind_speed_kmh = weather_res["wind_speed_kmh"]
        order.weather_condition = weather_res["weather_condition"]
        order.weather_severity = weather_res["weather_severity"]

        freshness = {
            "routing": {
                "provider": route_res["provider"],
                "is_live": route_res["is_live"],
                "freshness_status": route_res["freshness_status"],
                "fetched_at": route_res["fetched_at"],
            },
            "traffic": {
                "provider": traffic_res["provider"],
                "is_live": traffic_res["is_live"],
                "freshness_status": traffic_res["freshness_status"],
                "fetched_at": traffic_res["fetched_at"],
            },
            "weather": {
                "provider": weather_res["provider"],
                "is_live": weather_res["is_live"],
                "freshness_status": weather_res["freshness_status"],
                "fetched_at": weather_res["fetched_at"],
            },
            "driver_gps": {
                "mode": order.tracking_mode,
                "is_live": order.tracking_mode == "gps",
            },
        }
        order.data_freshness_json = json.dumps(freshness)

        if old_traffic != order.traffic_level:
            reasons.append(f"Traffic changed from {old_traffic} to {order.traffic_level}")
        if old_weather != order.weather_condition:
            reasons.append(f"Weather shifted from {old_weather} to {order.weather_condition}")

    payload = build_dnn_payload_from_order(order, rest, drv)
    pred = predict_stage_aware_eta(payload, stage_index=order.stage_index, data_freshness=freshness)
    shap_info = explain_instance(payload)

    new_remaining = pred["p50_min"]
    new_total = round(order.elapsed_min + new_remaining, 1)
    delta_remaining = round(new_remaining - prev_remaining, 1)
    delta_total = round(new_total - prev_total, 1)

    reason_text = reason or ("; ".join(reasons) if reasons else "Periodic route, weather, and progress DNN refresh")

    order.current_remaining_eta_min = new_remaining
    order.current_p10_min = pred["p10_min"]
    order.current_p90_min = pred["p90_min"]
    order.updated_at = now
    session.add(order)

    step_count = len(session.exec(select(EtaHistory).where(EtaHistory.order_id == order.id)).all())

    session.add(
        Prediction(
            order_id=order.id,
            order_code=order.order_code,
            trigger_source=trigger_source,
            model_version=pred["model_version"],
            latency_ms=pred["latency_ms"],
            p10_min=pred["p10_min"],
            p50_min=pred["p50_min"],
            p90_min=pred["p90_min"],
            total_projected_min=new_total,
            features_json=json.dumps(payload),
            shap_json=json.dumps(shap_info["contributions"]),
            data_freshness_json=json.dumps(freshness),
            created_at=now,
        )
    )

    session.add(
        ETAUpdate(
            order_id=order.id,
            previous_remaining_eta_min=prev_remaining,
            new_remaining_eta_min=new_remaining,
            delta_min=delta_remaining,
            p10_min=pred["p10_min"],
            p50_min=pred["p50_min"],
            p90_min=pred["p90_min"],
            reason=reason_text,
            trigger_source=trigger_source,
            model_version=pred["model_version"],
            latency_ms=pred["latency_ms"],
            data_freshness_json=json.dumps(freshness),
            created_at=now,
        )
    )

    session.add(
        TrackingEvent(
            order_id=order.id,
            event_type=trigger_source,
            stage_name=order.status,
            description=f"ETA updated: {new_remaining:.0f} min remaining",
            reason=reason_text,
            previous_eta_min=prev_total,
            new_eta_min=new_total,
            delta_min=delta_total,
            event_time_label=now.strftime("%I:%M %p").lstrip("0"),
            elapsed_min=order.elapsed_min,
            created_at=now,
        )
    )

    session.add(
        EtaHistory(
            order_id=order.id,
            step_index=step_count,
            elapsed_min=order.elapsed_min,
            remaining_eta_min=new_remaining,
            projected_total_eta_min=new_total,
            p10_min=round(order.elapsed_min + pred["p10_min"], 1),
            p90_min=round(order.elapsed_min + pred["p90_min"], 1),
            label=order.status,
            delta_from_prev_min=delta_total,
            created_at=now,
        )
    )

    session.add(
        DeliveryEvent(
            order_id=order.id,
            actor="system",
            event_type=trigger_source,
            stage_name=order.status,
            description=reason_text,
            created_at=now,
        )
    )

    session.commit()
    session.refresh(order)

    ws_payload = {
        "type": "eta_update",
        "order_id": order.id,
        "status": order.status,
        "stage_index": order.stage_index,
        "remaining_eta_min": new_remaining,
        "p10_min": pred["p10_min"],
        "p90_min": pred["p90_min"],
        "delta_min": delta_remaining,
        "reason": reason_text,
        "driver_lat": order.driver_lat,
        "driver_lng": order.driver_lng,
        "updated_at": now.isoformat(),
    }
    await ws_manager.broadcast_order(order.id, ws_payload)
    return ws_payload
