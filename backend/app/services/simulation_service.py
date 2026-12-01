"""Dynamic ETA engine and delivery lifecycle simulator (8-stage route-aligned)."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException
from sqlmodel import Session, select

from backend.app.database.seed import LIFECYCLE_STAGES
from backend.app.models.domain import (
    DeliveryEvent,
    DeliveryReport,
    Driver,
    ETAUpdate,
    EtaHistory,
    Order,
    Prediction,
    Restaurant,
    TrackingEvent,
)
from backend.app.services.driver_location_service import interpolate_along_route
from backend.app.services.eta_update_service import build_dnn_payload_from_order
from backend.app.services.explain_service import explain_instance
from backend.app.services.ml_service import TRAFFIC_MULTIPLIER_MAP, WEATHER_SEVERITY_MAP
from backend.app.services.prediction_service import predict_stage_aware_eta


def _interpolate_driver_position(order: Order) -> None:
    if order.stage_index <= 3:
        order.driver_lat = order.pickup_lat
        order.driver_lng = order.pickup_lng
        return
    try:
        geom = json.loads(order.route_geometry_json or "[]")
    except Exception:
        geom = []
    total_dist = max(0.5, order.route_distance_km or order.distance_km)
    travel_frac = min(1.0, max(0.0, 1.0 - (order.remaining_distance_km / total_dist)))
    if geom:
        lat, lng = interpolate_along_route(geom, travel_frac)
        order.driver_lat = lat
        order.driver_lng = lng
    else:
        order.driver_lat = order.pickup_lat + (order.dropoff_lat - order.pickup_lat) * travel_frac
        order.driver_lng = order.pickup_lng + (order.dropoff_lng - order.pickup_lng) * travel_frac


def simulate_order_event(session: Session, order_id: int, event_type: str) -> Order:
    """Apply an 8-stage delivery transition or external condition shock and rerun the DNN."""
    order = session.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if order.status == "Delivered":
        raise HTTPException(status_code=400, detail="Order is already delivered. View the Delivery Journey Report.")

    rest = session.get(Restaurant, order.restaurant_id)
    drv = session.get(Driver, order.driver_id)
    assert rest is not None and drv is not None

    prev_total_eta = round(order.elapsed_min + order.current_remaining_eta_min, 1)
    prev_remaining = float(order.current_remaining_eta_min)
    now = datetime.now(timezone.utc)
    speed_override: float | None = None
    event_label = ""
    description = ""
    reason = ""
    trigger_source = "condition_event"

    if event_type == "advance_stage":
        trigger_source = "stage_transition"
        next_idx = min(7, order.stage_index + 1)
        order.stage_index = next_idx
        order.status = LIFECYCLE_STAGES[next_idx]

        if next_idx == 1:  # Restaurant accepted
            order.restaurant_accepted_at = now
            order.elapsed_min = round(order.elapsed_min + 1.0, 1)
            order.prep_remaining_ratio = 0.95
            order.stage_progress = 0.08
            description = f"{rest.name} accepted your order"
            reason = "Kitchen confirmed ticket; DNN refined initial prep estimate"
            event_label = "Accepted"
        elif next_idx == 2:  # Preparing
            order.prep_started_at = now
            order.elapsed_min = round(order.elapsed_min + 2.5, 1)
            order.prep_remaining_ratio = 0.72
            order.prep_progress_pct = 35
            order.stage_progress = 0.18
            description = f"{rest.name} started preparing your dishes"
            reason = "Kitchen prep underway; DNN updated remaining prep & travel estimate"
            event_label = "Preparing"
        elif next_idx == 3:  # Food ready
            order.food_ready_at = now
            order.elapsed_min = round(order.elapsed_min + max(5.5, rest.avg_prep_time_min * 0.50), 1)
            order.prep_duration_min = order.elapsed_min
            order.prep_remaining_ratio = 0.0
            order.prep_progress_pct = 100
            order.stage_progress = 0.36
            description = "Your food is packed and ready for courier handoff"
            reason = "Preparation completed; remaining ETA now reflects pure transit & handoff"
            event_label = "Food ready"
        elif next_idx == 4:  # Driver picked up
            order.handed_to_driver_at = now
            order.elapsed_min = round(order.elapsed_min + 2.0, 1)
            if order.prep_duration_min is None:
                order.prep_duration_min = order.elapsed_min
            order.prep_remaining_ratio = 0.0
            order.prep_progress_pct = 100
            order.stage_progress = 0.45
            order.remaining_distance_km = round((order.route_distance_km or order.distance_km) * 0.90, 2)
            description = f"{drv.name} picked up your order"
            reason = "Courier departed restaurant along calculated route"
            event_label = "Picked up"
        elif next_idx == 5:  # En route
            order.elapsed_min = round(order.elapsed_min + 5.0, 1)
            order.prep_remaining_ratio = 0.0
            order.stage_progress = 0.68
            order.remaining_distance_km = round(max(0.7, (order.route_distance_km or order.distance_km) * 0.45), 2)
            description = f"{drv.name} is en route to {order.neighborhood}"
            reason = "Mid-route telemetry checkpoint recalculated remaining travel time"
            event_label = "En route"
        elif next_idx == 6:  # Arriving
            order.elapsed_min = round(order.elapsed_min + 4.5, 1)
            order.prep_remaining_ratio = 0.0
            order.stage_progress = 0.88
            order.remaining_distance_km = round(min(0.45, (order.route_distance_km or order.distance_km) * 0.14), 2)
            description = f"{drv.name} is approaching your dropoff"
            reason = "Final approach stage triggered precision arrival window"
            event_label = "Arriving"
        else:  # Delivered
            return _finalize_delivery(session, order, rest, drv, now, prev_total_eta)

    elif event_type == "complete_delivery":
        return _finalize_delivery(session, order, rest, drv, now, prev_total_eta)

    elif event_type == "traffic_deterioration":
        order.traffic_level = "Severe" if order.traffic_level in ("High", "Severe") else "High"
        order.traffic_multiplier = TRAFFIC_MULTIPLIER_MAP[order.traffic_level]
        order.congestion_ratio = round(max(order.congestion_ratio, order.traffic_multiplier), 3)
        order.traffic_incident_count += 1
        order.travel_time_min = round((order.freeflow_travel_time_min or 8.0) * order.congestion_ratio, 2)
        order.elapsed_min = round(order.elapsed_min + 2.0, 1)
        description = f"Traffic slowed along delivery corridor ({order.traffic_level})"
        reason = f"Traffic upgraded to {order.traffic_level}; DNN recalculated remaining route speed"
        event_label = f"Traffic {order.traffic_level}"

    elif event_type == "rainfall_increase":
        order.weather_condition = "Heavy Rain" if order.weather_condition == "Light Rain" else "Light Rain"
        order.weather_severity = WEATHER_SEVERITY_MAP[order.weather_condition]
        order.rainfall_mm = 6.4 if order.weather_condition == "Heavy Rain" else 1.8
        order.elapsed_min = round(order.elapsed_min + 1.5, 1)
        description = f"{order.weather_condition} detected across {order.neighborhood}"
        reason = f"Weather shifted to {order.weather_condition}; DNN added wet-road safety margin"
        event_label = order.weather_condition

    elif event_type == "prep_delay":
        if order.stage_index >= 4:
            order.kitchen_workload = min(1.0, round(order.kitchen_workload + 0.18, 2))
            order.elapsed_min = round(order.elapsed_min + 2.5, 1)
            description = "Packaging re-check added brief handoff delay"
            reason = "Increased restaurant queue factor fed into runtime DNN"
            event_label = "Handoff delay"
        else:
            order.kitchen_workload = min(1.0, round(order.kitchen_workload + 0.25, 2))
            order.prep_remaining_ratio = min(1.0, round(max(0.55, order.prep_remaining_ratio + 0.25), 2))
            order.elapsed_min = round(order.elapsed_min + 2.0, 1)
            description = f"High kitchen volume reported at {rest.name}"
            reason = f"Kitchen workload rose to {int(order.kitchen_workload * 100)}%; DNN updated prep projection"
            event_label = "Prep delay"

    elif event_type == "driver_delay":
        total_d = order.route_distance_km or order.distance_km
        order.remaining_distance_km = round(min(total_d + 0.9, order.remaining_distance_km + 0.85), 2)
        speed_override = max(14.0, drv.avg_speed_kmh * 0.76)
        order.elapsed_min = round(order.elapsed_min + 2.5, 1)
        description = f"{drv.name} took a minor detour around road closure"
        reason = "Detour added +0.85 km & reduced effective speed; DNN recalculated ETA"
        event_label = "Driver detour"

    elif event_type == "traffic_improvement":
        order.traffic_level = "Low"
        order.traffic_multiplier = TRAFFIC_MULTIPLIER_MAP["Low"]
        order.congestion_ratio = 1.08
        order.traffic_incident_count = 0
        order.travel_time_min = round((order.freeflow_travel_time_min or 8.0) * 1.08, 2)
        order.elapsed_min = round(order.elapsed_min + 1.5, 1)
        description = "Express lane cleared ahead of courier"
        reason = "Traffic improved to Low congestion; DNN projected faster arrival"
        event_label = "Traffic cleared"

    _interpolate_driver_position(order)
    payload = build_dnn_payload_from_order(order, rest, drv)
    if speed_override is not None:
        payload["driver_avg_speed_kmh"] = speed_override

    pred = predict_stage_aware_eta(payload, stage_index=order.stage_index)
    shap_info = explain_instance(payload)

    new_remaining = pred["p50_min"]
    new_total_eta = round(order.elapsed_min + new_remaining, 1)
    delta_min = round(new_total_eta - prev_total_eta, 1)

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
            total_projected_min=new_total_eta,
            features_json=json.dumps(payload),
            shap_json=json.dumps(shap_info["contributions"]),
            created_at=now,
        )
    )

    session.add(
        ETAUpdate(
            order_id=order.id,
            previous_remaining_eta_min=prev_remaining,
            new_remaining_eta_min=new_remaining,
            delta_min=round(new_remaining - prev_remaining, 1),
            p10_min=pred["p10_min"],
            p50_min=pred["p50_min"],
            p90_min=pred["p90_min"],
            reason=reason,
            trigger_source=trigger_source,
            model_version=pred["model_version"],
            latency_ms=pred["latency_ms"],
            created_at=now,
        )
    )

    session.add(
        TrackingEvent(
            order_id=order.id,
            event_type=event_type,
            stage_name=order.status,
            description=description,
            reason=reason,
            previous_eta_min=prev_total_eta,
            new_eta_min=new_total_eta,
            delta_min=delta_min,
            event_time_label=(order.placed_at + timedelta(minutes=order.elapsed_min)).strftime("%I:%M %p").lstrip("0"),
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
            projected_total_eta_min=new_total_eta,
            p10_min=round(order.elapsed_min + pred["p10_min"], 1),
            p90_min=round(order.elapsed_min + pred["p90_min"], 1),
            label=event_label,
            delta_from_prev_min=delta_min,
            created_at=now,
        )
    )

    session.add(
        DeliveryEvent(
            order_id=order.id,
            actor="simulator",
            event_type=event_type,
            stage_name=order.status,
            description=description,
            created_at=now,
        )
    )

    session.commit()
    session.refresh(order)
    return order


def _finalize_delivery(
    session: Session,
    order: Order,
    rest: Restaurant,
    drv: Driver,
    now: datetime,
    prev_total_eta: float,
) -> Order:
    final_leg = max(2.2, round(order.current_remaining_eta_min * 0.96, 1))
    actual_total = round(max(order.elapsed_min + 2.5, order.elapsed_min + final_leg), 1)
    prep_dur = order.prep_duration_min or round(min(actual_total * 0.48, float(rest.avg_prep_time_min) * (0.9 + 0.3 * order.kitchen_workload)), 1)
    delivery_dur = round(max(3.0, actual_total - prep_dur), 1)

    order.stage_index = 7
    order.status = "Delivered"
    order.stage_progress = 1.0
    order.prep_remaining_ratio = 0.0
    order.prep_progress_pct = 100
    order.remaining_distance_km = 0.0
    order.driver_lat = order.dropoff_lat
    order.driver_lng = order.dropoff_lng
    order.elapsed_min = actual_total
    order.actual_delivery_min = actual_total
    order.prep_duration_min = prep_dur
    order.current_remaining_eta_min = 0.0
    order.delivered_at = order.placed_at + timedelta(minutes=actual_total)
    order.updated_at = now
    session.add(order)

    step_count = len(session.exec(select(EtaHistory).where(EtaHistory.order_id == order.id)).all())
    delta_final = round(actual_total - prev_total_eta, 1)

    session.add(
        TrackingEvent(
            order_id=order.id,
            event_type="stage_update",
            stage_name="Delivered",
            description=f"{drv.name} completed delivery at {order.delivery_address}",
            reason="Actual delivery timestamp captured; Journey Report generated",
            previous_eta_min=prev_total_eta,
            new_eta_min=actual_total,
            delta_min=delta_final,
            event_time_label=order.delivered_at.strftime("%I:%M %p").lstrip("0"),
            elapsed_min=actual_total,
            created_at=now,
        )
    )

    session.add(
        EtaHistory(
            order_id=order.id,
            step_index=step_count,
            elapsed_min=actual_total,
            remaining_eta_min=0.0,
            projected_total_eta_min=actual_total,
            p10_min=actual_total,
            p90_min=actual_total,
            label="Delivered",
            delta_from_prev_min=delta_final,
            created_at=now,
        )
    )

    init_payload = build_dnn_payload_from_order(order, rest, drv)
    init_payload["remaining_distance_km"] = order.route_distance_km or order.distance_km
    init_payload["prep_remaining_ratio"] = 1.0
    init_payload["stage_progress"] = 0.0
    shap_info = explain_instance(init_payload)

    err = round(actual_total - order.initial_eta_min, 1)
    within_iv = order.initial_p10_min <= actual_total <= order.initial_p90_min

    existing_report = session.exec(select(DeliveryReport).where(DeliveryReport.order_id == order.id)).first()
    if not existing_report:
        session.add(
            DeliveryReport(
                order_id=order.id,
                order_code=order.order_code,
                initial_predicted_eta_min=order.initial_eta_min,
                final_predicted_eta_min=prev_total_eta,
                actual_delivery_time_min=actual_total,
                prediction_error_min=err,
                abs_error_min=abs(err),
                within_initial_interval=within_iv,
                initial_window_label=f"{order.initial_p10_min:.0f}–{order.initial_p90_min:.0f} min",
                final_window_label=f"{max(5, prev_total_eta - 2):.0f}–{prev_total_eta + 2:.0f} min",
                prep_duration_min=prep_dur,
                delivery_duration_min=delivery_dur,
                total_journey_duration_min=actual_total,
                factor_contributions_json=json.dumps(shap_info["contributions"]),
                summary_text=(
                    f"Initial DNN estimate was {order.initial_eta_min:.0f} min (P10–P90: {order.initial_p10_min:.0f}–{order.initial_p90_min:.0f} min). "
                    f"After live condition updates, final projection reached {prev_total_eta:.0f} min and {drv.name} arrived in {actual_total:.1f} min "
                    f"({'within' if within_iv else 'outside'} the initial confidence window)."
                ),
                created_at=now,
            )
        )

    session.add(
        DeliveryEvent(
            order_id=order.id,
            actor="system",
            event_type="delivered",
            stage_name="Delivered",
            description=f"Order {order.order_code} delivered in {actual_total:.1f} min",
            created_at=now,
        )
    )

    session.commit()
    session.refresh(order)
    return order
