"""Typed FastAPI routes for QuickBite ETA (Phases 1-9)."""

from __future__ import annotations

from typing import Any, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from backend.app.core.config import load_providers_config, settings
from backend.app.database_v4 import get_session
from backend.app.db_models import CustomerLocation, DeliveryAvailability, MenuItem, Restaurant
from backend.app.services.analytics_service import (
    get_delivery_performance_analytics,
    get_eta_history,
    get_eta_trace,
    get_geospatial_analytics,
    get_ml_analytics,
    get_restaurant_intelligence,
)
from backend.app.services.auth_admin_service import (
    admin_add_menu_item,
    admin_upsert_restaurant,
    authenticate_user,
    get_providers_health_payload,
    require_role,
    verify_session_token,
)
from backend.app.services.discovery_service import discover_nearby
from backend.app.services.eta_service import (
    estimate_eta,
    get_eta_predictor,
    get_order_tracking_payload,
    place_partner_simulated_order,
    update_partner_order_lifecycle,
)
from backend.app.services.geo_service import geocode_search, reverse_geocode
from backend.app.services.menu_service import get_restaurant_detail_payload, get_restaurant_menu_payload
from backend.app.services.provider_client import circuit_breaker
from backend.app.services.route_traffic_weather_service import get_route, get_traffic, get_weather
from ml.cuisine_classifier import CUISINE_GROUPS, CUISINE_PREP_PRIORS_MIN
from ml.inference import MODEL_TRUST_NOTE

router = APIRouter()


def _db() -> Session:
    with get_session() as session:
        yield session


class LocationSaveRequest(BaseModel):
    session_id: str = Field(min_length=2, max_length=120)
    label: str = Field(min_length=1, max_length=300)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    source: str = "manual_search"


class EtaPredictRequest(BaseModel):
    restaurant_id: str
    customer_lat: float = Field(ge=-90, le=90)
    customer_lon: float = Field(ge=-180, le=180)
    num_items: int = Field(default=2, ge=1, le=30)
    driver_id: Optional[int] = Field(default=None, ge=1, le=100)
    sim_traffic_ratio: Optional[float] = Field(default=None, ge=0.8, le=3.0)
    sim_weather_group: Optional[str] = None


class OrderItemReq(BaseModel):
    menu_item_id: str
    quantity: int = Field(ge=1, le=20)


class CreatePartnerOrderReq(BaseModel):
    restaurant_id: str
    customer_lat: float = Field(ge=-90, le=90)
    customer_lon: float = Field(ge=-180, le=180)
    customer_address_label: str = Field(min_length=1, max_length=300)
    items: list[OrderItemReq] = Field(min_length=1, max_length=25)
    payment_method: str = Field(default="card_demo", max_length=60)
    payment_last4: Optional[str] = Field(default=None, max_length=8)
    delivery_fee: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    service_fee: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    tip_amount: float = Field(default=0.0, ge=0.0, le=100.0)
    promo_code: Optional[str] = Field(default=None, max_length=40)
    delivery_instructions: Optional[str] = Field(default=None, max_length=300)
    recipient_name: Optional[str] = Field(default=None, max_length=120)


class EventReq(BaseModel):
    event_type: str


class LoginReq(BaseModel):
    email: str
    password: str


class AdminRestaurantReq(BaseModel):
    id: Optional[str] = None
    name: str = Field(min_length=1, max_length=160)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    address: Optional[str] = None
    cuisine_raw: Optional[str] = None
    cuisine_group: Optional[str] = None
    official_menu_url: Optional[str] = None
    opening_hours_raw: Optional[str] = None
    is_partner: bool = False
    verified: bool = True
    rating: Optional[float] = Field(default=None, ge=1.0, le=5.0)
    base_prep_time_min: Optional[float] = Field(default=None, ge=3.0, le=60.0)
    delivery_status_code: Optional[str] = None


class AdminMenuItemReq(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    category_name: str = "Main course"
    description: Optional[str] = None
    price: Optional[float] = Field(default=None, ge=0.0, le=500.0)
    is_vegetarian: Optional[bool] = None
    is_available: Optional[bool] = True
    prep_complexity: float = Field(default=1.0, ge=0.4, le=2.5)


@router.get("/meta", tags=["system"])
def get_meta() -> dict[str, Any]:
    pred = get_eta_predictor()
    prov_cfg = load_providers_config().get("providers", {})
    ofm = prov_cfg.get("openfreemap", {})
    return {
        "app_version": settings.app_version,
        "model_version": pred.metadata["model_version"],
        "model_trust": MODEL_TRUST_NOTE,
        "data_source_label": pred.data_summary["data_source_label"],
        "openfreemap_style_url": settings.openfreemap_style_url or ofm.get("style_url"),
        "openfreemap_attribution": ofm.get("attribution", "OpenFreeMap, OpenMapTiles, © OpenStreetMap contributors"),
        "cuisine_groups": CUISINE_GROUPS,
        "cuisine_prep_priors_min": CUISINE_PREP_PRIORS_MIN,
        "radius_options_km": [2, 5, 10, 15, 20],
    }


@router.get("/geo/search", tags=["location"])
async def api_geo_search(
    q: str = Query(min_length=2, max_length=200),
    limit: int = Query(default=5, ge=1, le=10),
) -> dict[str, Any]:
    return await geocode_search(q, limit=limit)


@router.get("/geo/reverse", tags=["location"])
async def api_geo_reverse(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
) -> dict[str, Any]:
    return await reverse_geocode(lat, lon)


@router.post("/locations/history", tags=["location"])
def api_save_location(req: LocationSaveRequest, session: Session = Depends(_db)) -> dict[str, Any]:
    loc = CustomerLocation(
        session_id=req.session_id,
        label=req.label,
        latitude=req.latitude,
        longitude=req.longitude,
        source=req.source,
    )
    session.add(loc)
    session.commit()
    session.refresh(loc)
    return {
        "id": loc.id,
        "label": loc.label,
        "latitude": loc.latitude,
        "longitude": loc.longitude,
        "source": loc.source,
        "created_at": loc.created_at.isoformat(),
    }


@router.get("/locations/history", tags=["location"])
def api_get_locations(session_id: str = Query(min_length=2), session: Session = Depends(_db)) -> list[dict[str, Any]]:
    rows = session.exec(
        select(CustomerLocation)
        .where(CustomerLocation.session_id == session_id)
        .order_by(CustomerLocation.id.desc())
        .limit(5)
    ).all()
    return [
        {
            "id": r.id,
            "label": r.label,
            "latitude": r.latitude,
            "longitude": r.longitude,
            "source": r.source,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/discover/nearby", tags=["discovery"])
async def api_discover_nearby(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    radius_km: float = Query(default=5.0, ge=0.5, le=20.0),
    cuisine: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    session: Session = Depends(_db),
) -> dict[str, Any]:
    return await discover_nearby(
        session,
        lat=lat,
        lon=lon,
        radius_km=radius_km,
        cuisine=cuisine,
        category=category,
        search=search,
    )


@router.get("/restaurants/{restaurant_id}", tags=["restaurants"])
def api_restaurant_detail(restaurant_id: str, session: Session = Depends(_db)) -> dict[str, Any]:
    return get_restaurant_detail_payload(session, restaurant_id)


@router.get("/restaurants/{restaurant_id}/menu", tags=["restaurants"])
def api_restaurant_menu(
    restaurant_id: str,
    include_sample: bool = Query(default=False),
    session: Session = Depends(_db),
) -> dict[str, Any]:
    return get_restaurant_menu_payload(session, restaurant_id, include_sample=include_sample)


@router.get("/menu-items/{item_id}", tags=["restaurants"])
def api_menu_item_detail(item_id: str, session: Session = Depends(_db)) -> dict[str, Any]:
    item = session.get(MenuItem, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail=f"Menu item '{item_id}' not found.")
    return {
        "id": item.id,
        "restaurant_id": item.restaurant_id,
        "category_name": item.category_name,
        "name": item.name,
        "description": item.description,
        "image_url": item.image_url,
        "price": item.price,
        "currency": item.currency,
        "price_label": f"{item.currency} {item.price:.2f}" if item.price is not None else "Price not available",
        "is_vegetarian": item.is_vegetarian,
        "is_available": item.is_available,
        "prep_complexity": item.prep_complexity,
        "data_provenance": item.data_provenance,
        "verification_status": item.verification_status,
        "updated_at": item.updated_at.isoformat(),
    }


@router.get("/restaurants/{restaurant_id}/delivery-availability", tags=["restaurants"])
def api_delivery_availability(restaurant_id: str, session: Session = Depends(_db)) -> dict[str, Any]:
    rest = session.get(Restaurant, restaurant_id)
    if rest is None:
        raise HTTPException(status_code=404, detail="Restaurant not found.")
    da = session.exec(select(DeliveryAvailability).where(DeliveryAvailability.restaurant_id == restaurant_id)).first()
    return {
        "restaurant_id": restaurant_id,
        "is_partner": rest.is_partner,
        "status_code": da.status_code if da else "unavailable",
        "status_label": da.status_label if da else "Not integrated with QuickBite ETA",
        "delivery_supported": da.delivery_supported if da else None,
        "takeaway_supported": da.takeaway_supported if da else None,
        "drive_through_supported": da.drive_through_supported if da else None,
        "data_provenance": da.data_provenance if da else rest.data_provenance,
        "verification_status": da.verification_status if da else rest.verification_status,
    }


@router.get("/route", tags=["environment"])
async def api_route(
    from_lat: float = Query(ge=-90, le=90),
    from_lon: float = Query(ge=-180, le=180),
    to_lat: float = Query(ge=-90, le=90),
    to_lon: float = Query(ge=-180, le=180),
) -> dict[str, Any]:
    return await get_route(from_lat, from_lon, to_lat, to_lon)


@router.get("/traffic", tags=["environment"])
async def api_traffic(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    hour: int = Query(default=19, ge=0, le=23),
) -> dict[str, Any]:
    return await get_traffic(lat, lon, hour_local=hour)


@router.get("/weather", tags=["environment"])
async def api_weather(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
) -> dict[str, Any]:
    return await get_weather(lat, lon)


@router.post("/eta/predict", tags=["eta"])
async def api_eta_predict(req: EtaPredictRequest, session: Session = Depends(_db)) -> dict[str, Any]:
    return await estimate_eta(
        session,
        restaurant_id=req.restaurant_id,
        customer_lat=req.customer_lat,
        customer_lon=req.customer_lon,
        num_items=req.num_items,
        driver_id=req.driver_id,
        sim_traffic_ratio=req.sim_traffic_ratio,
        sim_weather_group=req.sim_weather_group,
    )


@router.get("/eta/history", tags=["eta"])
def api_eta_history(limit: int = Query(default=30, ge=1, le=100), session: Session = Depends(_db)) -> list[dict[str, Any]]:
    return get_eta_history(session, limit=limit)


@router.get("/eta/{eta_request_id}/trace", tags=["eta"])
def api_eta_trace(eta_request_id: str, session: Session = Depends(_db)) -> dict[str, Any]:
    return get_eta_trace(session, eta_request_id)


@router.post("/orders", status_code=201, tags=["orders"])
async def api_create_partner_order(req: CreatePartnerOrderReq, session: Session = Depends(_db)) -> dict[str, Any]:
    return await place_partner_simulated_order(
        session,
        restaurant_id=req.restaurant_id,
        customer_lat=req.customer_lat,
        customer_lon=req.customer_lon,
        customer_address_label=req.customer_address_label,
        items=[it.model_dump() for it in req.items],
        payment_method=req.payment_method,
        payment_last4=req.payment_last4,
        delivery_fee=req.delivery_fee,
        service_fee=req.service_fee,
        tip_amount=req.tip_amount,
        promo_code=req.promo_code,
        delivery_instructions=req.delivery_instructions,
        recipient_name=req.recipient_name,
    )


@router.get("/orders", tags=["orders"])
def api_list_partner_orders(session: Session = Depends(_db)) -> dict[str, Any]:
    return get_delivery_performance_analytics(session)


@router.get("/orders/{order_id}/track", tags=["orders"])
def api_track_order(order_id: str, session: Session = Depends(_db)) -> dict[str, Any]:
    return get_order_tracking_payload(session, order_id)


@router.post("/orders/{order_id}/advance", tags=["orders"])
async def api_advance_order(order_id: str, session: Session = Depends(_db)) -> dict[str, Any]:
    return await update_partner_order_lifecycle(session, order_id, advance=True)


@router.post("/orders/{order_id}/events", tags=["orders"])
async def api_inject_event(order_id: str, req: EventReq, session: Session = Depends(_db)) -> dict[str, Any]:
    return await update_partner_order_lifecycle(session, order_id, event_type=req.event_type)


@router.get("/analytics/geospatial", tags=["analytics"])
def api_analytics_geospatial(session: Session = Depends(_db)) -> dict[str, Any]:
    return get_geospatial_analytics(session)


@router.get("/analytics/restaurants", tags=["analytics"])
def api_analytics_restaurants(session: Session = Depends(_db)) -> dict[str, Any]:
    return get_restaurant_intelligence(session)


@router.get("/analytics/deliveries", tags=["analytics"])
def api_analytics_deliveries(session: Session = Depends(_db)) -> dict[str, Any]:
    return get_delivery_performance_analytics(session)


@router.get("/analytics/ml", tags=["analytics"])
def api_analytics_ml() -> dict[str, Any]:
    return get_ml_analytics()


@router.get("/model/metrics", tags=["model"])
def api_model_metrics() -> dict[str, Any]:
    pred = get_eta_predictor()
    return {
        **pred.metrics,
        "training_history": pred.metadata["training_history"],
        "model_version": pred.metadata["model_version"],
        "model_trust": MODEL_TRUST_NOTE,
    }


@router.get("/model/architecture", tags=["model"])
def api_model_architecture() -> dict[str, Any]:
    pred = get_eta_predictor()
    return {
        "architecture": pred.architecture,
        "metadata": pred.metadata,
        "feature_spec": pred.feature_spec,
    }


@router.get("/providers/health", tags=["providers"])
def api_providers_health(session: Session = Depends(_db)) -> dict[str, Any]:
    return get_providers_health_payload(session)


@router.post("/auth/login", tags=["auth"])
def api_login(req: LoginReq, session: Session = Depends(_db)) -> dict[str, Any]:
    return authenticate_user(session, req.email, req.password)


@router.get("/auth/me", tags=["auth"])
def api_me(authorization: Optional[str] = Header(default=None)) -> dict[str, Any]:
    claims = verify_session_token(authorization)
    if claims is None:
        return {"authenticated": False, "user": None}
    return {"authenticated": True, "user": claims}


@router.post("/admin/restaurants", tags=["admin"])
def api_admin_upsert_restaurant(
    req: AdminRestaurantReq,
    authorization: Optional[str] = Header(default=None),
    session: Session = Depends(_db),
) -> dict[str, Any]:
    require_role(authorization, {"admin"})
    return admin_upsert_restaurant(session, req.model_dump())


@router.post("/admin/restaurants/{restaurant_id}/menu-items", tags=["admin"])
def api_admin_add_menu_item(
    restaurant_id: str,
    req: AdminMenuItemReq,
    authorization: Optional[str] = Header(default=None),
    session: Session = Depends(_db),
) -> dict[str, Any]:
    claims = require_role(authorization, {"admin", "partner"})
    if claims["role"] == "partner" and claims.get("partner_restaurant_id") != restaurant_id:
        raise HTTPException(status_code=403, detail="Partner can only manage their own restaurant menu.")
    return admin_add_menu_item(session, restaurant_id, req.model_dump())


@router.post("/admin/providers/reset-circuits", tags=["admin"])
def api_admin_reset_circuits(authorization: Optional[str] = Header(default=None)) -> dict[str, str]:
    require_role(authorization, {"admin"})
    circuit_breaker.reset()
    return {"status": "reset"}
