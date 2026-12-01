"""ETA estimation (Mode A partner & Mode B hypothetical), replay traces, and dynamic partner courier workflow."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from typing import Any, Optional
import uuid
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlmodel import Session, select

from backend.app.core.config import settings
from backend.app.db_models import (
    DeliveryEvent,
    Driver,
    DriverAssignment,
    ETAPrediction,
    ETARequest,
    MenuItem,
    Order,
    OrderItem,
    Restaurant,
)
from backend.app.services.route_traffic_weather_service import (
    get_route,
    get_traffic,
    get_weather,
    haversine_km,
)
from ml.cuisine_classifier import CUISINE_PREP_PRIORS_MIN
from ml.inference import (
    ETAPredictor,
    MODEL_TRUST_NOTE,
    STAGE_ORDER,
)

_PREDICTOR: ETAPredictor | None = None


def get_eta_predictor() -> ETAPredictor:
    global _PREDICTOR
    if _PREDICTOR is None:
        _PREDICTOR = ETAPredictor(
            models_dir=settings.ml_models_dir,
            processed_dir=settings.ml_processed_dir,
        )
    return _PREDICTOR


def _local_clock_from_tz(tz_name: str) -> tuple[int, int, int]:
    try:
        dt = datetime.now(ZoneInfo(tz_name))
    except Exception:
        dt = datetime.now(timezone.utc)
    return dt.hour, dt.weekday(), (1 if dt.weekday() >= 5 else 0)


async def estimate_eta(
    session: Session,
    *,
    restaurant_id: str,
    customer_lat: float,
    customer_lon: float,
    num_items: int = 2,
    driver_id: Optional[int] = None,
    sim_traffic_ratio: Optional[float] = None,
    sim_weather_group: Optional[str] = None,
) -> dict[str, Any]:
    """Run real route + traffic + weather + Keras DNN inference and persist ETARequest/ETAPrediction."""
    rest = session.get(Restaurant, restaurant_id)
    if rest is None:
        raise HTTPException(status_code=404, detail=f"Restaurant '{restaurant_id}' not found.")

    is_partner = bool(rest.is_partner)
    mode = "mode_a_partner" if is_partner else "mode_b_research"
    mode_label = (
        "Verified partner delivery estimate (simulated courier workflow)"
        if is_partner
        else "Estimated journey time, hypothetical delivery scenario. This restaurant's delivery service is not verified."
    )

    # 1. Real route, weather, and traffic (auto-retrieved from coordinates)
    route_res = await get_route(rest.latitude, rest.longitude, customer_lat, customer_lon)
    weather_res = await get_weather(customer_lat, customer_lon)

    hour, dow, is_weekend = _local_clock_from_tz(weather_res.get("timezone", "UTC"))
    mid_lat = (rest.latitude + customer_lat) / 2.0
    mid_lon = (rest.longitude + customer_lon) / 2.0
    traffic_res = await get_traffic(mid_lat, mid_lon, hour_local=hour)

    # Research-only simulation overrides (only when explicitly requested on research pages)
    fallbacks_used = list(route_res.get("fallbacks_used", []))
    if not traffic_res["is_live"]:
        fallbacks_used.append("traffic_modelled_prior")
    if not weather_res["is_live"]:
        fallbacks_used.append("weather_fallback")

    traffic_ratio = float(sim_traffic_ratio) if sim_traffic_ratio is not None else float(traffic_res["traffic_delay_ratio"])
    traffic_source = "modelled" if (sim_traffic_ratio is not None or traffic_res["traffic_source"] != "live") else "live"
    weather_group = str(sim_weather_group) if sim_weather_group is not None else str(weather_res["weather_code_group"])

    # 2. Prep time & Courier features
    if rest.base_prep_time_min is not None and rest.prep_time_source == "verified":
        prep_min = float(rest.base_prep_time_min)
        prep_source = "verified"
    else:
        prep_min = float(CUISINE_PREP_PRIORS_MIN.get(rest.cuisine_group, 13.0))
        prep_source = "assumed"

    hist_prep_prior = float(CUISINE_PREP_PRIORS_MIN.get(rest.cuisine_group, 13.0))
    size_class = "Small" if num_items <= 2 else ("Medium" if num_items <= 4 else "Large")

    courier_obj: Optional[Driver] = None
    if is_partner:
        if driver_id is not None:
            courier_obj = session.get(Driver, driver_id)
        if courier_obj is None:
            courier_obj = session.exec(select(Driver).order_by(Driver.id)).first()
    if courier_obj is not None:
        courier_id_val = courier_obj.id
        courier_exp = courier_obj.experience_months
        courier_rating = courier_obj.rating
        courier_to_rest_km = 1.1
        hist_deliv_prior = courier_obj.historical_avg_delivery_min
    else:
        courier_id_val = 0
        courier_exp = 18
        courier_rating = 4.6
        courier_to_rest_km = 1.4
        hist_deliv_prior = 28.0

    raw_features = {
        "road_distance_km": route_res["road_distance_km"],
        "route_duration_free_flow_min": route_res["route_duration_free_flow_min"],
        "traffic_delay_ratio": traffic_ratio,
        "traffic_source": traffic_source,
        "temperature_c": weather_res["temperature_c"],
        "precipitation_mm": weather_res["precipitation_mm"],
        "wind_speed": weather_res["wind_speed_kmh"],
        "weather_code_group": weather_group,
        "prep_time_estimate_min": prep_min,
        "prep_time_source": prep_source,
        "num_items": num_items,
        "order_size_class": size_class,
        "hour": hour,
        "day_of_week": dow,
        "is_weekend": is_weekend,
        "courier_to_restaurant_km": courier_to_rest_km,
        "courier_experience_months": courier_exp,
        "courier_rating": courier_rating,
        "historical_prep_prior_min": hist_prep_prior,
        "historical_delivery_prior_min": hist_deliv_prior,
        "cuisine_group": rest.cuisine_group,
        "courier_id": courier_id_val,
    }

    upstream_steps = [
        {
            "step_number": 1,
            "name": "Location & discovery",
            "algorithm": f"Provenance: {rest.data_provenance}",
            "why_exists": "Pins exact restaurant and customer coordinates before computing any road route.",
            "technical_note": f"Restaurant '{rest.name}' ({rest.latitude:.4f}, {rest.longitude:.4f}) -> Customer ({customer_lat:.4f}, {customer_lon:.4f}).",
            "duration_ms": 0.2,
            "inputs": {"restaurant_id": rest.id, "mode": mode},
            "outputs": {"straight_line_km": haversine_km(rest.latitude, rest.longitude, customer_lat, customer_lon), "cuisine_group": rest.cuisine_group},
        },
        {
            "step_number": 2,
            "name": "Road routing",
            "algorithm": f"Provider: {route_res['provider']}",
            "why_exists": "Measures real drivable road distance and free-flow travel time instead of straight-line guesses.",
            "technical_note": route_res["route_note"],
            "duration_ms": 1.0,
            "inputs": {"from": [rest.latitude, rest.longitude], "to": [customer_lat, customer_lon]},
            "outputs": {"road_distance_km": route_res["road_distance_km"], "free_flow_min": route_res["route_duration_free_flow_min"], "is_road_route": route_res["is_road_route"]},
        },
        {
            "step_number": 3,
            "name": "Traffic intelligence",
            "algorithm": traffic_res["status_label"],
            "why_exists": "Adjusts free-flow route duration for current congestion or an explicit time-of-day prior.",
            "technical_note": f"Source={traffic_source}; ratio={traffic_ratio:.2f}x ({traffic_res['congestion_label']}).",
            "duration_ms": 0.5,
            "inputs": {"midpoint": [round(mid_lat, 4), round(mid_lon, 4)], "hour_local": hour},
            "outputs": {"traffic_source": traffic_source, "traffic_delay_ratio": traffic_ratio, "fetched_at": traffic_res["fetched_at"]},
        },
        {
            "step_number": 4,
            "name": "Weather conditions",
            "algorithm": weather_res["attribution"],
            "why_exists": "Accounts for rain, wind, fog, and temperature along the route.",
            "technical_note": f"0.1° grid ({weather_res['grid_lat']}, {weather_res['grid_lon']}), tz={weather_res['timezone']}.",
            "duration_ms": 0.5,
            "inputs": {"grid_lat": weather_res["grid_lat"], "grid_lon": weather_res["grid_lon"]},
            "outputs": {
                "weather_code_group": weather_group,
                "temperature_c": weather_res["temperature_c"],
                "precipitation_mm": weather_res["precipitation_mm"],
                "wind_speed_kmh": weather_res["wind_speed_kmh"],
                "fetched_at": weather_res["fetched_at"],
            },
        },
    ]

    # Re-number upstream steps cleanly inside predictor
    predictor = get_eta_predictor()
    dnn_available = True
    try:
        traced = predictor.predict_with_trace(raw_features, {"upstream_steps": upstream_steps})
    except Exception:
        # Labelled fallback ONLY if Keras inference fails unexpectedly
        dnn_available = False
        fallbacks_used.append("dnn_unavailable_linear_fallback")
        est = max(8.0, prep_min + route_res["route_duration_free_flow_min"] * traffic_ratio + 3.0)
        traced = {
            "ordered_features": raw_features,
            "p10_min": round(est * 0.85, 2),
            "p50_min": round(est, 2),
            "p90_min": round(est * 1.2, 2),
            "eta_min": int(round(est)),
            "window_low_min": int(round(est * 0.85)),
            "window_high_min": int(round(est * 1.2)),
            "uncertainty_min": round(est * 0.35, 2),
            "confidence_label": "Low confidence (fallback)",
            "tier": "Standard",
            "model_version": "fallback-arithmetic",
            "model_trust": MODEL_TRUST_NOTE,
            "explanation": {
                "method": "Fallback estimate (DNN unavailable)",
                "baseline_eta_min": round(est, 2),
                "predicted_p50_min": round(est, 2),
                "eta_story": "DNN unavailable; showing route-plus-prep arithmetic fallback.",
                "contributions": [],
                "suggestions": [],
            },
            "steps": upstream_steps,
            "total_duration_ms": 2.2,
        }

    # Re-index step_numbers 1..N sequentially
    for idx, st in enumerate(traced["steps"], start=1):
        st["step_number"] = idx

    provenance = {
        "restaurant_provenance": rest.data_provenance,
        "prep_time_source": prep_source,
        "prep_time_label": "Verified partner prep time" if prep_source == "verified" else "Assumed preparation time",
        "route_provider": route_res["provider"],
        "is_road_route": route_res["is_road_route"],
        "route_note": route_res["route_note"],
        "traffic_source": traffic_source,
        "traffic_status_label": traffic_res["status_label"],
        "traffic_prior_label": traffic_res.get("prior_label"),
        "traffic_timestamp": traffic_res["fetched_at"],
        "weather_provider": weather_res["provider"],
        "weather_attribution": weather_res["attribution"],
        "weather_attribution_url": weather_res["attribution_url"],
        "weather_timestamp": weather_res["fetched_at"],
        "courier_mode": "Simulated partner fleet" if is_partner else "Assumed courier baseline",
        "simulation_override_active": sim_traffic_ratio is not None or sim_weather_group is not None,
    }

    req_id = f"ETA-{uuid.uuid4().hex[:8].upper()}"
    session.add(
        ETARequest(
            id=req_id,
            restaurant_id=rest.id,
            restaurant_name=rest.name,
            mode=mode,
            customer_lat=customer_lat,
            customer_lon=customer_lon,
            num_items=num_items,
            order_size_class=size_class,
            route_provider=route_res["provider"],
            road_distance_km=route_res["road_distance_km"],
            route_duration_free_flow_min=route_res["route_duration_free_flow_min"],
            features_json=json.dumps(traced["ordered_features"]),
        )
    )
    session.add(
        ETAPrediction(
            eta_request_id=req_id,
            model_version=traced["model_version"],
            p10_min=traced["p10_min"],
            p50_min=traced["p50_min"],
            p90_min=traced["p90_min"],
            uncertainty_min=traced["uncertainty_min"],
            confidence_label=traced["confidence_label"],
            eta_story=traced["explanation"]["eta_story"],
            model_trust=MODEL_TRUST_NOTE,
            fallbacks_used_json=json.dumps(fallbacks_used),
            provenance_json=json.dumps(provenance),
            trace_steps_json=json.dumps(traced["steps"]),
            shap_contributions_json=json.dumps(traced["explanation"]["contributions"]),
            suggestions_json=json.dumps(traced["explanation"]["suggestions"]),
        )
    )
    session.commit()

    return {
        "eta_request_id": req_id,
        "restaurant_id": rest.id,
        "restaurant_name": rest.name,
        "mode": mode,
        "mode_label": mode_label,
        "is_partner": is_partner,
        "dnn_available": dnn_available,
        "p10": round(traced["p10_min"], 1),
        "p50": round(traced["p50_min"], 1),
        "p90": round(traced["p90_min"], 1),
        "eta_min": traced["eta_min"],
        "window_low_min": traced["window_low_min"],
        "window_high_min": traced["window_high_min"],
        "uncertainty": traced["uncertainty_min"],
        "confidence_label": traced["confidence_label"],
        "tier": traced["tier"],
        "model_version": traced["model_version"],
        "model_trust": MODEL_TRUST_NOTE,
        "eta_story": traced["explanation"]["eta_story"],
        "feature_contributions": traced["explanation"]["contributions"],
        "suggestions": traced["explanation"]["suggestions"],
        "provenance": provenance,
        "fallbacks_used": fallbacks_used,
        "route": route_res,
        "traffic": traffic_res,
        "weather": weather_res,
        "features": traced["ordered_features"],
        "trace_steps": traced["steps"],
        "total_duration_ms": traced["total_duration_ms"],
    }


async def place_partner_simulated_order(
    session: Session,
    *,
    restaurant_id: str,
    customer_lat: float,
    customer_lon: float,
    customer_address_label: str,
    items: list[dict[str, Any]],
    payment_method: str = "card_demo",
    payment_last4: Optional[str] = None,
    delivery_fee: Optional[float] = None,
    service_fee: Optional[float] = None,
    tip_amount: float = 0.0,
    promo_code: Optional[str] = None,
    delivery_instructions: Optional[str] = None,
    recipient_name: Optional[str] = None,
) -> dict[str, Any]:
    """Mode A ONLY: place a simulated partner delivery workflow order. Never allowed for non-partner OSM restaurants."""
    rest = session.get(Restaurant, restaurant_id)
    if rest is None:
        raise HTTPException(status_code=404, detail=f"Restaurant '{restaurant_id}' not found.")
    if not rest.is_partner:
        raise HTTPException(
            status_code=400,
            detail="Orders are only supported for verified partner restaurants. Use hypothetical ETA estimation for non-partner businesses.",
        )

    total_qty = sum(int(it["quantity"]) for it in items)
    eta_res = await estimate_eta(
        session,
        restaurant_id=rest.id,
        customer_lat=customer_lat,
        customer_lon=customer_lon,
        num_items=max(1, total_qty),
    )

    order_id = f"ORD-{uuid.uuid4().hex[:8].upper()}"
    subtotal_amt = 0.0
    order_items: list[OrderItem] = []
    for it in items:
        mi = session.get(MenuItem, it["menu_item_id"])
        if mi is None or mi.restaurant_id != rest.id:
            raise HTTPException(status_code=422, detail=f"Invalid menu item '{it['menu_item_id']}'.")
        qty = int(it["quantity"])
        if mi.price is not None:
            subtotal_amt += mi.price * qty
        order_items.append(
            OrderItem(
                order_id=order_id,
                menu_item_id=mi.id,
                item_name=mi.name,
                quantity=qty,
                unit_price=mi.price,
            )
        )

    road_km = float(eta_res["route"]["road_distance_km"])
    calc_delivery_fee = round(delivery_fee if delivery_fee is not None else min(4.99, max(1.99, 1.49 + road_km * 0.45)), 2)
    calc_service_fee = round(service_fee if service_fee is not None else min(3.50, max(0.99, subtotal_amt * 0.06)), 2)
    clean_promo = (promo_code or "").strip().upper() or None
    discount_amt = 0.0
    if clean_promo == "QUICKBITE10":
        discount_amt = round(subtotal_amt * 0.10, 2)
    elif clean_promo == "FREEDEL":
        discount_amt = calc_delivery_fee
    calc_tip = round(max(0.0, float(tip_amount)), 2)
    total_amt = round(max(0.0, subtotal_amt + calc_delivery_fee + calc_service_fee - discount_amt + calc_tip), 2)
    pay_status = "pay_on_delivery_demo" if payment_method == "pay_on_delivery_demo" else "paid_demo"

    driver = session.exec(select(Driver).order_by(Driver.id)).first()
    driver_id = driver.id if driver else 1

    order = Order(
        id=order_id,
        restaurant_id=rest.id,
        restaurant_name=rest.name,
        customer_lat=customer_lat,
        customer_lon=customer_lon,
        customer_address_label=customer_address_label,
        eta_request_id=eta_res["eta_request_id"],
        is_simulated_workflow=True,
        stage="Placed",
        elapsed_min=0.0,
        initial_p10_min=eta_res["p10"],
        initial_p50_min=eta_res["p50"],
        initial_p90_min=eta_res["p90"],
        current_eta_min=eta_res["eta_min"],
        current_p10_min=eta_res["window_low_min"],
        current_p90_min=eta_res["window_high_min"],
        subtotal=round(subtotal_amt, 2),
        delivery_fee=calc_delivery_fee,
        service_fee=calc_service_fee,
        discount_amount=discount_amt,
        tip_amount=calc_tip,
        promo_code=clean_promo,
        total_amount=total_amt,
        payment_method=payment_method,
        payment_last4=payment_last4,
        payment_status=pay_status,
        delivery_instructions=delivery_instructions,
        recipient_name=recipient_name,
    )
    session.add(order)
    for oi in order_items:
        session.add(oi)
    session.add(
        DriverAssignment(
            order_id=order_id,
            driver_id=driver_id,
            courier_to_restaurant_km=1.1,
        )
    )
    session.add(
        DeliveryEvent(
            order_id=order_id,
            event_type="order_placed",
            stage="Placed",
            elapsed_min=0.0,
            previous_eta_min=eta_res["eta_min"],
            new_eta_min=eta_res["eta_min"],
            delta_min=0,
            reason=eta_res["eta_story"],
            trace_steps_json=json.dumps(eta_res["trace_steps"]),
        )
    )
    session.commit()
    return get_order_tracking_payload(session, order_id)


def get_order_tracking_payload(session: Session, order_id: str) -> dict[str, Any]:
    order = session.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail=f"Order '{order_id}' not found.")
    items = session.exec(select(OrderItem).where(OrderItem.order_id == order.id)).all()
    assign = session.exec(select(DriverAssignment).where(DriverAssignment.order_id == order.id)).first()
    driver = session.get(Driver, assign.driver_id) if assign else None
    events = session.exec(select(DeliveryEvent).where(DeliveryEvent.order_id == order.id).order_by(DeliveryEvent.id)).all()
    pred = session.exec(select(ETAPrediction).where(ETAPrediction.eta_request_id == order.eta_request_id)).first()
    req = session.get(ETARequest, order.eta_request_id)
    rest = session.get(Restaurant, order.restaurant_id)

    return {
        "id": order.id,
        "restaurant_id": order.restaurant_id,
        "restaurant_name": order.restaurant_name,
        "restaurant_lat": rest.latitude if rest else None,
        "restaurant_lon": rest.longitude if rest else None,
        "customer_lat": order.customer_lat,
        "customer_lon": order.customer_lon,
        "customer_address_label": order.customer_address_label,
        "eta_request_id": order.eta_request_id,
        "workflow_label": "Simulated delivery workflow (demo)",
        "reestimate_note": "Model-based re-estimate (not live GPS)",
        "model_trust": MODEL_TRUST_NOTE,
        "stage": order.stage,
        "elapsed_min": order.elapsed_min,
        "initial_p10_min": order.initial_p10_min,
        "initial_p50_min": order.initial_p50_min,
        "initial_p90_min": order.initial_p90_min,
        "current_eta_min": order.current_eta_min,
        "current_p10_min": order.current_p10_min,
        "current_p90_min": order.current_p90_min,
        "actual_delivery_min": order.actual_delivery_min,
        "subtotal": order.subtotal,
        "delivery_fee": order.delivery_fee,
        "service_fee": order.service_fee,
        "discount_amount": order.discount_amount,
        "tip_amount": order.tip_amount,
        "promo_code": order.promo_code,
        "total_amount": order.total_amount,
        "payment_method": order.payment_method,
        "payment_last4": order.payment_last4,
        "payment_status": order.payment_status,
        "delivery_instructions": order.delivery_instructions,
        "recipient_name": order.recipient_name,
        "created_at": order.created_at.isoformat(),
        "road_distance_km": req.road_distance_km if req else None,
        "route_provider": req.route_provider if req else None,
        "provenance": json.loads(pred.provenance_json) if pred else {},
        "items": [{"name": i.item_name, "quantity": i.quantity, "unit_price": i.unit_price} for i in items],
        "driver": {
            "id": driver.id,
            "name": driver.name,
            "rating": driver.rating,
            "experience_months": driver.experience_months,
            "vehicle_type": driver.vehicle_type,
            "on_time_rate": driver.on_time_rate,
        } if driver else None,
        "events": [
            {
                "id": e.id,
                "event_type": e.event_type,
                "stage": e.stage,
                "elapsed_min": e.elapsed_min,
                "previous_eta_min": e.previous_eta_min,
                "new_eta_min": e.new_eta_min,
                "delta_min": e.delta_min,
                "reason": e.reason,
                "created_at": e.created_at.isoformat(),
            }
            for e in events
        ],
    }


async def update_partner_order_lifecycle(
    session: Session,
    order_id: str,
    *,
    advance: bool = False,
    event_type: Optional[str] = None,
) -> dict[str, Any]:
    """Re-run DNN inference on stage transitions or simulated weather/traffic events."""
    order = session.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail=f"Order '{order_id}' not found.")
    if order.stage == "Delivered":
        return get_order_tracking_payload(session, order_id)

    req = session.get(ETARequest, order.eta_request_id)
    features = json.loads(req.features_json) if req else {}
    prev_eta = order.current_eta_min

    sim_traffic = float(features.get("traffic_delay_ratio", 1.25))
    sim_weather = str(features.get("weather_code_group", "Clear"))
    reason = "Stage advanced"

    if advance:
        idx = STAGE_ORDER.index(order.stage)
        order.stage = STAGE_ORDER[min(len(STAGE_ORDER) - 1, idx + 1)]
        rem_stages = max(1, (len(STAGE_ORDER) - 1) - idx)
        order.elapsed_min = round(order.elapsed_min + max(2.0, order.current_eta_min / rem_stages), 1)
        reason = f"Stage moved to {order.stage}"
        trigger = f"stage_{order.stage.lower().replace(' ', '_')}"
    elif event_type == "traffic_worsens":
        sim_traffic = round(min(2.5, sim_traffic + 0.35), 3)
        reason = f"Traffic snapshot worsened ({sim_traffic:.2f}x)"
        trigger = "traffic_worsens"
    elif event_type == "rain_starts":
        sim_weather = "Rain" if sim_weather in ("Clear", "Cloudy", "Fog") else "Storm"
        reason = f"Weather snapshot shifted to {sim_weather}"
        trigger = "rain_starts"
    else:
        sim_traffic = round(min(2.5, sim_traffic + 0.2), 3)
        reason = "Courier route delay detected"
        trigger = event_type or "courier_delay"

    features["traffic_delay_ratio"] = sim_traffic
    features["weather_code_group"] = sim_weather

    predictor = get_eta_predictor()
    traced = predictor.predict_with_trace(
        features,
        {"upstream_steps": []},
        stage=order.stage,
        elapsed_min=order.elapsed_min,
    )
    if order.stage == "Delivered":
        order.actual_delivery_min = order.elapsed_min
    order.current_eta_min = traced["eta_min"]
    order.current_p10_min = traced["window_low_min"]
    order.current_p90_min = traced["window_high_min"]
    order.updated_at = datetime.now(timezone.utc)

    if req:
        req.features_json = json.dumps(features)
        session.add(req)
    session.add(order)

    delta = traced["eta_min"] - prev_eta
    sign = "+" if delta > 0 else ""
    session.add(
        DeliveryEvent(
            order_id=order.id,
            event_type=trigger,
            stage=order.stage,
            elapsed_min=order.elapsed_min,
            previous_eta_min=prev_eta,
            new_eta_min=traced["eta_min"],
            delta_min=delta,
            reason=f"{sign}{delta} min · {reason}" if delta != 0 else reason,
            trace_steps_json=json.dumps(traced["steps"]),
        )
    )
    session.commit()
    return get_order_tracking_payload(session, order_id)
