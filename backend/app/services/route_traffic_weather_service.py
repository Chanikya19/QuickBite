"""Routing failover chain (local OSRM -> ORS -> public OSRM -> Haversine), optional TomTom traffic, Open-Meteo weather."""

from __future__ import annotations

from datetime import datetime, timezone
import math
from typing import Any

from sqlmodel import Session

from backend.app.core.config import load_providers_config, settings
from backend.app.database_v4 import engine
from backend.app.db_models import TrafficSnapshot, WeatherSnapshot
from backend.app.services.provider_client import (
    log_provider_health,
    provider_cache,
    request_json_resilient,
)
from ml.cuisine_classifier import weather_code_to_group


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2.0 * r * math.asin(math.sqrt(min(1.0, a))), 3)


async def _try_osrm_route(
    provider_key: str,
    base_url: str,
    from_lat: float,
    from_lon: float,
    to_lat: float,
    to_lon: float,
) -> dict[str, Any]:
    url = f"{base_url.rstrip('/')}/route/v1/driving/{from_lon},{from_lat};{to_lon},{to_lat}"
    data = await request_json_resilient(
        provider=provider_key,
        endpoint="route",
        method="GET",
        url=url,
        params={"overview": "full", "geometries": "geojson", "alternatives": "true"},
        timeout_seconds=5.0 if provider_key == "osrm_local" else 8.0,
        max_retries=0 if provider_key == "osrm_local" else 1,
    )
    routes = data.get("routes", []) if isinstance(data, dict) else []
    if not routes:
        raise RuntimeError(f"{provider_key} returned no routes")
    primary = routes[0]
    alts = [
        {
            "road_distance_km": round(float(r["distance"]) / 1000.0, 2),
            "route_duration_free_flow_min": round(float(r["duration"]) / 60.0, 2),
            "geometry": (r.get("geometry") or {}).get("coordinates", []),
        }
        for r in routes[1:3]
    ]
    return {
        "provider": provider_key,
        "is_road_route": True,
        "is_live_traffic": False,
        "route_note": "Free-flow road route (excludes live traffic)",
        "road_distance_km": round(float(primary["distance"]) / 1000.0, 2),
        "route_duration_free_flow_min": round(float(primary["duration"]) / 60.0, 2),
        "geometry": (primary.get("geometry") or {}).get("coordinates", []),
        "alternatives": alts,
    }


async def get_route(
    from_lat: float,
    from_lon: float,
    to_lat: float,
    to_lon: float,
    allow_public_osrm: bool = True,
) -> dict[str, Any]:
    """Resolve route via chain: (1) local OSRM -> (2) ORS -> (3) public OSRM demo -> (4) Haversine detour."""
    cache_key = f"route:{round(from_lat,4)},{round(from_lon,4)}->{round(to_lat,4)},{round(to_lon,4)}"
    hit, cached = provider_cache.get(cache_key)
    if hit and cached is not None:
        log_provider_health(cached["provider"], "route", 200, True, True, 0.2)
        return {**cached, "cache_hit": True}

    straight_km = haversine_km(from_lat, from_lon, to_lat, to_lon)
    fallbacks: list[str] = []

    # 1. Self-hosted OSRM
    try:
        res = await _try_osrm_route("osrm_local", settings.osrm_base_url, from_lat, from_lon, to_lat, to_lon)
        res["straight_line_km"] = straight_km
        res["fallbacks_used"] = fallbacks
        provider_cache.set(cache_key, res, ttl_seconds=3600)
        return res
    except Exception:
        fallbacks.append("osrm_local_unavailable")

    # 2. OpenRouteService (free key)
    if settings.ors_api_key.strip():
        try:
            data = await request_json_resilient(
                provider="ors_routing",
                endpoint="directions",
                method="GET",
                url="https://api.openrouteservice.org/v2/directions/driving-car",
                params={
                    "api_key": settings.ors_api_key.strip(),
                    "start": f"{from_lon},{from_lat}",
                    "end": f"{to_lon},{to_lat}",
                },
                timeout_seconds=8.0,
                max_retries=1,
            )
            feats = data.get("features", []) if isinstance(data, dict) else []
            if feats:
                props = feats[0].get("properties", {}).get("summary", {})
                coords = (feats[0].get("geometry") or {}).get("coordinates", [])
                res = {
                    "provider": "ors_routing",
                    "is_road_route": True,
                    "is_live_traffic": False,
                    "route_note": "Free-flow road route via OpenRouteService (excludes live traffic)",
                    "road_distance_km": round(float(props.get("distance", 0.0)) / 1000.0, 2),
                    "route_duration_free_flow_min": round(float(props.get("duration", 0.0)) / 60.0, 2),
                    "geometry": coords,
                    "alternatives": [],
                    "straight_line_km": straight_km,
                    "fallbacks_used": fallbacks,
                }
                provider_cache.set(cache_key, res, ttl_seconds=3600)
                return res
        except Exception:
            fallbacks.append("ors_routing_failed")
    else:
        fallbacks.append("ors_key_not_configured")

    # 3. Public OSRM Demo Server (last resort, 1 req/s bucket, never for bulk)
    if allow_public_osrm:
        try:
            res = await _try_osrm_route("osrm_demo", "https://router.project-osrm.org", from_lat, from_lon, to_lat, to_lon)
            res["straight_line_km"] = straight_km
            res["fallbacks_used"] = fallbacks
            provider_cache.set(cache_key, res, ttl_seconds=3600)
            return res
        except Exception:
            fallbacks.append("osrm_demo_failed")

    # 4. Haversine fallback clearly labelled "approximate, not a road route"
    detour_factor = 1.32
    assumed_speed_kmh = 28.0
    approx_km = round(max(0.2, straight_km * detour_factor), 2)
    approx_min = round((approx_km / assumed_speed_kmh) * 60.0, 2)
    fallbacks.append("haversine_detour_fallback")
    return {
        "provider": "haversine_fallback",
        "is_road_route": False,
        "is_live_traffic": False,
        "route_note": "approximate, not a road route (1.32x detour at 28 km/h)",
        "road_distance_km": approx_km,
        "route_duration_free_flow_min": approx_min,
        "geometry": [[from_lon, from_lat], [to_lon, to_lat]],
        "alternatives": [],
        "straight_line_km": straight_km,
        "fallbacks_used": fallbacks,
    }


def _modelled_traffic_prior(hour: int) -> tuple[float, float, float, str]:
    """Time-of-day modelled congestion prior when live traffic is unavailable."""
    if 12 <= hour <= 14:
        return 1.32, 24.0, 31.7, "Moderate (modelled lunch peak)"
    if 18 <= hour <= 21:
        return 1.48, 21.0, 31.1, "High (modelled evening peak)"
    if 7 <= hour <= 10 or 16 <= hour <= 17:
        return 1.24, 26.0, 32.2, "Moderate (modelled commute)"
    return 1.06, 31.0, 32.9, "Low (modelled off-peak)"


async def get_traffic(lat: float, lon: float, hour_local: int = 19) -> dict[str, Any]:
    """Fetch optional TomTom Traffic Flow along route midpoint; fallback honestly to modelled prior."""
    cache_key = f"traffic:{round(lat,3)}:{round(lon,3)}:{hour_local}"
    hit, cached = provider_cache.get(cache_key)
    if hit and cached is not None:
        log_provider_health(cached["provider"], "traffic", 200, True, True, 0.2)
        return {**cached, "cache_hit": True}

    now_iso = datetime.now(timezone.utc).isoformat()
    key = settings.tomtom_api_key.strip()
    if key:
        try:
            data = await request_json_resilient(
                provider="tomtom_traffic",
                endpoint="flowSegmentData",
                method="GET",
                url="https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json",
                params={"key": key, "point": f"{lat},{lon}"},
                timeout_seconds=6.0,
                max_retries=1,
            )
            flow = data.get("flowSegmentData", {}) if isinstance(data, dict) else {}
            cur_spd = float(flow.get("currentSpeed", 25.0))
            ff_spd = max(5.0, float(flow.get("freeFlowSpeed", 32.0)))
            ratio = round(float(max(1.0, min(2.8, ff_spd / max(4.0, cur_spd)))), 3)
            label = "Low" if ratio < 1.15 else ("Moderate" if ratio < 1.38 else ("High" if ratio < 1.65 else "Severe"))
            res = {
                "traffic_source": "live",
                "provider": "tomtom_traffic",
                "status_label": "Live traffic active",
                "is_live": True,
                "current_speed_kmh": round(cur_spd, 1),
                "free_flow_speed_kmh": round(ff_spd, 1),
                "traffic_delay_ratio": ratio,
                "congestion_label": label,
                "fetched_at": now_iso,
                "cache_hit": False,
            }
            provider_cache.set(cache_key, res, ttl_seconds=300)
            _persist_traffic_snapshot(lat, lon, res)
            return res
        except Exception:
            pass

    ratio, cur_spd, ff_spd, label = _modelled_traffic_prior(hour_local)
    res = {
        "traffic_source": "modelled",
        "provider": "time_of_day_prior",
        "status_label": "Live traffic unavailable",
        "prior_label": "Modelled, not live",
        "is_live": False,
        "current_speed_kmh": cur_spd,
        "free_flow_speed_kmh": ff_spd,
        "traffic_delay_ratio": ratio,
        "congestion_label": label,
        "fetched_at": now_iso,
        "cache_hit": False,
    }
    _persist_traffic_snapshot(lat, lon, res)
    return res


def _persist_traffic_snapshot(lat: float, lon: float, data: dict[str, Any]) -> None:
    try:
        with Session(engine) as session:
            session.add(
                TrafficSnapshot(
                    latitude=lat,
                    longitude=lon,
                    source=data["traffic_source"],
                    provider=data["provider"],
                    current_speed_kmh=data["current_speed_kmh"],
                    free_flow_speed_kmh=data["free_flow_speed_kmh"],
                    traffic_delay_ratio=data["traffic_delay_ratio"],
                    congestion_label=data["congestion_label"],
                )
            )
            session.commit()
    except Exception:
        pass


async def get_weather(lat: float, lon: float) -> dict[str, Any]:
    """Fetch Open-Meteo weather cached per 0.1 degree grid cell for 15 minutes."""
    cfg = load_providers_config().get("providers", {}).get("open_meteo", {})
    prec = float(cfg.get("grid_precision_deg", 0.1))
    ttl = int(cfg.get("cache_ttl_seconds", 900))

    grid_lat = round(round(lat / prec) * prec, 1)
    grid_lon = round(round(lon / prec) * prec, 1)
    cache_key = f"weather:{grid_lat}:{grid_lon}"

    hit, cached = provider_cache.get(cache_key)
    if hit and cached is not None:
        log_provider_health("open_meteo", "forecast", 200, True, True, 0.2)
        return {**cached, "cache_hit": True}

    now_iso = datetime.now(timezone.utc).isoformat()
    try:
        data = await request_json_resilient(
            provider="open_meteo",
            endpoint="forecast",
            method="GET",
            url="https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": grid_lat,
                "longitude": grid_lon,
                "current": "temperature_2m,precipitation,wind_speed_10m,weather_code",
                "timezone": "auto",
            },
            timeout_seconds=7.0,
            max_retries=1,
        )
        cur = data.get("current", {}) if isinstance(data, dict) else {}
        wcode = int(cur.get("weather_code", 0))
        res = {
            "provider": "open_meteo",
            "is_live": True,
            "attribution": "Weather data by Open-Meteo.com",
            "attribution_url": "https://open-meteo.com/",
            "grid_lat": grid_lat,
            "grid_lon": grid_lon,
            "temperature_c": round(float(cur.get("temperature_2m", 20.0)), 1),
            "precipitation_mm": round(float(cur.get("precipitation", 0.0)), 2),
            "wind_speed_kmh": round(float(cur.get("wind_speed_10m", 8.0)), 1),
            "weather_code": wcode,
            "weather_code_group": weather_code_to_group(wcode),
            "timezone": str(data.get("timezone", "UTC")),
            "fetched_at": now_iso,
            "cache_hit": False,
        }
        provider_cache.set(cache_key, res, ttl_seconds=ttl)
        _persist_weather_snapshot(grid_lat, grid_lon, res)
        return res
    except Exception:
        stale = provider_cache.get_stale(cache_key)
        if stale is not None:
            return {**stale, "is_live": False, "cache_hit": True}

    return {
        "provider": "weather_fallback",
        "is_live": False,
        "attribution": "Weather data unavailable (Open-Meteo fallback)",
        "attribution_url": "https://open-meteo.com/",
        "grid_lat": grid_lat,
        "grid_lon": grid_lon,
        "temperature_c": 20.0,
        "precipitation_mm": 0.0,
        "wind_speed_kmh": 8.0,
        "weather_code": 1,
        "weather_code_group": "Cloudy",
        "timezone": "UTC",
        "fetched_at": now_iso,
        "cache_hit": False,
    }


def _persist_weather_snapshot(grid_lat: float, grid_lon: float, data: dict[str, Any]) -> None:
    try:
        with Session(engine) as session:
            session.add(
                WeatherSnapshot(
                    grid_lat=grid_lat,
                    grid_lon=grid_lon,
                    provider=data["provider"],
                    temperature_c=data["temperature_c"],
                    precipitation_mm=data["precipitation_mm"],
                    wind_speed_kmh=data["wind_speed_kmh"],
                    weather_code=data["weather_code"],
                    weather_code_group=data["weather_code_group"],
                    timezone_name=data["timezone"],
                )
            )
            session.commit()
    except Exception:
        pass
