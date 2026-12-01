"""Geocoding & reverse geocoding adapter (Nominatim primary with 1 req/s token bucket, ORS secondary; no fake cities)."""

from __future__ import annotations

from typing import Any

from backend.app.core.config import load_providers_config, settings
from backend.app.services.provider_client import (
    log_provider_health,
    provider_cache,
    request_json_resilient,
)


async def geocode_search(query: str, limit: int = 5) -> dict[str, Any]:
    """Forward geocode a submitted address query (never per-keystroke)."""
    q = query.strip()
    if len(q) < 2:
        return {"query": q, "provider": "none", "is_live": False, "cache_hit": False, "results": [], "error": None}

    cfg = load_providers_config().get("providers", {}).get("nominatim", {})
    ttl = int(cfg.get("cache_ttl_seconds", 604800))
    cache_key = f"geo_search:{q.lower()}:{limit}"

    hit, cached = provider_cache.get(cache_key)
    if hit and cached is not None:
        log_provider_health("nominatim", "search", 200, True, True, 0.2)
        return {**cached, "cache_hit": True}

    # 1. Primary: Nominatim (max 1 req/s global token bucket enforced inside request_json_resilient)
    base_url = settings.nominatim_base_url.rstrip("/")
    try:
        data = await request_json_resilient(
            provider="nominatim",
            endpoint="search",
            method="GET",
            url=f"{base_url}/search",
            params={"q": q, "format": "jsonv2", "limit": limit, "addressdetails": 1},
            timeout_seconds=8.0,
            max_retries=1,
        )
        if isinstance(data, list):
            results = []
            for item in data:
                lat, lon = float(item["lat"]), float(item["lon"])
                addr = item.get("address", {})
                city = addr.get("city") or addr.get("town") or addr.get("village") or addr.get("suburb") or ""
                results.append({
                    "label": item.get("display_name", q),
                    "short_label": city or item.get("name") or item.get("display_name", q),
                    "latitude": lat,
                    "longitude": lon,
                })
            payload = {
                "query": q,
                "provider": "nominatim",
                "attribution": "© OpenStreetMap contributors",
                "is_live": True,
                "cache_hit": False,
                "results": results,
                "error": None if results else f"No locations found for '{q}'.",
            }
            provider_cache.set(cache_key, payload, ttl_seconds=ttl)
            return payload
    except Exception as exc:
        nom_err = str(exc)
    else:
        nom_err = "Invalid Nominatim response"

    # 2. Secondary: OpenRouteService geocoding (if ORS_API_KEY configured)
    if settings.ors_api_key.strip():
        try:
            data = await request_json_resilient(
                provider="ors_geocoding",
                endpoint="geocode_search",
                method="GET",
                url="https://api.openrouteservice.org/geocode/search",
                params={"api_key": settings.ors_api_key.strip(), "text": q, "size": limit},
                timeout_seconds=8.0,
                max_retries=1,
            )
            features = data.get("features", []) if isinstance(data, dict) else []
            results = []
            for feat in features:
                coords = (feat.get("geometry") or {}).get("coordinates") or []
                props = feat.get("properties") or {}
                if len(coords) >= 2:
                    results.append({
                        "label": props.get("label") or q,
                        "short_label": props.get("locality") or props.get("name") or props.get("label") or q,
                        "latitude": float(coords[1]),
                        "longitude": float(coords[0]),
                    })
            payload = {
                "query": q,
                "provider": "ors_geocoding",
                "attribution": "openrouteservice.org by HeiGIT | © OpenStreetMap contributors",
                "is_live": True,
                "cache_hit": False,
                "results": results,
                "error": None if results else f"No locations found for '{q}'.",
            }
            provider_cache.set(cache_key, payload, ttl_seconds=ttl)
            return payload
        except Exception as exc:
            nom_err = f"{nom_err}; ORS failed: {exc}"

    # 3. Honest error state — never invent a hardcoded city
    return {
        "query": q,
        "provider": "unavailable",
        "attribution": "© OpenStreetMap contributors",
        "is_live": False,
        "cache_hit": False,
        "results": [],
        "error": f"Geocoding unavailable ({nom_err}). Pick a point directly on the map instead.",
    }


async def reverse_geocode(lat: float, lon: float) -> dict[str, Any]:
    """Reverse geocode (lat, lon) into a readable label; falls back to formatted coordinates only."""
    cfg = load_providers_config().get("providers", {}).get("nominatim", {})
    ttl = int(cfg.get("cache_ttl_seconds", 604800))
    cache_key = f"geo_rev:{round(lat, 4)}:{round(lon, 4)}"

    hit, cached = provider_cache.get(cache_key)
    if hit and cached is not None:
        log_provider_health("nominatim", "reverse", 200, True, True, 0.2)
        return {**cached, "cache_hit": True}

    base_url = settings.nominatim_base_url.rstrip("/")
    try:
        data = await request_json_resilient(
            provider="nominatim",
            endpoint="reverse",
            method="GET",
            url=f"{base_url}/reverse",
            params={"lat": lat, "lon": lon, "format": "jsonv2", "addressdetails": 1},
            timeout_seconds=8.0,
            max_retries=1,
        )
        if isinstance(data, dict) and data.get("display_name"):
            addr = data.get("address", {})
            short = (
                addr.get("neighbourhood")
                or addr.get("suburb")
                or addr.get("city")
                or addr.get("town")
                or addr.get("village")
                or f"{lat:.4f}, {lon:.4f}"
            )
            payload = {
                "latitude": lat,
                "longitude": lon,
                "label": data["display_name"],
                "short_label": short,
                "provider": "nominatim",
                "is_live": True,
                "cache_hit": False,
            }
            provider_cache.set(cache_key, payload, ttl_seconds=ttl)
            return payload
    except Exception:
        pass

    return {
        "latitude": lat,
        "longitude": lon,
        "label": f"{lat:.4f}, {lon:.4f}",
        "short_label": f"{lat:.4f}, {lon:.4f}",
        "provider": "coordinates_only",
        "is_live": False,
        "cache_hit": False,
    }
