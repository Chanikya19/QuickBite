"""Route calculation service: TomTom traffic-aware primary -> OSRM street-route fallback -> grid fallback."""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from typing import Any
from sqlmodel import Session

from backend.app.core.config import settings
from backend.app.models.domain import RouteSnapshot
from backend.app.services.http_client import (
    fetch_json_with_retry,
    log_provider_request,
    provider_cache,
)


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return max(0.3, 2 * r * math.asin(math.sqrt(a)))


def _build_grid_fallback_geometry(
    origin_lat: float, origin_lng: float, dest_lat: float, dest_lng: float, steps: int = 12
) -> list[list[float]]:
    """Build a stepped urban street polyline fallback ([[lng, lat], ...]) when road routers are offline."""
    points: list[list[float]] = []
    for i in range(steps + 1):
        t = i / steps
        if t < 0.5:
            lat = origin_lat + (dest_lat - origin_lat) * (t * 1.15)
            lng = origin_lng + (dest_lng - origin_lng) * (t * 0.85)
        else:
            lat = origin_lat + (dest_lat - origin_lat) * (0.575 + (t - 0.5) * 0.85)
            lng = origin_lng + (dest_lng - origin_lng) * (0.425 + (t - 0.5) * 1.15)
        points.append([round(lng, 6), round(lat, 6)])
    points[0] = [round(origin_lng, 6), round(origin_lat, 6)]
    points[-1] = [round(dest_lng, 6), round(dest_lat, 6)]
    return points


async def calculate_route(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    session: Session | None = None,
    order_id: int | None = None,
) -> dict[str, Any]:
    """Calculate road route via TomTom (with live traffic) or OSRM street-network fallback."""
    cache_key = f"route:{round(origin_lat, 4)},{round(origin_lng, 4)}->{round(dest_lat, 4)},{round(dest_lng, 4)}"
    hit, cached, _ = provider_cache.get(cache_key)
    if hit and cached is not None:
        log_provider_request(cached.get("provider", "fallback"), "calculate_route", 200, True, True, 0.2)
        res = {**cached, "freshness_status": "cached"}
        if session is not None and order_id is not None:
            _persist_route_snapshot(session, order_id, origin_lat, origin_lng, dest_lat, dest_lng, res)
        return res

    api_key = settings.tomtom_api_key.strip()
    if api_key:
        try:
            url = (
                f"https://api.tomtom.com/routing/1/calculateRoute/"
                f"{origin_lat},{origin_lng}:{dest_lat},{dest_lng}/json"
            )
            data = await fetch_json_with_retry(
                provider="tomtom",
                endpoint_label="calculate_route",
                url=url,
                params={
                    "key": api_key,
                    "traffic": "true",
                    "computeTravelTimeFor": "all",
                    "routeType": "fastest",
                    "travelMode": "car",
                },
                timeout_seconds=settings.tomtom_timeout_seconds,
            )
            routes = data.get("routes", [])
            if routes:
                route0 = routes[0]
                summary = route0.get("summary", {})
                dist_km = round(float(summary.get("lengthInMeters", 3500)) / 1000.0, 2)
                travel_min = round(float(summary.get("travelTimeInSeconds", 600)) / 60.0, 2)
                freeflow_sec = (
                    summary.get("noTrafficTravelTimeInSeconds")
                    or summary.get("historicTrafficTravelTimeInSeconds")
                    or summary.get("travelTimeInSeconds", 500)
                )
                freeflow_min = round(float(freeflow_sec) / 60.0, 2)
                pts = []
                for leg in route0.get("legs", []):
                    for p in leg.get("points", []):
                        pts.append([float(p["longitude"]), float(p["latitude"])])
                if not pts:
                    pts = _build_grid_fallback_geometry(origin_lat, origin_lng, dest_lat, dest_lng)

                res = {
                    "route_distance_km": max(0.4, dist_km),
                    "travel_time_min": max(1.5, travel_min),
                    "freeflow_travel_time_min": max(1.2, freeflow_min),
                    "geometry": pts,
                    "provider": "tomtom",
                    "is_live": True,
                    "freshness_status": "live",
                    "fetched_at": datetime.now(timezone.utc).isoformat(),
                }
                provider_cache.set(cache_key, res, ttl_seconds=settings.route_cache_ttl_seconds)
                if session is not None and order_id is not None:
                    _persist_route_snapshot(session, order_id, origin_lat, origin_lng, dest_lat, dest_lng, res)
                return res
        except Exception:
            pass

    # Non-commercial OSRM street-network road geometry fallback (real street coordinates, no live TomTom traffic)
    try:
        osrm_url = (
            f"https://router.project-osrm.org/route/v1/driving/"
            f"{origin_lng},{origin_lat};{dest_lng},{dest_lat}"
        )
        osrm_data = await fetch_json_with_retry(
            provider="osrm_fallback",
            endpoint_label="osrm_route",
            url=osrm_url,
            params={"overview": "full", "geometries": "geojson"},
            timeout_seconds=6.0,
            max_retries=1,
        )
        osrm_routes = osrm_data.get("routes", [])
        if osrm_routes:
            r0 = osrm_routes[0]
            dist_km = round(max(0.3, float(r0.get("distance", 2500)) / 1000.0), 2)
            freeflow_min = round(max(1.2, float(r0.get("duration", 420)) / 60.0), 2)
            travel_min = round(freeflow_min * 1.18, 2)
            coords = r0.get("geometry", {}).get("coordinates", [])
            if len(coords) >= 2:
                res = {
                    "route_distance_km": dist_km,
                    "travel_time_min": travel_min,
                    "freeflow_travel_time_min": freeflow_min,
                    "geometry": coords,
                    "provider": "osrm_road_geometry_fallback",
                    "is_live": False,
                    "freshness_status": "road_geometry_only",
                    "fetched_at": datetime.now(timezone.utc).isoformat(),
                }
                provider_cache.set(cache_key, res, ttl_seconds=settings.route_cache_ttl_seconds)
                if session is not None and order_id is not None:
                    _persist_route_snapshot(session, order_id, origin_lat, origin_lng, dest_lat, dest_lng, res)
                return res
    except Exception:
        pass

    stale = provider_cache.get_stale(cache_key)
    if stale is not None:
        res = {**stale, "freshness_status": "stale_cache", "is_live": False}
        if session is not None and order_id is not None:
            _persist_route_snapshot(session, order_id, origin_lat, origin_lng, dest_lat, dest_lng, res)
        return res

    straight_km = _haversine_km(origin_lat, origin_lng, dest_lat, dest_lng)
    road_km = round(max(0.8, straight_km * 1.28), 2)
    freeflow_min = round((road_km / 32.0) * 60.0, 2)
    travel_min = round(freeflow_min * 1.22, 2)
    res = {
        "route_distance_km": road_km,
        "travel_time_min": travel_min,
        "freeflow_travel_time_min": freeflow_min,
        "geometry": _build_grid_fallback_geometry(origin_lat, origin_lng, dest_lat, dest_lng),
        "provider": "routing_unavailable_fallback",
        "is_live": False,
        "freshness_status": "unavailable_fallback",
        "fetched_at": datetime.now(timezone.utc).isoformat(),
    }
    provider_cache.set(cache_key, res, ttl_seconds=60)
    if session is not None and order_id is not None:
        _persist_route_snapshot(session, order_id, origin_lat, origin_lng, dest_lat, dest_lng, res)
    return res


def _persist_route_snapshot(
    session: Session,
    order_id: int,
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    res: dict[str, Any],
) -> None:
    session.add(
        RouteSnapshot(
            order_id=order_id,
            origin_lat=origin_lat,
            origin_lng=origin_lng,
            dest_lat=dest_lat,
            dest_lng=dest_lng,
            route_distance_km=res["route_distance_km"],
            travel_time_min=res["travel_time_min"],
            freeflow_travel_time_min=res["freeflow_travel_time_min"],
            geometry_json=json.dumps(res["geometry"]),
            provider=res["provider"],
            is_live=res["is_live"],
            freshness_status=res["freshness_status"],
        )
    )
