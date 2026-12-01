"""Order creation, traced inference persistence, dynamic ETA lifecycle, and counterfactual what-if service."""

from __future__ import annotations

import json
import uuid
from typing import Any

from fastapi import HTTPException
from sqlmodel import Session, select

from backend.app.core.config import settings
from backend.app.db import OrderEventRecord, OrderRecord, OrderTraceRecord
from backend.app.schemas.api import (
    AdvanceOrderRequest,
    CreateOrderRequest,
    DriverDTO,
    InjectEventRequest,
    OrderDTO,
    OrderEventDTO,
    WhatIfRequest,
)
from ml.catalog import (
    DRIVER_BY_ID,
    DRIVERS,
    RESTAURANT_BY_ID,
    TRAFFIC_LEVELS,
    WEATHER_CONDITIONS,
    ZONE_BY_NAME,
    compute_zone_distance_km,
)
from ml.inference import (
    STAGE_FLOORS_MIN,
    STAGE_ORDER,
    TracedPredictor,
    default_congestion_for_traffic,
    default_weather_metrics,
)

_PREDICTOR: TracedPredictor | None = None


def get_predictor() -> TracedPredictor:
    global _PREDICTOR
    if _PREDICTOR is None:
        _PREDICTOR = TracedPredictor(
            models_dir=settings.ml_models_dir,
            processed_dir=settings.ml_processed_dir,
        )
    return _PREDICTOR


def _select_driver(restaurant_id: int, zone: str, explicit_driver_id: int | None) -> int:
    if explicit_driver_id is not None:
        if explicit_driver_id not in DRIVER_BY_ID:
            raise HTTPException(status_code=404, detail=f"Driver {explicit_driver_id} not found.")
        return explicit_driver_id
    # Deterministic balanced driver selection from pool
    idx = (restaurant_id * 7 + len(zone)) % len(DRIVERS)
    return DRIVERS[idx].id


def _driver_to_dto(driver_id: int) -> DriverDTO:
    d = DRIVER_BY_ID[driver_id]
    return DriverDTO(
        id=d.id,
        name=d.name,
        age=d.age,
        rating=d.rating,
        experience_months=d.experience_months,
        vehicle_type=d.vehicle_type,
        deliveries_count=d.deliveries_count,
        on_time_rate=d.on_time_rate,
        historical_avg_delivery_min=d.historical_avg_delivery_min,
    )


def _format_order_dto(session: Session, rec: OrderRecord, include_trace: bool = False) -> OrderDTO:
    events = session.exec(
        select(OrderEventRecord)
        .where(OrderEventRecord.order_id == rec.id)
        .order_by(OrderEventRecord.id.asc())
    ).all()
    event_dtos = [
        OrderEventDTO(
            id=ev.id or 0,
            event_type=ev.event_type,
            stage=ev.stage,
            elapsed_min=ev.elapsed_min,
            previous_eta_min=ev.previous_eta_min,
            new_eta_min=ev.new_eta_min,
            delta_min=ev.delta_min,
            reason=ev.reason,
            created_at=ev.created_at.isoformat(),
        )
        for ev in events
    ]

    latest_trace_dict = None
    if include_trace:
        tr = session.exec(
            select(OrderTraceRecord)
            .where(OrderTraceRecord.order_id == rec.id)
            .order_by(OrderTraceRecord.revision.desc())
        ).first()
        if tr is not None:
            latest_trace_dict = {
                "revision": tr.revision,
                "trigger": tr.trigger,
                "p10_min": tr.p10_min,
                "p50_min": tr.p50_min,
                "p90_min": tr.p90_min,
                "total_duration_ms": tr.total_duration_ms,
                "steps": json.loads(tr.steps_json),
            }

    eta_label = (
        "Delivered"
        if rec.stage == "Delivered"
        else f"{rec.window_low_min} to {rec.window_high_min} min"
    )

    return OrderDTO(
        id=rec.id,
        created_at=rec.created_at.isoformat(),
        restaurant_id=rec.restaurant_id,
        restaurant_name=rec.restaurant_name,
        cuisine=rec.cuisine,
        zone=rec.zone,
        items=json.loads(rec.items_json),
        num_items=rec.num_items,
        order_value=rec.order_value,
        complexity=rec.complexity,
        route_distance_km=rec.route_distance_km,
        hour=rec.hour,
        day_of_week=rec.day_of_week,
        traffic_level=rec.traffic_level,
        congestion_index=rec.congestion_index,
        weather_condition=rec.weather_condition,
        temperature_c=rec.temperature_c,
        rainfall_mm=rec.rainfall_mm,
        queue_length=rec.queue_length,
        kitchen_load=rec.kitchen_load,
        stage=rec.stage,
        elapsed_min=rec.elapsed_min,
        initial_eta_min=rec.initial_eta_min,
        current_eta_min=rec.current_eta_min,
        window_low_min=rec.window_low_min,
        window_high_min=rec.window_high_min,
        eta_label=eta_label,
        tier=rec.tier,
        confidence=rec.confidence,
        reason=rec.reason,
        actual_delivery_min=rec.actual_delivery_min,
        driver=_driver_to_dto(rec.driver_id),
        events=event_dtos,
        latest_trace=latest_trace_dict,
    )


def create_order(session: Session, req: CreateOrderRequest) -> OrderDTO:
    if req.restaurant_id not in RESTAURANT_BY_ID:
        raise HTTPException(status_code=404, detail=f"Restaurant {req.restaurant_id} not found.")
    if req.zone not in ZONE_BY_NAME:
        raise HTTPException(status_code=422, detail=f"Unknown delivery zone '{req.zone}'.")

    rest = RESTAURANT_BY_ID[req.restaurant_id]
    menu_map = {m.id: m for m in rest.menu}

    cart_items: list[dict[str, Any]] = []
    total_qty = 0
    total_val = 0.0
    complexities: list[float] = []
    for item_req in req.items:
        m = menu_map.get(item_req.menu_item_id)
        if m is None:
            raise HTTPException(
                status_code=422,
                detail=f"Menu item '{item_req.menu_item_id}' does not belong to restaurant {rest.id}.",
            )
        total_qty += item_req.quantity
        line_total = round(m.price * item_req.quantity, 2)
        total_val += line_total
        complexities.extend([m.prep_complexity] * item_req.quantity)
        cart_items.append({
            "menu_item_id": m.id,
            "name": m.name,
            "quantity": item_req.quantity,
            "unit_price": m.price,
            "line_total": line_total,
            "prep_complexity": m.prep_complexity,
        })

    driver_id = _select_driver(rest.id, req.zone, req.driver_id)
    order_id = f"QB-{uuid.uuid4().hex[:8].upper()}"

    predictor = get_predictor()
    infer_payload = {
        "order_id": order_id,
        "restaurant_id": rest.id,
        "zone": req.zone,
        "driver_id": driver_id,
        "num_items": total_qty,
        "order_value": round(total_val, 2),
        "complexity": round(sum(complexities) / max(1, len(complexities)), 3),
        "hour": req.hour,
        "day_of_week": req.day_of_week,
        "traffic_level": req.traffic_level,
        "weather_condition": req.weather_condition,
        "kitchen_load": req.kitchen_load,
        "queue_length": req.queue_length,
    }
    traced = predictor.predict_with_trace(infer_payload, stage="Placed", elapsed_min=0.0)
    raw_row = traced["raw_row"]
    cust = traced["customer_payload"]

    rec = OrderRecord(
        id=order_id,
        restaurant_id=rest.id,
        restaurant_name=rest.name,
        cuisine=rest.cuisine,
        zone=req.zone,
        driver_id=driver_id,
        driver_name=DRIVER_BY_ID[driver_id].name,
        items_json=json.dumps(cart_items),
        num_items=raw_row["num_items"],
        order_value=raw_row["order_value"],
        complexity=raw_row["complexity"],
        route_distance_km=raw_row["route_distance_km"],
        hour=raw_row["hour"],
        day_of_week=raw_row["day_of_week"],
        traffic_level=raw_row["traffic_level"],
        congestion_index=raw_row["congestion_index"],
        weather_condition=raw_row["weather_condition"],
        temperature_c=raw_row["temperature_c"],
        rainfall_mm=raw_row["rainfall_mm"],
        queue_length=raw_row["queue_length"],
        kitchen_load=raw_row["kitchen_load"],
        stage="Placed",
        elapsed_min=0.0,
        initial_eta_min=cust["eta_min"],
        current_eta_min=cust["eta_min"],
        window_low_min=cust["window_low_min"],
        window_high_min=cust["window_high_min"],
        tier=cust["tier"],
        confidence=cust["confidence"],
        reason=cust["reason"],
    )
    session.add(rec)

    trace_rec = OrderTraceRecord(
        order_id=order_id,
        revision=1,
        trigger="order_placed",
        p10_min=traced["p10_min"],
        p50_min=traced["p50_min"],
        p90_min=traced["p90_min"],
        total_duration_ms=traced["total_duration_ms"],
        steps_json=json.dumps(traced["steps"]),
    )
    session.add(trace_rec)

    init_event = OrderEventRecord(
        order_id=order_id,
        event_type="order_placed",
        stage="Placed",
        elapsed_min=0.0,
        previous_eta_min=cust["eta_min"],
        new_eta_min=cust["eta_min"],
        delta_min=0,
        reason=cust["reason"],
    )
    session.add(init_event)
    session.commit()
    session.refresh(rec)
    return _format_order_dto(session, rec, include_trace=True)


def _rerun_order_inference(
    session: Session,
    rec: OrderRecord,
    trigger: str,
    event_reason: str | None = None,
) -> OrderDTO:
    predictor = get_predictor()
    prev_eta = rec.current_eta_min

    infer_payload = {
        "order_id": rec.id,
        "restaurant_id": rec.restaurant_id,
        "zone": rec.zone,
        "driver_id": rec.driver_id,
        "num_items": rec.num_items,
        "order_value": rec.order_value,
        "complexity": rec.complexity,
        "route_distance_km": rec.route_distance_km,
        "hour": rec.hour,
        "day_of_week": rec.day_of_week,
        "traffic_level": rec.traffic_level,
        "congestion_index": rec.congestion_index,
        "weather_condition": rec.weather_condition,
        "temperature_c": rec.temperature_c,
        "rainfall_mm": rec.rainfall_mm,
        "queue_length": rec.queue_length,
        "kitchen_load": rec.kitchen_load,
    }
    traced = predictor.predict_with_trace(
        infer_payload,
        stage=rec.stage,
        elapsed_min=rec.elapsed_min,
    )
    cust = traced["customer_payload"]

    new_eta = cust["eta_min"]
    delta_min = new_eta - prev_eta
    if rec.stage == "Delivered":
        rec.actual_delivery_min = round(rec.elapsed_min, 1)

    if event_reason:
        sign = "+" if delta_min > 0 else ""
        full_reason = f"{sign}{delta_min} min, {event_reason}" if delta_min != 0 else event_reason
    else:
        full_reason = cust["reason"]

    rec.current_eta_min = new_eta
    rec.window_low_min = cust["window_low_min"]
    rec.window_high_min = cust["window_high_min"]
    rec.tier = cust["tier"]
    rec.confidence = cust["confidence"]
    rec.reason = full_reason
    session.add(rec)

    latest_rev = session.exec(
        select(OrderTraceRecord)
        .where(OrderTraceRecord.order_id == rec.id)
        .order_by(OrderTraceRecord.revision.desc())
    ).first()
    next_rev = (latest_rev.revision + 1) if latest_rev else 1

    session.add(
        OrderTraceRecord(
            order_id=rec.id,
            revision=next_rev,
            trigger=trigger,
            p10_min=traced["p10_min"],
            p50_min=traced["p50_min"],
            p90_min=traced["p90_min"],
            total_duration_ms=traced["total_duration_ms"],
            steps_json=json.dumps(traced["steps"]),
        )
    )
    session.add(
        OrderEventRecord(
            order_id=rec.id,
            event_type=trigger,
            stage=rec.stage,
            elapsed_min=round(rec.elapsed_min, 1),
            previous_eta_min=prev_eta,
            new_eta_min=new_eta,
            delta_min=delta_min,
            reason=full_reason,
        )
    )
    session.commit()
    session.refresh(rec)
    return _format_order_dto(session, rec, include_trace=True)


def advance_order(session: Session, order_id: str, req: AdvanceOrderRequest) -> OrderDTO:
    rec = session.get(OrderRecord, order_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Order '{order_id}' not found.")
    if rec.stage == "Delivered":
        return _format_order_dto(session, rec, include_trace=True)

    cur_idx = STAGE_ORDER.index(rec.stage)
    next_stage = STAGE_ORDER[min(len(STAGE_ORDER) - 1, cur_idx + 1)]
    rec.stage = next_stage

    if req.elapsed_increment_min is not None:
        inc = req.elapsed_increment_min
    else:
        remaining_stages = max(1, (len(STAGE_ORDER) - 1) - cur_idx)
        inc = max(2.0, round(rec.current_eta_min / remaining_stages, 1))
    rec.elapsed_min = round(rec.elapsed_min + inc, 1)

    stage_note_map = {
        "Preparing": "kitchen started preparing order",
        "Picked up": "driver picked up order",
        "On the way": "driver en route to your zone",
        "Arriving": "driver approaching dropoff zone",
        "Delivered": f"delivered in {rec.elapsed_min:.1f} min",
    }
    return _rerun_order_inference(
        session,
        rec,
        trigger=f"stage_{next_stage.lower().replace(' ', '_')}",
        event_reason=stage_note_map.get(next_stage, f"stage moved to {next_stage}"),
    )


def inject_order_event(session: Session, order_id: str, req: InjectEventRequest) -> OrderDTO:
    rec = session.get(OrderRecord, order_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Order '{order_id}' not found.")
    if rec.stage == "Delivered":
        raise HTTPException(status_code=400, detail="Cannot inject events on an already delivered order.")

    rec.elapsed_min = round(rec.elapsed_min + req.elapsed_increment_min, 1)
    ev = req.event_type

    if ev == "traffic_worsens":
        idx = TRAFFIC_LEVELS.index(rec.traffic_level) if rec.traffic_level in TRAFFIC_LEVELS else 1
        rec.traffic_level = TRAFFIC_LEVELS[min(len(TRAFFIC_LEVELS) - 1, idx + 1)]
        rec.congestion_index = min(0.98, max(rec.congestion_index + 0.22, default_congestion_for_traffic(rec.traffic_level)))
        reason = f"traffic got heavier ({rec.traffic_level})"
    elif ev == "rain_starts":
        if rec.weather_condition in ("Clear", "Cloudy", "Fog"):
            rec.weather_condition = "Rain"
        elif rec.weather_condition == "Rain":
            rec.weather_condition = "Heavy rain"
        else:
            rec.weather_condition = "Storm"
        temp, rain = default_weather_metrics(rec.weather_condition)
        rec.temperature_c = temp
        rec.rainfall_mm = max(rec.rainfall_mm + 5.0, rain)
        reason = f"weather shifted to {rec.weather_condition}"
    elif ev == "prep_delay":
        rec.queue_length = min(30.0, rec.queue_length + 4.5)
        rec.kitchen_load = min(1.8, round(rec.kitchen_load + 0.28, 3))
        reason = "kitchen queue backed up"
    else:  # driver_delay
        rec.congestion_index = min(0.98, round(rec.congestion_index + 0.24, 3))
        if rec.traffic_level == "Low":
            rec.traffic_level = "Medium"
        elif rec.traffic_level == "Medium":
            rec.traffic_level = "High"
        rec.route_distance_km = round(min(22.0, rec.route_distance_km + 0.8), 2)
        reason = "driver detour added route delay"

    return _rerun_order_inference(session, rec, trigger=ev, event_reason=reason)


def run_order_what_if(session: Session, order_id: str, req: WhatIfRequest) -> dict[str, Any]:
    rec = session.get(OrderRecord, order_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Order '{order_id}' not found.")

    latest_tr = session.exec(
        select(OrderTraceRecord)
        .where(OrderTraceRecord.order_id == order_id)
        .order_by(OrderTraceRecord.revision.desc())
    ).first()
    if latest_tr is None:
        raise HTTPException(status_code=404, detail="Order trace not found.")

    baseline_steps = json.loads(latest_tr.steps_json)

    alt_traffic = req.traffic_level or rec.traffic_level
    alt_weather = req.weather_condition or rec.weather_condition
    alt_temp, alt_rain = (
        default_weather_metrics(alt_weather)
        if req.weather_condition
        else (rec.temperature_c, rec.rainfall_mm)
    )
    alt_cong = (
        default_congestion_for_traffic(alt_traffic)
        if req.traffic_level
        else rec.congestion_index
    )
    alt_driver_id = req.driver_id or rec.driver_id
    if alt_driver_id not in DRIVER_BY_ID:
        raise HTTPException(status_code=404, detail=f"Driver {alt_driver_id} not found.")

    predictor = get_predictor()
    alt_payload = {
        "order_id": f"{rec.id}-WHATIF",
        "restaurant_id": rec.restaurant_id,
        "zone": rec.zone,
        "driver_id": alt_driver_id,
        "num_items": rec.num_items,
        "order_value": rec.order_value,
        "complexity": rec.complexity,
        "route_distance_km": rec.route_distance_km,
        "hour": req.hour if req.hour is not None else rec.hour,
        "day_of_week": rec.day_of_week,
        "traffic_level": alt_traffic,
        "congestion_index": alt_cong,
        "weather_condition": alt_weather,
        "temperature_c": alt_temp,
        "rainfall_mm": alt_rain,
        "queue_length": rec.queue_length,
        "kitchen_load": req.kitchen_load if req.kitchen_load is not None else rec.kitchen_load,
    }
    alt_traced = predictor.predict_with_trace(
        alt_payload,
        stage=rec.stage,
        elapsed_min=rec.elapsed_min,
    )

    step_diffs = []
    for b_step, a_step in zip(baseline_steps, alt_traced["steps"]):
        changed = b_step["outputs"] != a_step["outputs"]
        step_diffs.append({
            "step_number": b_step["step_number"],
            "name": b_step["name"],
            "changed": changed,
            "baseline_summary": _summarize_step(b_step),
            "what_if_summary": _summarize_step(a_step),
        })

    return {
        "order_id": order_id,
        "baseline_eta_min": rec.current_eta_min,
        "what_if_eta_min": alt_traced["customer_payload"]["eta_min"],
        "eta_delta_min": alt_traced["customer_payload"]["eta_min"] - rec.current_eta_min,
        "baseline_window": [rec.window_low_min, rec.window_high_min],
        "what_if_window": [
            alt_traced["customer_payload"]["window_low_min"],
            alt_traced["customer_payload"]["window_high_min"],
        ],
        "what_if_conditions": {
            "traffic_level": alt_traffic,
            "weather_condition": alt_weather,
            "hour": alt_payload["hour"],
            "kitchen_load": alt_payload["kitchen_load"],
            "driver_id": alt_driver_id,
            "driver_name": DRIVER_BY_ID[alt_driver_id].name,
        },
        "step_diffs": step_diffs,
        "what_if_trace": alt_traced["steps"],
    }


def _summarize_step(step: dict[str, Any]) -> str:
    n = step["step_number"]
    out = step["outputs"]
    if n == 1:
        return f"{out['traffic_level']} traffic, {out['weather_condition']}, {out['driver_name']}"
    if n == 2:
        return f"all_passed={out['all_passed']}"
    if n == 3:
        return f"{out['tabular_vector_length']} scaled inputs"
    if n == 4:
        rain_int = next((f["value"] for f in out["derived_features"] if f["name"] == "rain_peak_dist_interaction"), 0)
        return f"rain*peak*dist={rain_int}"
    if n == 5:
        return f"driver_idx={out['driver_vocab_index']}, rest_idx={out['restaurant_vocab_index']}"
    if n == 6:
        l1 = out["layers"][0]
        return f"relu_1 mean_abs={l1['mean_abs_activation']}, active={l1['active_relu_share']}"
    if n == 7:
        return f"P10={out['raw_p10_min']:.1f}, P50={out['raw_p50_min']:.1f}, P90={out['raw_p90_min']:.1f}"
    if n == 8:
        return f"{out['eta_min']} min ({out['tier']}, {out['confidence']})"
    if n == 9:
        return out["headline_reason"]
    return out["eta_label"]


def get_order_detail(session: Session, order_id: str) -> OrderDTO:
    rec = session.get(OrderRecord, order_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Order '{order_id}' not found.")
    return _format_order_dto(session, rec, include_trace=True)


def get_order_trace(session: Session, order_id: str) -> dict[str, Any]:
    rec = session.get(OrderRecord, order_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Order '{order_id}' not found.")
    traces = session.exec(
        select(OrderTraceRecord)
        .where(OrderTraceRecord.order_id == order_id)
        .order_by(OrderTraceRecord.revision.desc())
    ).all()
    if not traces:
        raise HTTPException(status_code=404, detail=f"Trace for '{order_id}' not found.")

    latest = traces[0]
    return {
        "order_id": order_id,
        "restaurant_name": rec.restaurant_name,
        "zone": rec.zone,
        "stage": rec.stage,
        "current_eta_min": rec.current_eta_min,
        "revision": latest.revision,
        "trigger": latest.trigger,
        "p10_min": latest.p10_min,
        "p50_min": latest.p50_min,
        "p90_min": latest.p90_min,
        "total_duration_ms": latest.total_duration_ms,
        "steps": json.loads(latest.steps_json),
        "revisions": [
            {
                "revision": t.revision,
                "trigger": t.trigger,
                "p50_min": t.p50_min,
                "total_duration_ms": t.total_duration_ms,
                "created_at": t.created_at.isoformat(),
            }
            for t in traces
        ],
    }


def list_orders(session: Session) -> list[OrderDTO]:
    recs = session.exec(select(OrderRecord).order_by(OrderRecord.created_at.desc())).all()
    return [_format_order_dto(session, r, include_trace=False) for r in recs]


def seed_initial_orders_if_empty(session: Session) -> None:
    existing = session.exec(select(OrderRecord)).first()
    if existing is not None:
        return

    # Create 2 realistic sample orders (1 delivered with simulated actual time, 1 active) via real model inference
    sample_1 = create_order(
        session,
        CreateOrderRequest(
            restaurant_id=1,
            zone="Maple District",
            items=[{"menu_item_id": "r1-m1", "quantity": 1}, {"menu_item_id": "r1-m5", "quantity": 1}],
            driver_id=3,
            hour=19,
            day_of_week=4,
            traffic_level="High",
            weather_condition="Rain",
        ),
    )
    rec1 = session.get(OrderRecord, sample_1.id)
    if rec1 is not None:
        rec1.stage = "Delivered"
        rec1.elapsed_min = round(float(rec1.initial_eta_min) + 1.5, 1)
        _rerun_order_inference(session, rec1, trigger="stage_delivered", event_reason=f"delivered in {rec1.elapsed_min} min")

    create_order(
        session,
        CreateOrderRequest(
            restaurant_id=5,
            zone="Harbor Quarter",
            items=[{"menu_item_id": "r5-m2", "quantity": 1}, {"menu_item_id": "r5-m6", "quantity": 1}],
            driver_id=12,
            hour=13,
            day_of_week=2,
            traffic_level="Medium",
            weather_condition="Clear",
        ),
    )
