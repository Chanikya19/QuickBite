"""FastAPI API routes for QuickBite Customer app and Behind the scenes."""

from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session

from backend.app.db import get_session
from backend.app.schemas.api import (
    AdvanceOrderRequest,
    CreateOrderRequest,
    DriverDTO,
    InjectEventRequest,
    MenuItemDTO,
    OrderDTO,
    RestaurantDetailDTO,
    RestaurantSummaryDTO,
    WhatIfRequest,
)
from backend.app.services.order_service import (
    advance_order,
    create_order,
    get_order_detail,
    get_order_trace,
    get_predictor,
    inject_order_event,
    list_orders,
    run_order_what_if,
)
from ml.catalog import (
    CUISINES,
    DRIVERS,
    RESTAURANT_BY_ID,
    RESTAURANTS,
    TRAFFIC_LEVELS,
    WEATHER_CONDITIONS,
    ZONE_BY_NAME,
    ZONES,
    compute_zone_distance_km,
    get_zone_distance_matrix,
)
from ml.inference import CONFIDENCE_THRESHOLDS, STAGE_ORDER, TIER_THRESHOLDS, classify_tier

router = APIRouter()


def _db_session() -> Session:
    with get_session() as session:
        yield session


@router.get("/meta", tags=["system"])
def get_meta() -> dict:
    pred = get_predictor()
    return {
        "model_version": pred.metadata["model_version"],
        "data_source_label": pred.data_summary["data_source_label"],
        "zones": [z.name for z in ZONES],
        "cuisines": CUISINES,
        "traffic_levels": TRAFFIC_LEVELS,
        "weather_conditions": WEATHER_CONDITIONS,
        "stages": STAGE_ORDER,
        "confidence_thresholds": CONFIDENCE_THRESHOLDS,
        "tier_thresholds": TIER_THRESHOLDS,
    }


@router.get("/zones", tags=["catalog"])
def get_zones() -> dict:
    return {
        "zones": [
            {
                "id": z.id,
                "name": z.name,
                "description": z.description,
                "base_congestion": z.base_congestion,
            }
            for z in ZONES
        ],
        "distances_km": get_zone_distance_matrix(),
    }


@router.get("/restaurants", response_model=list[RestaurantSummaryDTO], tags=["catalog"])
def list_restaurants(
    zone: str = Query(default="Maple District"),
    traffic_level: str = Query(default="Medium"),
    weather_condition: str = Query(default="Clear"),
    hour: int = Query(default=19, ge=0, le=23),
    kitchen_load: Optional[float] = Query(default=None, ge=0.1, le=2.0),
    driver_id: int = Query(default=1, ge=1, le=200),
    cuisine: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
) -> list[RestaurantSummaryDTO]:
    if zone not in ZONE_BY_NAME:
        raise HTTPException(status_code=422, detail=f"Unknown delivery zone '{zone}'.")

    pred = get_predictor()
    filtered = [
        r for r in RESTAURANTS
        if (not cuisine or r.cuisine.lower() == cuisine.lower())
        and (not search or search.lower() in r.name.lower() or search.lower() in r.cuisine.lower())
    ]
    if not filtered:
        return []

    batch_rows = [
        pred.build_raw_feature_row({
            "restaurant_id": r.id,
            "zone": zone,
            "driver_id": driver_id,
            "num_items": 2,
            "order_value": 24.0,
            "complexity": 1.0,
            "hour": hour,
            "day_of_week": 4,
            "traffic_level": traffic_level,
            "weather_condition": weather_condition,
            "kitchen_load": kitchen_load,
        })
        for r in filtered
    ]
    quantiles = pred.predict_batch_badges(batch_rows)

    out: list[RestaurantSummaryDTO] = []
    for r, (p10, p50, p90) in zip(filtered, quantiles):
        low = max(8, int(round(p10)))
        high = max(low + 2, int(round(p90)))
        eta = int(round(p50))
        out.append(
            RestaurantSummaryDTO(
                id=r.id,
                name=r.name,
                cuisine=r.cuisine,
                zone_name=r.zone_name,
                base_prep_time_min=r.base_prep_time_min,
                rating=r.rating,
                price_level=r.price_level,
                route_distance_km=compute_zone_distance_km(r.id, zone),
                eta_min=eta,
                window_low_min=low,
                window_high_min=high,
                eta_label=f"{low} to {high} min",
                tier=classify_tier(p50),
            )
        )
    return out


@router.get("/restaurants/{restaurant_id}/menu", response_model=RestaurantDetailDTO, tags=["catalog"])
def get_restaurant_menu(
    restaurant_id: int,
    zone: str = Query(default="Maple District"),
    traffic_level: str = Query(default="Medium"),
    weather_condition: str = Query(default="Clear"),
    hour: int = Query(default=19, ge=0, le=23),
    kitchen_load: Optional[float] = Query(default=None, ge=0.1, le=2.0),
    driver_id: int = Query(default=1, ge=1, le=200),
) -> RestaurantDetailDTO:
    rest = RESTAURANT_BY_ID.get(restaurant_id)
    if rest is None:
        raise HTTPException(status_code=404, detail=f"Restaurant {restaurant_id} not found.")
    if zone not in ZONE_BY_NAME:
        raise HTTPException(status_code=422, detail=f"Unknown delivery zone '{zone}'.")

    pred = get_predictor()
    raw = pred.build_raw_feature_row({
        "restaurant_id": rest.id,
        "zone": zone,
        "driver_id": driver_id,
        "num_items": 2,
        "order_value": 24.0,
        "complexity": 1.0,
        "hour": hour,
        "day_of_week": 4,
        "traffic_level": traffic_level,
        "weather_condition": weather_condition,
        "kitchen_load": kitchen_load,
    })
    p10, p50, p90 = pred.predict_quantiles_direct(raw)
    low = max(8, int(round(p10)))
    high = max(low + 2, int(round(p90)))
    return RestaurantDetailDTO(
        id=rest.id,
        name=rest.name,
        cuisine=rest.cuisine,
        zone_name=rest.zone_name,
        base_prep_time_min=rest.base_prep_time_min,
        rating=rest.rating,
        price_level=rest.price_level,
        route_distance_km=compute_zone_distance_km(rest.id, zone),
        eta_min=int(round(p50)),
        window_low_min=low,
        window_high_min=high,
        eta_label=f"{low} to {high} min",
        tier=classify_tier(p50),
        queue_length=raw["queue_length"],
        kitchen_load=raw["kitchen_load"],
        menu=[
            MenuItemDTO(
                id=m.id,
                name=m.name,
                description=m.description,
                price=m.price,
                prep_complexity=m.prep_complexity,
                category=m.category,
            )
            for m in rest.menu
        ],
    )


@router.get("/drivers", response_model=list[DriverDTO], tags=["catalog"])
def get_drivers() -> list[DriverDTO]:
    return [
        DriverDTO(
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
        for d in DRIVERS
    ]


@router.post("/orders", response_model=OrderDTO, status_code=201, tags=["orders"])
def post_order(req: CreateOrderRequest, session: Session = Depends(_db_session)) -> OrderDTO:
    return create_order(session, req)


@router.get("/orders", response_model=list[OrderDTO], tags=["orders"])
def get_orders(session: Session = Depends(_db_session)) -> list[OrderDTO]:
    return list_orders(session)


@router.get("/orders/{order_id}", response_model=OrderDTO, tags=["orders"])
def get_order(order_id: str, session: Session = Depends(_db_session)) -> OrderDTO:
    return get_order_detail(session, order_id)


@router.get("/orders/{order_id}/trace", tags=["orders"])
def get_trace(order_id: str, session: Session = Depends(_db_session)) -> dict:
    return get_order_trace(session, order_id)


@router.post("/orders/{order_id}/advance", response_model=OrderDTO, tags=["orders"])
def post_advance_order(
    order_id: str,
    req: AdvanceOrderRequest = AdvanceOrderRequest(),
    session: Session = Depends(_db_session),
) -> OrderDTO:
    return advance_order(session, order_id, req)


@router.post("/orders/{order_id}/events", response_model=OrderDTO, tags=["orders"])
def post_order_event(
    order_id: str,
    req: InjectEventRequest,
    session: Session = Depends(_db_session),
) -> OrderDTO:
    return inject_order_event(session, order_id, req)


@router.post("/orders/{order_id}/what-if", tags=["orders"])
def post_what_if(
    order_id: str,
    req: WhatIfRequest,
    session: Session = Depends(_db_session),
) -> dict:
    return run_order_what_if(session, order_id, req)


@router.get("/model/metrics", tags=["model"])
def get_model_metrics() -> dict:
    pred = get_predictor()
    return {
        **pred.metrics,
        "training_history": pred.metadata["training_history"],
        "model_version": pred.metadata["model_version"],
    }


@router.get("/model/architecture", tags=["model"])
def get_model_architecture() -> dict:
    pred = get_predictor()
    return {
        "architecture": pred.architecture,
        "metadata": pred.metadata,
    }


@router.get("/analytics/summary", tags=["analytics"])
def get_analytics_summary(session: Session = Depends(_db_session)) -> dict:
    pred = get_predictor()
    orders = list_orders(session)
    return {
        "data_summary": pred.data_summary,
        "feature_distributions": pred.feature_distributions,
        "shap_global": pred.shap_global,
        "recent_orders_count": len(orders),
        "recent_orders": [
            {
                "id": o.id,
                "restaurant_name": o.restaurant_name,
                "zone": o.zone,
                "stage": o.stage,
                "initial_eta_min": o.initial_eta_min,
                "current_eta_min": o.current_eta_min,
                "actual_delivery_min": o.actual_delivery_min,
                "traffic_level": o.traffic_level,
                "weather_condition": o.weather_condition,
            }
            for o in orders[:15]
        ],
    }


@router.get("/demo/scenarios", tags=["demo"])
def get_demo_scenarios() -> list[dict]:
    rookie_driver = min(DRIVERS, key=lambda d: d.experience_months)
    veteran_driver = max(DRIVERS, key=lambda d: d.experience_months)
    return [
        {
            "id": "rush_hour_rain",
            "name": "Rush hour in rain",
            "description": "Friday 7 PM dinner peak with heavy traffic and rain.",
            "zone": "Station Square",
            "restaurant_id": 5,
            "hour": 19,
            "day_of_week": 4,
            "traffic_level": "Jam",
            "weather_condition": "Heavy rain",
            "kitchen_load": 1.25,
            "driver_id": veteran_driver.id,
        },
        {
            "id": "quiet_afternoon",
            "name": "Quiet afternoon",
            "description": "Mid-afternoon clear weather, open roads, short kitchen queue.",
            "zone": "Maple District",
            "restaurant_id": 3,
            "hour": 15,
            "day_of_week": 2,
            "traffic_level": "Low",
            "weather_condition": "Clear",
            "kitchen_load": 0.35,
            "driver_id": veteran_driver.id,
        },
        {
            "id": "long_distance",
            "name": "Long distance",
            "description": "Cross-town route from Cedar Heights to Oakwood Park.",
            "zone": "Oakwood Park",
            "restaurant_id": 13,
            "hour": 18,
            "day_of_week": 3,
            "traffic_level": "High",
            "weather_condition": "Cloudy",
            "kitchen_load": 0.85,
            "driver_id": 8,
        },
        {
            "id": "new_driver",
            "name": "New driver",
            "description": "Same busy dinner route assigned to a newer driver.",
            "zone": "Harbor Quarter",
            "restaurant_id": 1,
            "hour": 19,
            "day_of_week": 5,
            "traffic_level": "High",
            "weather_condition": "Fog",
            "kitchen_load": 0.95,
            "driver_id": rookie_driver.id,
        },
    ]
