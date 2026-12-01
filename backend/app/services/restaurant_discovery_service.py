"""Location-aware restaurant discovery service (Verified Partners + OpenStreetMap Overpass API)."""

from __future__ import annotations

import math
import time
from typing import Any, Optional
import httpx
from sqlmodel import Session, select

from backend.app.core.config import settings
from backend.app.models.domain import MenuItem, Restaurant
from backend.app.services.http_client import log_provider_request, provider_cache, rate_limiter


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers between two WGS84 coordinates."""
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(math.sqrt(a)), 2)


def _format_osm_address(tags: dict[str, Any]) -> str:
    parts = [
        tags.get("addr:housenumber"),
        tags.get("addr:street"),
        tags.get("addr:suburb") or tags.get("addr:neighbourhood"),
        tags.get("addr:city"),
    ]
    cleaned = [str(p).strip() for p in parts if p]
    return ", ".join(cleaned) if cleaned else "Address available on map"


def _format_osm_cuisine(tags: dict[str, Any]) -> str:
    raw = tags.get("cuisine") or tags.get("amenity") or "Restaurant"
    first = str(raw).split(";")[0].replace("_", " ").strip()
    return first.title() if first else "Restaurant"


async def fetch_overpass_restaurants(
    lat: float, lng: float, radius_km: float = 5.0
) -> dict[str, Any]:
    """Query OpenStreetMap Overpass API for real nearby food establishments around (lat, lng)."""
    radius_m = int(min(15000, max(500, radius_km * 1000)))
    cache_key = f"overpass:{round(lat, 3)}:{round(lng, 3)}:{radius_m}"
    hit, cached, _ = provider_cache.get(cache_key)
    if hit and cached is not None:
        log_provider_request("overpass_osm", "nearby_restaurants", 200, True, True, 0.2)
        return {**cached, "freshness_status": "cached"}

    if not rate_limiter.allow("overpass_osm"):
        stale = provider_cache.get_stale(cache_key)
        if stale is not None:
            return {**stale, "freshness_status": "stale_cache", "is_live": False}
        return {"items": [], "provider": "overpass_osm", "is_live": False, "freshness_status": "rate_limited"}

    query = (
        f"[out:json][timeout:10];"
        f"("
        f'node["amenity"~"restaurant|fast_food|cafe"](around:{radius_m},{lat},{lng});'
        f'way["amenity"~"restaurant|fast_food|cafe"](around:{radius_m},{lat},{lng});'
        f");"
        f"out center 40;"
    )

    t0 = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=settings.overpass_timeout_seconds) as client:
            resp = await client.post(
                "https://overpass-api.de/api/interpreter",
                data={"data": query},
                headers={"User-Agent": "QuickBiteETA/2.0 (Academic Geospatial Project)"},
            )
        latency_ms = (time.perf_counter() - t0) * 1000.0
        if resp.status_code != 200:
            log_provider_request(
                "overpass_osm", "nearby_restaurants", resp.status_code, False, False, latency_ms, f"HTTP {resp.status_code}"
            )
            stale = provider_cache.get_stale(cache_key)
            if stale is not None:
                return {**stale, "freshness_status": "stale_cache", "is_live": False}
            return {"items": [], "provider": "overpass_osm", "is_live": False, "freshness_status": "unavailable"}

        data = resp.json()
        log_provider_request("overpass_osm", "nearby_restaurants", 200, True, False, latency_ms)

        seen_names: set[str] = set()
        items: list[dict[str, Any]] = []
        for el in data.get("elements", []):
            tags = el.get("tags", {})
            name = (tags.get("name") or "").strip()
            if not name:
                continue
            el_lat = el.get("lat") or (el.get("center") or {}).get("lat")
            el_lng = el.get("lon") or (el.get("center") or {}).get("lon")
            if el_lat is None or el_lng is None:
                continue
            el_lat_f, el_lng_f = float(el_lat), float(el_lng)
            if not (-90 <= el_lat_f <= 90 and -180 <= el_lng_f <= 180):
                continue

            norm_key = name.lower()
            if norm_key in seen_names:
                continue
            seen_names.add(norm_key)

            dist_km = haversine_km(lat, lng, el_lat_f, el_lng_f)
            if dist_km > radius_km:
                continue

            amenity_type = str(tags.get("amenity", "restaurant")).replace("_", " ").title()
            items.append(
                {
                    "id": f"osm-{el.get('type', 'node')}-{el.get('id')}",
                    "partner_id": None,
                    "name": name,
                    "cuisine": _format_osm_cuisine(tags),
                    "category_tag": amenity_type,
                    "description": f"Discovered via OpenStreetMap ({amenity_type}). Location & tag metadata only — not enrolled for QuickBite online ordering.",
                    "rating": None,
                    "review_count": None,
                    "avg_prep_time_min": None,
                    "delivery_fee": None,
                    "price_tier": None,
                    "is_open": None,
                    "is_verified_partner": False,
                    "ordering_enabled": False,
                    "source": "openstreetmap_overpass",
                    "website": tags.get("website") or tags.get("contact:website"),
                    "neighborhood": tags.get("addr:suburb") or tags.get("addr:city") or "Nearby Area",
                    "address": _format_osm_address(tags),
                    "latitude": el_lat_f,
                    "longitude": el_lng_f,
                    "distance_km": dist_km,
                    "estimated_delivery_min": None,
                    "image_url": None,
                    "has_vegetarian_options": tags.get("diet:vegetarian") in ("yes", "only"),
                }
            )

        items.sort(key=lambda x: x["distance_km"])
        payload = {"items": items, "provider": "overpass_osm", "is_live": True, "freshness_status": "live"}
        provider_cache.set(cache_key, payload, ttl_seconds=settings.overpass_cache_ttl_seconds)
        return payload
    except Exception as exc:
        latency_ms = (time.perf_counter() - t0) * 1000.0
        log_provider_request("overpass_osm", "nearby_restaurants", None, False, False, latency_ms, str(exc))
        stale = provider_cache.get_stale(cache_key)
        if stale is not None:
            return {**stale, "freshness_status": "stale_cache", "is_live": False}
        return {"items": [], "provider": "overpass_osm", "is_live": False, "freshness_status": "unavailable"}


async def discover_nearby_restaurants(
    session: Session,
    lat: float,
    lng: float,
    radius_km: float = 5.0,
    cuisine: Optional[str] = None,
    min_rating: Optional[float] = None,
    max_delivery_time: Optional[int] = None,
    vegetarian_only: bool = False,
    verified_only: bool = False,
    search: Optional[str] = None,
    sort_by: str = "relevance",
    include_osm: bool = True,
) -> dict[str, Any]:
    """Discover geographically nearby Verified Partners and OpenStreetMap food venues."""
    db_restaurants = session.exec(select(Restaurant)).all()
    menu_items = session.exec(select(MenuItem)).all()

    veg_rest_ids = {m.restaurant_id for m in menu_items if m.is_vegetarian}
    dish_names_by_rest: dict[int, list[str]] = {}
    for m in menu_items:
        dish_names_by_rest.setdefault(m.restaurant_id, []).append(m.name.lower())

    partner_results: list[dict[str, Any]] = []
    partner_names_lower: set[str] = set()

    for r in db_restaurants:
        dist_km = haversine_km(lat, lng, r.latitude, r.longitude)
        effective_radius = min(radius_km, r.delivery_radius_km or 12.0)
        if dist_km > effective_radius:
            continue

        est_delivery = int(round(r.avg_prep_time_min * (0.85 + 0.35 * r.current_kitchen_workload) + (dist_km * 2.4) + 5))
        partner_names_lower.add(r.name.lower())
        partner_results.append(
            {
                "id": str(r.id),
                "partner_id": r.id,
                "name": r.name,
                "cuisine": r.cuisine,
                "category_tag": "Verified QuickBite Partner",
                "description": r.description,
                "rating": r.rating,
                "review_count": r.review_count,
                "avg_prep_time_min": r.avg_prep_time_min,
                "delivery_fee": r.delivery_fee,
                "price_tier": r.price_tier,
                "is_open": r.is_open,
                "is_verified_partner": True,
                "ordering_enabled": True,
                "source": r.source,
                "website": r.website,
                "neighborhood": r.neighborhood,
                "address": r.address,
                "latitude": r.latitude,
                "longitude": r.longitude,
                "distance_km": dist_km,
                "estimated_delivery_min": est_delivery,
                "image_url": r.image_url,
                "has_vegetarian_options": r.id in veg_rest_ids,
                "dish_names": dish_names_by_rest.get(r.id, []),
            }
        )

    osm_meta = {"provider": "overpass_osm", "is_live": False, "freshness_status": "skipped"}
    osm_items: list[dict[str, Any]] = []
    if include_osm and not verified_only:
        osm_res = await fetch_overpass_restaurants(lat, lng, radius_km=radius_km)
        osm_meta = {
            "provider": osm_res["provider"],
            "is_live": osm_res["is_live"],
            "freshness_status": osm_res["freshness_status"],
        }
        for item in osm_res.get("items", []):
            if item["name"].lower() not in partner_names_lower:
                osm_items.append(item)

    combined = partner_results + osm_items

    # Apply filters
    filtered: list[dict[str, Any]] = []
    for item in combined:
        if verified_only and not item["is_verified_partner"]:
            continue
        if cuisine and cuisine.lower() != "all" and cuisine.lower() not in item["cuisine"].lower():
            continue
        if min_rating is not None and min_rating > 0:
            if item["rating"] is None or item["rating"] < min_rating:
                continue
        if max_delivery_time is not None:
            if item["estimated_delivery_min"] is None or item["estimated_delivery_min"] > max_delivery_time:
                continue
        if vegetarian_only and not item.get("has_vegetarian_options"):
            continue
        if search:
            q = search.strip().lower()
            dish_match = any(q in d for d in item.get("dish_names", []))
            if (
                q not in item["name"].lower()
                and q not in item["cuisine"].lower()
                and q not in item["description"].lower()
                and not dish_match
            ):
                continue
        item.pop("dish_names", None)
        filtered.append(item)

    # Sort
    if sort_by == "nearest":
        filtered.sort(key=lambda x: x["distance_km"])
    elif sort_by == "fastest":
        filtered.sort(key=lambda x: (x["estimated_delivery_min"] if x["estimated_delivery_min"] is not None else 999, x["distance_km"]))
    elif sort_by == "rating":
        filtered.sort(key=lambda x: (-(x["rating"] or 0.0), x["distance_km"]))
    elif sort_by == "delivery_fee":
        filtered.sort(key=lambda x: (x["delivery_fee"] if x["delivery_fee"] is not None else 999.0, x["distance_km"]))
    else:  # relevance: verified partners first sorted by distance, then OSM sorted by distance
        filtered.sort(key=lambda x: (0 if x["is_verified_partner"] else 1, x["distance_km"]))

    cuisines = sorted({x["cuisine"] for x in combined if x.get("cuisine")})
    return {
        "center": {"latitude": lat, "longitude": lng},
        "radius_km": radius_km,
        "total_count": len(filtered),
        "verified_partner_count": sum(1 for x in filtered if x["is_verified_partner"]),
        "discovered_osm_count": sum(1 for x in filtered if not x["is_verified_partner"]),
        "available_cuisines": cuisines,
        "osm_provider": osm_meta,
        "restaurants": filtered,
    }
