"""Provider-based nearby food business discovery (DB partners/admin + OpenStreetMap Overpass QL with SQLite cache)."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import json
import time
from typing import Any, Optional

import httpx
from sqlmodel import Session, select

from backend.app.core.config import load_providers_config, settings
from backend.app.db_models import (
    DeliveryAvailability,
    DiscoveryCache,
    Restaurant,
    RestaurantDataSource,
    RestaurantMenu,
)
from backend.app.services.provider_client import (
    circuit_breaker,
    log_provider_health,
    quota_tracker,
)
from backend.app.services.route_traffic_weather_service import haversine_km
from ml.cuisine_classifier import CUISINE_PREP_PRIORS_MIN, classify_cuisine_group

# Concurrency cap per Overpass instance guidelines (max 2 concurrent requests)
_OVERPASS_SEMAPHORE = asyncio.Semaphore(2)


def _format_osm_address(tags: dict[str, Any]) -> Optional[str]:
    parts = [
        tags.get("addr:housenumber"),
        tags.get("addr:street"),
        tags.get("addr:suburb") or tags.get("addr:neighbourhood"),
        tags.get("addr:city") or tags.get("addr:town"),
        tags.get("addr:postcode"),
    ]
    cleaned = [str(p).strip() for p in parts if p]
    return ", ".join(cleaned) if cleaned else None


def _wikimedia_to_url(val: Optional[str]) -> tuple[Optional[str], Optional[str]]:
    if not val:
        return None, None
    s = str(val).strip()
    if s.startswith("http://") or s.startswith("https://"):
        return s, "OpenStreetMap / Wikimedia Commons"
    if s.startswith("File:"):
        fname = s[5:].strip().replace(" ", "_")
        return f"https://commons.wikimedia.org/wiki/Special:FilePath/{fname}", "Wikimedia Commons (via OSM)"
    return None, None


def _derive_osm_delivery(tags: dict[str, Any]) -> tuple[str, str, Optional[bool], Optional[bool], Optional[bool]]:
    deliv_tag = str(tags.get("delivery", "")).strip().lower()
    take_tag = str(tags.get("takeaway", "")).strip().lower()
    drive_tag = str(tags.get("drive_through", "")).strip().lower()

    deliv_bool: Optional[bool] = True if deliv_tag in ("yes", "only") else (False if deliv_tag == "no" else None)
    take_bool: Optional[bool] = True if take_tag in ("yes", "only") else (False if take_tag == "no" else None)
    drive_bool: Optional[bool] = True if drive_tag == "yes" else (False if drive_tag == "no" else None)

    if deliv_bool is True or take_bool is True:
        return (
            "osm_reported",
            "Reported in OpenStreetMap (unverified)",
            deliv_bool,
            take_bool,
            drive_bool,
        )
    if deliv_bool is False and take_bool is False:
        return (
            "dine_in_only",
            "Dine-in reported in OpenStreetMap (unverified)",
            False,
            False,
            drive_bool,
        )
    return (
        "unavailable",
        "Not integrated with QuickBite ETA",
        deliv_bool,
        take_bool,
        drive_bool,
    )


def _parse_overpass_elements(
    elements: list[dict[str, Any]],
    center_lat: float,
    center_lon: float,
    radius_km: float,
) -> list[dict[str, Any]]:
    seen_osm_ids: set[str] = set()
    accepted: list[dict[str, Any]] = []

    for el in elements:
        el_type = str(el.get("type", "node"))
        el_num = el.get("id")
        osm_id = f"{el_type}/{el_num}"
        if osm_id in seen_osm_ids:
            continue

        tags = el.get("tags") or {}
        lat = el.get("lat") if el.get("lat") is not None else (el.get("center") or {}).get("lat")
        lon = el.get("lon") if el.get("lon") is not None else (el.get("center") or {}).get("lon")
        if lat is None or lon is None:
            continue
        lat_f, lon_f = float(lat), float(lon)
        if not (-90.0 <= lat_f <= 90.0 and -180.0 <= lon_f <= 180.0):
            continue

        dist_km = haversine_km(center_lat, center_lon, lat_f, lon_f)
        if dist_km > radius_km:
            continue

        raw_name = (tags.get("name") or tags.get("brand") or "").strip()
        name = raw_name if raw_name else "Unnamed food business"
        category_tag = str(tags.get("amenity") or tags.get("shop") or "restaurant")
        cuisine_raw = tags.get("cuisine")
        cuisine_group = classify_cuisine_group(cuisine_raw, raw_name, category_tag)

        # Deduplicate by name + proximity (< 60 meters) for named places
        if raw_name:
            norm = raw_name.lower()
            is_dup = any(
                existing["name"].lower() == norm
                and haversine_km(existing["latitude"], existing["longitude"], lat_f, lon_f) < 0.06
                for existing in accepted
            )
            if is_dup:
                continue

        seen_osm_ids.add(osm_id)
        img_url, img_attr = _wikimedia_to_url(tags.get("image") or tags.get("wikimedia_commons"))
        d_code, d_label, d_bool, t_bool, drv_bool = _derive_osm_delivery(tags)

        accepted.append({
            "id": f"osm-{el_type}-{el_num}",
            "osm_id": osm_id,
            "name": name,
            "brand": tags.get("brand"),
            "category_tag": category_tag,
            "cuisine_raw": cuisine_raw,
            "cuisine_group": cuisine_group,
            "cuisine_provenance": "derived",
            "address": _format_osm_address(tags),
            "latitude": lat_f,
            "longitude": lon_f,
            "distance_km": dist_km,
            "phone": tags.get("phone") or tags.get("contact:phone"),
            "website": tags.get("website") or tags.get("contact:website"),
            "opening_hours_raw": tags.get("opening_hours"),
            "image_url": img_url,
            "image_attribution": img_attr,
            "diet_vegetarian": True if tags.get("diet:vegetarian") in ("yes", "only") else (False if tags.get("diet:vegetarian") == "no" else None),
            "diet_vegan": True if tags.get("diet:vegan") in ("yes", "only") else (False if tags.get("diet:vegan") == "no" else None),
            "outdoor_seating": True if tags.get("outdoor_seating") == "yes" else (False if tags.get("outdoor_seating") == "no" else None),
            "data_provenance": "osm",
            "verification_status": "unverified",
            "is_partner": False,
            "rating": None,
            "base_prep_time_min": None,
            "assumed_prep_time_min": CUISINE_PREP_PRIORS_MIN[cuisine_group],
            "prep_time_source": "assumed",
            "delivery_status_code": d_code,
            "delivery_status_label": d_label,
            "delivery_supported": d_bool,
            "takeaway_supported": t_bool,
            "drive_through_supported": drv_bool,
            "raw_tags_json": json.dumps(tags),
        })

    accepted.sort(key=lambda x: x["distance_km"])
    return accepted


async def query_overpass_nearby(
    session: Session,
    lat: float,
    lon: float,
    radius_km: float,
) -> dict[str, Any]:
    """Query Overpass API across nodes/ways/relations with SQLite DiscoveryCache & instance failover."""
    cfg = load_providers_config().get("providers", {}).get("overpass", {})
    ttl_sec = int(cfg.get("cache_ttl_seconds", 43200))
    daily_quota = int(cfg.get("daily_quota", 10000))
    instances: list[str] = cfg.get("instances") or [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
    ]

    radius_m = int(min(20000, max(500, radius_km * 1000)))
    cache_key = f"overpass:{round(lat, 3)}:{round(lon, 3)}:{radius_m}:food_v1"

    now_utc = datetime.now(timezone.utc)
    cached_row = session.get(DiscoveryCache, cache_key)
    if cached_row is not None:
        exp = cached_row.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp > now_utc:
            log_provider_health("overpass", "discovery_cache", 200, True, True, 0.3)
            items = json.loads(cached_row.payload_json)
            # Recompute exact distance from current requested coordinates
            for it in items:
                it["distance_km"] = haversine_km(lat, lon, it["latitude"], it["longitude"])
            items.sort(key=lambda x: x["distance_km"])
            return {"items": items, "provider": cached_row.provider, "is_live": False, "cache_hit": True, "error": None}

    if not quota_tracker.allow_and_increment("overpass", daily_quota):
        log_provider_health("overpass", "interpreter", 429, False, False, 0.0, "Daily quota reached")
        return {"items": [], "provider": "overpass", "is_live": False, "cache_hit": False, "error": "Overpass daily budget reached."}

    ql = (
        f"[out:json][timeout:10];"
        f"("
        f'nwr["amenity"~"^(restaurant|fast_food|cafe|food_court|ice_cream)$"](around:{radius_m},{lat},{lon});'
        f'nwr["shop"~"^(bakery|confectionery|deli|pastry)$"](around:{radius_m},{lat},{lon});'
        f");"
        f"out center tags 120;"
    )

    last_err = ""
    async with _OVERPASS_SEMAPHORE:
        for inst_url in instances:
            if circuit_breaker.is_open(inst_url):
                continue
            t0 = time.perf_counter()
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    resp = await client.post(
                        inst_url,
                        data={"data": ql},
                        headers={"User-Agent": settings.qb_user_agent},
                    )
                latency_ms = (time.perf_counter() - t0) * 1000.0
                if resp.status_code != 200:
                    last_err = f"{inst_url} HTTP {resp.status_code}"
                    log_provider_health("overpass", inst_url, resp.status_code, False, False, latency_ms, last_err)
                    circuit_breaker.record_failure(inst_url)
                    continue

                data = resp.json()
                circuit_breaker.record_success(inst_url)
                log_provider_health("overpass", inst_url, 200, True, False, latency_ms)
                items = _parse_overpass_elements(data.get("elements", []), lat, lon, radius_km)

                # Save to DiscoveryCache
                exp_at = now_utc + timedelta(seconds=ttl_sec)
                if cached_row is not None:
                    cached_row.payload_json = json.dumps(items)
                    cached_row.expires_at = exp_at
                    cached_row.provider = inst_url
                    session.add(cached_row)
                else:
                    session.add(
                        DiscoveryCache(
                            cache_key=cache_key,
                            latitude=lat,
                            longitude=lon,
                            radius_km=radius_km,
                            provider=inst_url,
                            payload_json=json.dumps(items),
                            expires_at=exp_at,
                        )
                    )
                session.commit()
                return {"items": items, "provider": inst_url, "is_live": True, "cache_hit": False, "error": None}
            except Exception as exc:
                latency_ms = (time.perf_counter() - t0) * 1000.0
                last_err = f"{inst_url}: {exc}"
                log_provider_health("overpass", inst_url, None, False, False, latency_ms, last_err)
                circuit_breaker.record_failure(inst_url)

    # Stale cache fallback if all live instances failed
    if cached_row is not None:
        items = json.loads(cached_row.payload_json)
        for it in items:
            it["distance_km"] = haversine_km(lat, lon, it["latitude"], it["longitude"])
        return {
            "items": items,
            "provider": "discovery_stale_cache",
            "is_live": False,
            "cache_hit": True,
            "error": f"Live Overpass unavailable ({last_err}); showing cached OpenStreetMap data.",
        }

    return {
        "items": [],
        "provider": "unavailable",
        "is_live": False,
        "cache_hit": False,
        "error": f"Nearby discovery provider unavailable ({last_err}).",
    }


def _upsert_discovered_restaurants(session: Session, items: list[dict[str, Any]]) -> None:
    """Persist discovered OSM businesses so /restaurants/{id} and /eta/predict have full normalized rows."""
    for it in items:
        existing = session.get(Restaurant, it["id"])
        if existing is None:
            session.add(
                Restaurant(
                    id=it["id"],
                    osm_id=it["osm_id"],
                    name=it["name"],
                    brand=it.get("brand"),
                    category_tag=it["category_tag"],
                    cuisine_raw=it.get("cuisine_raw"),
                    cuisine_group=it["cuisine_group"],
                    cuisine_provenance="derived",
                    address=it.get("address"),
                    latitude=it["latitude"],
                    longitude=it["longitude"],
                    phone=it.get("phone"),
                    website=it.get("website"),
                    opening_hours_raw=it.get("opening_hours_raw"),
                    image_url=it.get("image_url"),
                    image_attribution=it.get("image_attribution"),
                    diet_vegetarian=it.get("diet_vegetarian"),
                    diet_vegan=it.get("diet_vegan"),
                    outdoor_seating=it.get("outdoor_seating"),
                    data_provenance="osm",
                    verification_status="unverified",
                    is_partner=False,
                    rating=None,
                    base_prep_time_min=None,
                    prep_time_source="assumed",
                )
            )
            session.add(
                RestaurantDataSource(
                    restaurant_id=it["id"],
                    source_name="openstreetmap_overpass",
                    external_ref=it["osm_id"],
                    raw_tags_json=it.get("raw_tags_json"),
                )
            )
            session.add(
                DeliveryAvailability(
                    restaurant_id=it["id"],
                    status_code=it["delivery_status_code"],
                    status_label=it["delivery_status_label"],
                    delivery_supported=it.get("delivery_supported"),
                    takeaway_supported=it.get("takeaway_supported"),
                    drive_through_supported=it.get("drive_through_supported"),
                    data_provenance="osm",
                    verification_status="unverified",
                )
            )
    session.commit()


def _query_local_db_restaurants(session: Session, lat: float, lon: float, radius_km: float) -> list[dict[str, Any]]:
    """Query partner/admin DB restaurants strictly within bounding box + haversine radius_km (never from another city!)."""
    lat_delta = radius_km / 110.574
    lon_delta = radius_km / max(10.0, 111.320 * abs(float(__import__("math").cos(__import__("math").radians(lat)))))
    candidates = session.exec(
        select(Restaurant).where(
            Restaurant.data_provenance.in_(["partner", "admin"]),
            Restaurant.latitude >= lat - lat_delta,
            Restaurant.latitude <= lat + lat_delta,
            Restaurant.longitude >= lon - lon_delta,
            Restaurant.longitude <= lon + lon_delta,
        )
    ).all()

    results = []
    for r in candidates:
        dist = haversine_km(lat, lon, r.latitude, r.longitude)
        if dist > radius_km:
            continue
        da = session.exec(select(DeliveryAvailability).where(DeliveryAvailability.restaurant_id == r.id)).first()
        menu = session.exec(select(RestaurantMenu).where(RestaurantMenu.restaurant_id == r.id)).first()
        results.append({
            "id": r.id,
            "osm_id": r.osm_id,
            "name": r.name,
            "brand": r.brand,
            "category_tag": r.category_tag,
            "cuisine_raw": r.cuisine_raw,
            "cuisine_group": r.cuisine_group,
            "cuisine_provenance": r.cuisine_provenance,
            "address": r.address,
            "latitude": r.latitude,
            "longitude": r.longitude,
            "distance_km": dist,
            "phone": r.phone,
            "website": r.website,
            "official_menu_url": r.official_menu_url,
            "opening_hours_raw": r.opening_hours_raw,
            "image_url": r.image_url,
            "image_attribution": r.image_attribution,
            "diet_vegetarian": r.diet_vegetarian,
            "diet_vegan": r.diet_vegan,
            "outdoor_seating": r.outdoor_seating,
            "data_provenance": r.data_provenance,
            "verification_status": r.verification_status,
            "is_partner": r.is_partner,
            "rating": r.rating,
            "base_prep_time_min": r.base_prep_time_min,
            "assumed_prep_time_min": r.base_prep_time_min or CUISINE_PREP_PRIORS_MIN.get(r.cuisine_group, 13.0),
            "prep_time_source": r.prep_time_source,
            "delivery_status_code": da.status_code if da else "unavailable",
            "delivery_status_label": da.status_label if da else "Not integrated with QuickBite ETA",
            "delivery_supported": da.delivery_supported if da else None,
            "takeaway_supported": da.takeaway_supported if da else None,
            "drive_through_supported": da.drive_through_supported if da else None,
            "menu_source": menu.menu_source if menu else "unavailable",
        })
    return results


async def discover_nearby(
    session: Session,
    lat: float,
    lon: float,
    radius_km: float = 5.0,
    cuisine: Optional[str] = None,
    category: Optional[str] = None,
    search: Optional[str] = None,
) -> dict[str, Any]:
    """Discover real nearby food businesses without ever filtering by delivery or returning another city."""
    overpass_res = await query_overpass_nearby(session, lat, lon, radius_km)
    osm_items = overpass_res["items"]
    if osm_items:
        _upsert_discovered_restaurants(session, osm_items)

    local_items = _query_local_db_restaurants(session, lat, lon, radius_km)

    # Merge local partner/admin items first, avoiding duplicate OSM IDs
    local_osm_ids = {r["osm_id"] for r in local_items if r.get("osm_id")}
    merged: list[dict[str, Any]] = []
    for item in local_items:
        merged.append({k: v for k, v in item.items() if k != "raw_tags_json"})
    for item in osm_items:
        if item["osm_id"] not in local_osm_ids:
            clean = {k: v for k, v in item.items() if k != "raw_tags_json"}
            clean["menu_source"] = "unavailable"
            clean["official_menu_url"] = item.get("website")
            merged.append(clean)

    # Apply optional non-delivery filters
    if cuisine:
        c_low = cuisine.strip().lower()
        merged = [m for m in merged if m["cuisine_group"].lower() == c_low]
    if category:
        cat_low = category.strip().lower()
        merged = [m for m in merged if m["category_tag"].lower() == cat_low]
    if search:
        s_low = search.strip().lower()
        merged = [
            m for m in merged
            if s_low in m["name"].lower()
            or s_low in (m.get("cuisine_raw") or "").lower()
            or s_low in m["cuisine_group"].lower()
        ]

    merged.sort(key=lambda x: x["distance_km"])
    suggest_larger = len(merged) == 0 and radius_km < 20.0

    return {
        "center": {"latitude": lat, "longitude": lon},
        "radius_km": radius_km,
        "count": len(merged),
        "suggest_larger_radius": suggest_larger,
        "next_radius_km": next((r for r in (2, 5, 10, 15, 20) if r > radius_km), 20) if suggest_larger else None,
        "provider": overpass_res["provider"],
        "is_live": overpass_res["is_live"],
        "cache_hit": overpass_res["cache_hit"],
        "attribution": "© OpenStreetMap contributors (ODbL)",
        "error": overpass_res["error"],
        "restaurants": merged,
    }
