"""Session authentication (admin, partner, customer) and Admin CRUD / Provider health services."""

from __future__ import annotations

import base64
from datetime import datetime, timezone
import hmac
import hashlib
import json
from typing import Any, Optional
import uuid

from fastapi import Header, HTTPException
from sqlmodel import Session, select

from backend.app.core.config import load_providers_config, settings
from backend.app.database_v4 import hash_password
from backend.app.db_models import (
    DeliveryAvailability,
    MenuCategory,
    MenuItem,
    ProviderHealthLog,
    Restaurant,
    RestaurantDataSource,
    RestaurantMenu,
    User,
)
from backend.app.services.provider_client import circuit_breaker, quota_tracker
from ml.cuisine_classifier import classify_cuisine_group


def create_session_token(user: User) -> str:
    payload = {
        "sub": user.id,
        "email": user.email,
        "role": user.role,
        "partner_restaurant_id": user.partner_restaurant_id,
    }
    raw = base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("ascii")
    sig = hmac.new(settings.qb_secret_key.encode("utf-8"), raw.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{raw}.{sig}"


def verify_session_token(authorization: Optional[str]) -> Optional[dict[str, Any]]:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    token = authorization[7:].strip()
    if "." not in token:
        return None
    raw, sig = token.split(".", 1)
    expected = hmac.new(settings.qb_secret_key.encode("utf-8"), raw.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        return json.loads(base64.urlsafe_b64decode(raw.encode("ascii")).decode("utf-8"))
    except Exception:
        return None


def require_role(authorization: Optional[str], allowed_roles: set[str]) -> dict[str, Any]:
    claims = verify_session_token(authorization)
    if claims is None or claims.get("role") not in allowed_roles:
        raise HTTPException(status_code=401, detail="Authentication required for this role.")
    return claims


def authenticate_user(session: Session, email: str, password: str) -> dict[str, Any]:
    user = session.exec(select(User).where(User.email == email.strip().lower())).first()
    if user is None or user.password_hash != hash_password(password):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    return {
        "token": create_session_token(user),
        "user": {
            "id": user.id,
            "email": user.email,
            "role": user.role,
            "display_name": user.display_name,
            "partner_restaurant_id": user.partner_restaurant_id,
        },
    }


def admin_upsert_restaurant(session: Session, body: dict[str, Any]) -> dict[str, Any]:
    rid = body.get("id") or f"admin-{uuid.uuid4().hex[:8]}"
    rest = session.get(Restaurant, rid)
    cuisine_raw = body.get("cuisine_raw") or body.get("cuisine_group") or "other"
    cuisine_group = body.get("cuisine_group") or classify_cuisine_group(cuisine_raw, body.get("name"))
    is_partner = bool(body.get("is_partner", False))
    verified = "verified" if body.get("verified", True) else "unverified"
    prep_time = body.get("base_prep_time_min")

    if rest is None:
        rest = Restaurant(
            id=rid,
            name=body["name"],
            category_tag=body.get("category_tag", "restaurant"),
            cuisine_raw=cuisine_raw,
            cuisine_group=cuisine_group,
            cuisine_provenance="partner" if is_partner else "admin",
            address=body.get("address"),
            latitude=float(body["latitude"]),
            longitude=float(body["longitude"]),
            phone=body.get("phone"),
            website=body.get("website"),
            official_menu_url=body.get("official_menu_url"),
            opening_hours_raw=body.get("opening_hours_raw"),
            data_provenance="partner" if is_partner else "admin",
            verification_status=verified,
            is_partner=is_partner,
            rating=body.get("rating"),
            base_prep_time_min=float(prep_time) if prep_time is not None else None,
            prep_time_source="verified" if prep_time is not None else "assumed",
        )
        session.add(rest)
        session.add(RestaurantDataSource(restaurant_id=rid, source_name="admin_portal", external_ref=rid))
    else:
        rest.name = body.get("name", rest.name)
        rest.address = body.get("address", rest.address)
        if "latitude" in body:
            rest.latitude = float(body["latitude"])
        if "longitude" in body:
            rest.longitude = float(body["longitude"])
        rest.cuisine_group = cuisine_group
        rest.official_menu_url = body.get("official_menu_url", rest.official_menu_url)
        rest.opening_hours_raw = body.get("opening_hours_raw", rest.opening_hours_raw)
        rest.is_partner = is_partner
        rest.verification_status = verified
        if prep_time is not None:
            rest.base_prep_time_min = float(prep_time)
            rest.prep_time_source = "verified"
        rest.updated_at = datetime.now(timezone.utc)
        session.add(rest)

    da = session.exec(select(DeliveryAvailability).where(DeliveryAvailability.restaurant_id == rid)).first()
    d_code = body.get("delivery_status_code") or ("partner_verified" if is_partner else "unavailable")
    d_labels = {
        "partner_verified": "Delivery available, verified",
        "pickup_only": "Pickup only, verified",
        "dine_in_only": "Dine-in only, verified",
        "unavailable": "Not integrated with QuickBite ETA",
    }
    if da is None:
        da = DeliveryAvailability(
            restaurant_id=rid,
            status_code=d_code,
            status_label=d_labels.get(d_code, d_code),
            delivery_supported=(d_code == "partner_verified"),
            takeaway_supported=(d_code in ("partner_verified", "pickup_only")),
            data_provenance="partner" if is_partner else "admin",
            verification_status=verified,
        )
    else:
        da.status_code = d_code
        da.status_label = d_labels.get(d_code, d_code)
        da.delivery_supported = d_code == "partner_verified"
        da.verification_status = verified
        da.updated_at = datetime.now(timezone.utc)
    session.add(da)
    session.commit()
    return {"id": rest.id, "name": rest.name, "is_partner": rest.is_partner, "verification_status": rest.verification_status}


def admin_add_menu_item(session: Session, restaurant_id: str, body: dict[str, Any]) -> dict[str, Any]:
    rest = session.get(Restaurant, restaurant_id)
    if rest is None:
        raise HTTPException(status_code=404, detail="Restaurant not found.")

    menu = session.exec(select(RestaurantMenu).where(RestaurantMenu.restaurant_id == restaurant_id)).first()
    if menu is None:
        menu = RestaurantMenu(
            restaurant_id=restaurant_id,
            menu_source="partner_verified" if rest.is_partner else "admin_link",
            verification_status="verified",
        )
        session.add(menu)
        session.flush()

    cat_name = body.get("category_name", "Main course")
    cat = session.exec(
        select(MenuCategory).where(MenuCategory.menu_id == (menu.id or 0), MenuCategory.name == cat_name)
    ).first()
    if cat is None:
        cat = MenuCategory(menu_id=menu.id or 0, name=cat_name, sort_order=0)
        session.add(cat)
        session.flush()

    item = MenuItem(
        id=f"item-{uuid.uuid4().hex[:8]}",
        restaurant_id=restaurant_id,
        category_id=cat.id,
        category_name=cat_name,
        name=body["name"],
        description=body.get("description"),
        price=float(body["price"]) if body.get("price") is not None else None,
        is_vegetarian=body.get("is_vegetarian"),
        is_available=body.get("is_available", True),
        prep_complexity=float(body.get("prep_complexity", 1.0)),
        data_provenance="partner" if rest.is_partner else "admin",
        verification_status="verified",
    )
    session.add(item)
    session.commit()
    return {"id": item.id, "name": item.name, "price": item.price, "verification_status": item.verification_status}


def get_providers_health_payload(session: Session) -> dict[str, Any]:
    cfg = load_providers_config().get("providers", {})
    usage = quota_tracker.get_usage()
    breakers = circuit_breaker.status_snapshot()
    logs = session.exec(select(ProviderHealthLog).order_by(ProviderHealthLog.id.desc()).limit(250)).all()

    summary: dict[str, Any] = {}
    for key, pcfg in cfg.items():
        p_logs = [l for l in logs if l.provider == key]
        last_ok = next((l.created_at.isoformat() for l in p_logs if l.success), None)
        last_err = next((l.error_message for l in p_logs if not l.success and l.error_message), None)
        avg_ms = round(sum(l.latency_ms for l in p_logs) / len(p_logs), 1) if p_logs else None
        key_configured = True
        if pcfg.get("requires_key") and pcfg.get("env_key"):
            env_name = str(pcfg["env_key"]).lower()
            key_configured = bool(getattr(settings, env_name, "").strip())

        summary[key] = {
            "provider_key": key,
            "name": pcfg.get("name", key),
            "role": pcfg.get("role", ""),
            "requires_key": bool(pcfg.get("requires_key", False)),
            "key_configured": key_configured,
            "license": pcfg.get("license", ""),
            "attribution": pcfg.get("attribution", ""),
            "attribution_url": pcfg.get("attribution_url", ""),
            "terms_note": pcfg.get("terms_note", ""),
            "daily_quota": pcfg.get("daily_quota"),
            "daily_used": usage.get(key, 0),
            "circuit_state": breakers.get(key, "closed"),
            "last_success_at": last_ok,
            "last_error": last_err,
            "avg_latency_ms": avg_ms,
            "recent_calls": len(p_logs),
        }

    return {
        "providers": list(summary.values()),
        "recent_logs": [
            {
                "id": l.id,
                "provider": l.provider,
                "endpoint": l.endpoint,
                "status_code": l.status_code,
                "success": l.success,
                "cache_hit": l.cache_hit,
                "latency_ms": l.latency_ms,
                "error_message": l.error_message,
                "created_at": l.created_at.isoformat(),
            }
            for l in logs[:40]
        ],
    }
