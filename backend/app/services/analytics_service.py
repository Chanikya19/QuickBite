"""Research & Intelligence analytics aggregation from real DB tables and model_metadata.json."""

from __future__ import annotations

import json
from typing import Any
from sqlmodel import Session, select

from backend.app.db_models import (
    DeliveryAvailability,
    ETAPrediction,
    ETARequest,
    Order,
    Restaurant,
    RestaurantMenu,
)
from backend.app.services.eta_service import get_eta_predictor
from backend.app.services.route_traffic_weather_service import haversine_km


def get_geospatial_analytics(session: Session) -> dict[str, Any]:
    rests = session.exec(select(Restaurant)).all()
    eta_reqs = session.exec(select(ETARequest).order_by(ETARequest.created_at.desc()).limit(100)).all()

    points = [
        {
            "id": r.id,
            "name": r.name,
            "latitude": r.latitude,
            "longitude": r.longitude,
            "cuisine_group": r.cuisine_group,
            "data_provenance": r.data_provenance,
            "is_partner": r.is_partner,
        }
        for r in rests
    ]

    route_vs_straight = []
    for req in eta_reqs:
        r_obj = session.get(Restaurant, req.restaurant_id)
        if r_obj:
            straight = haversine_km(r_obj.latitude, r_obj.longitude, req.customer_lat, req.customer_lon)
            detour = round(req.road_distance_km / max(0.1, straight), 2) if straight > 0 else 1.0
            route_vs_straight.append({
                "eta_request_id": req.id,
                "restaurant_name": req.restaurant_name,
                "straight_line_km": straight,
                "road_distance_km": req.road_distance_km,
                "detour_ratio": detour,
                "route_provider": req.route_provider,
                "free_flow_min": req.route_duration_free_flow_min,
            })

    return {
        "total_discovered_businesses": len(rests),
        "points": points,
        "route_vs_straight": route_vs_straight[:40],
    }


def get_restaurant_intelligence(session: Session) -> dict[str, Any]:
    rests = session.exec(select(Restaurant)).all()
    avail_rows = session.exec(select(DeliveryAvailability)).all()
    menus = session.exec(select(RestaurantMenu)).all()

    avail_map = {a.restaurant_id: a for a in avail_rows}
    menu_map = {m.restaurant_id: m for m in menus}

    cuisine_counts: dict[str, int] = {}
    provenance_counts: dict[str, int] = {}
    delivery_counts: dict[str, int] = {}
    menu_source_counts: dict[str, int] = {}
    prep_verified: list[float] = []
    prep_assumed: list[float] = []

    for r in rests:
        cuisine_counts[r.cuisine_group] = cuisine_counts.get(r.cuisine_group, 0) + 1
        provenance_counts[r.data_provenance] = provenance_counts.get(r.data_provenance, 0) + 1
        da = avail_map.get(r.id)
        d_lbl = da.status_label if da else "Not integrated with QuickBite ETA"
        delivery_counts[d_lbl] = delivery_counts.get(d_lbl, 0) + 1

        m = menu_map.get(r.id)
        m_src = m.menu_source if m else ("admin_link" if (r.official_menu_url or r.website) else "unavailable")
        menu_source_counts[m_src] = menu_source_counts.get(m_src, 0) + 1

        if r.base_prep_time_min is not None and r.prep_time_source == "verified":
            prep_verified.append(r.base_prep_time_min)
        else:
            from ml.cuisine_classifier import CUISINE_PREP_PRIORS_MIN
            prep_assumed.append(CUISINE_PREP_PRIORS_MIN.get(r.cuisine_group, 13.0))

    return {
        "total_businesses": len(rests),
        "cuisine_distribution": [{"cuisine": k, "count": v} for k, v in sorted(cuisine_counts.items(), key=lambda kv: -kv[1])],
        "provenance_mix": [{"provenance": k, "count": v} for k, v in provenance_counts.items()],
        "delivery_availability_mix": [{"status": k, "count": v} for k, v in delivery_counts.items()],
        "menu_completeness_mix": [{"menu_source": k, "count": v} for k, v in menu_source_counts.items()],
        "prep_stats": {
            "verified_count": len(prep_verified),
            "verified_avg_min": round(sum(prep_verified) / len(prep_verified), 2) if prep_verified else None,
            "assumed_count": len(prep_assumed),
            "assumed_avg_min": round(sum(prep_assumed) / len(prep_assumed), 2) if prep_assumed else None,
        },
    }


def get_delivery_performance_analytics(session: Session) -> dict[str, Any]:
    orders = session.exec(select(Order).order_by(Order.created_at.desc())).all()
    delivered = [o for o in orders if o.stage == "Delivered" and o.actual_delivery_min is not None]

    avg_pred = round(sum(o.initial_p50_min for o in orders) / len(orders), 2) if orders else None
    avg_actual = round(sum(o.actual_delivery_min or 0.0 for o in delivered) / len(delivered), 2) if delivered else None
    on_time = (
        round(sum(1 for o in delivered if (o.actual_delivery_min or 0) <= o.initial_p90_min) / len(delivered) * 100.0, 1)
        if delivered
        else None
    )

    return {
        "label": "Simulated partner deliveries only (demo)",
        "total_simulated_orders": len(orders),
        "delivered_count": len(delivered),
        "avg_predicted_p50_min": avg_pred,
        "avg_actual_simulated_min": avg_actual,
        "within_p90_on_time_pct": on_time,
        "orders": [
            {
                "id": o.id,
                "restaurant_id": o.restaurant_id,
                "restaurant_name": o.restaurant_name,
                "customer_address_label": o.customer_address_label,
                "stage": o.stage,
                "initial_p50_min": o.initial_p50_min,
                "current_eta_min": o.current_eta_min,
                "actual_delivery_min": o.actual_delivery_min,
                "total_amount": o.total_amount,
                "payment_method": o.payment_method,
                "payment_status": o.payment_status,
                "created_at": o.created_at.isoformat(),
            }
            for o in orders[:30]
        ],
    }


def get_ml_analytics() -> dict[str, Any]:
    pred = get_eta_predictor()
    return {
        "metadata": pred.metadata,
        "metrics": pred.metrics,
        "architecture": pred.architecture,
        "data_summary": pred.data_summary,
        "feature_distributions": pred.feature_distributions,
        "shap_global": pred.shap_global,
    }


def get_eta_history(session: Session, limit: int = 30) -> list[dict[str, Any]]:
    preds = session.exec(select(ETAPrediction).order_by(ETAPrediction.id.desc()).limit(limit)).all()
    out = []
    for p in preds:
        req = session.get(ETARequest, p.eta_request_id)
        if not req:
            continue
        out.append({
            "eta_request_id": req.id,
            "restaurant_id": req.restaurant_id,
            "restaurant_name": req.restaurant_name,
            "mode": req.mode,
            "road_distance_km": req.road_distance_km,
            "route_provider": req.route_provider,
            "p10_min": p.p10_min,
            "p50_min": p.p50_min,
            "p90_min": p.p90_min,
            "confidence_label": p.confidence_label,
            "eta_story": p.eta_story,
            "created_at": p.created_at.isoformat(),
        })
    return out


def get_eta_trace(session: Session, eta_request_id: str) -> dict[str, Any]:
    from fastapi import HTTPException
    req = session.get(ETARequest, eta_request_id)
    pred = session.exec(select(ETAPrediction).where(ETAPrediction.eta_request_id == eta_request_id)).first()
    if req is None or pred is None:
        raise HTTPException(status_code=404, detail=f"ETA trace '{eta_request_id}' not found.")

    return {
        "eta_request_id": req.id,
        "restaurant_id": req.restaurant_id,
        "restaurant_name": req.restaurant_name,
        "mode": req.mode,
        "model_version": pred.model_version,
        "model_trust": pred.model_trust,
        "p10_min": pred.p10_min,
        "p50_min": pred.p50_min,
        "p90_min": pred.p90_min,
        "uncertainty_min": pred.uncertainty_min,
        "confidence_label": pred.confidence_label,
        "eta_story": pred.eta_story,
        "provenance": json.loads(pred.provenance_json),
        "fallbacks_used": json.loads(pred.fallbacks_used_json),
        "features": json.loads(req.features_json),
        "steps": json.loads(pred.trace_steps_json),
        "shap_contributions": json.loads(pred.shap_contributions_json),
        "suggestions": json.loads(pred.suggestions_json),
        "created_at": pred.created_at.isoformat(),
    }
