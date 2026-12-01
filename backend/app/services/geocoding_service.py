"""Address geocoding & reverse geocoding service (TomTom primary, Nominatim/local fallback)."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from backend.app.core.config import settings
from backend.app.services.http_client import (
    fetch_json_with_retry,
    log_provider_request,
    provider_cache,
)

LOCAL_LANDMARKS = [
    {"formatted_address": "742 Evergreen Terrace, Midtown Central, San Francisco, CA", "neighborhood": "Midtown Central", "latitude": 37.7795, "longitude": -122.4148},
    {"formatted_address": "412 Market Street, Midtown Central, San Francisco, CA", "neighborhood": "Midtown Central", "latitude": 37.7865, "longitude": -122.4032},
    {"formatted_address": "1 Ferry Building, Harbor District, San Francisco, CA", "neighborhood": "Harbor District", "latitude": 37.7955, "longitude": -122.3937},
    {"formatted_address": "219 Elmwood Way, Westside Arts, San Francisco, CA", "neighborhood": "Westside Arts", "latitude": 37.7798, "longitude": -122.4291},
    {"formatted_address": "104 Howard Street, Downtown, San Francisco, CA", "neighborhood": "Downtown", "latitude": 37.7892, "longitude": -122.3988},
    {"formatted_address": "640 Valencia Street, Parkview, San Francisco, CA", "neighborhood": "Parkview", "latitude": 37.7645, "longitude": -122.4218},
    {"formatted_address": "305 Hayes Street, Cedar Hills, San Francisco, CA", "neighborhood": "Cedar Hills", "latitude": 37.7764, "longitude": -122.4235},
]


def _infer_neighborhood(lat: float, lng: float) -> str:
    best_name = "Midtown Central"
    best_dist = float("inf")
    for item in LOCAL_LANDMARKS:
        d = (item["latitude"] - lat) ** 2 + (item["longitude"] - lng) ** 2
        if d < best_dist:
            best_dist = d
            best_name = str(item["neighborhood"])
    return best_name


async def geocode_address(query: str, limit: int = 5) -> dict[str, Any]:
    """Forward geocode / autocomplete an address query."""
    q = query.strip()
    if len(q) < 2:
        return {"query": q, "provider": "none", "is_live": False, "results": []}

    cache_key = f"geocode:{q.lower()}:{limit}"
    hit, cached, _ = provider_cache.get(cache_key)
    if hit and cached is not None:
        log_provider_request("tomtom" if cached.get("is_live") else "fallback", "geocode", 200, True, True, 0.2)
        return {**cached, "cache_hit": True}

    api_key = settings.tomtom_api_key.strip()
    if api_key:
        try:
            url = f"https://api.tomtom.com/search/2/search/{quote(q)}.json"
            data = await fetch_json_with_retry(
                provider="tomtom",
                endpoint_label="search_geocode",
                url=url,
                params={"key": api_key, "typeahead": "true", "limit": limit},
                timeout_seconds=settings.tomtom_timeout_seconds,
            )
            results = []
            for r in data.get("results", []):
                pos = r.get("position", {})
                addr = r.get("address", {})
                if "lat" in pos and "lon" in pos:
                    lat, lon = float(pos["lat"]), float(pos["lon"])
                    results.append(
                        {
                            "formatted_address": addr.get("freeformAddress") or q,
                            "neighborhood": addr.get("municipalitySubdivision") or addr.get("municipality") or _infer_neighborhood(lat, lon),
                            "latitude": lat,
                            "longitude": lon,
                        }
                    )
            payload = {"query": q, "provider": "tomtom", "is_live": True, "cache_hit": False, "results": results}
            provider_cache.set(cache_key, payload, ttl_seconds=settings.route_cache_ttl_seconds)
            return payload
        except Exception:
            pass

    # Fallback 1: OpenStreetMap Nominatim (no key required)
    try:
        data = await fetch_json_with_retry(
            provider="nominatim_fallback",
            endpoint_label="nominatim_search",
            url="https://nominatim.openstreetmap.org/search",
            params={"q": q, "format": "json", "limit": limit, "addressdetails": 1},
            headers={"User-Agent": "QuickBiteDeliveryPlatform/2.0 (academic-demo)"},
            timeout_seconds=5.0,
            max_retries=1,
        )
        if isinstance(data, list) and len(data) > 0:
            results = []
            for item in data:
                lat, lon = float(item["lat"]), float(item["lon"])
                addr = item.get("address", {})
                hood = addr.get("neighbourhood") or addr.get("suburb") or addr.get("city") or _infer_neighborhood(lat, lon)
                results.append(
                    {
                        "formatted_address": item.get("display_name", q),
                        "neighborhood": hood,
                        "latitude": lat,
                        "longitude": lon,
                    }
                )
            payload = {
                "query": q,
                "provider": "nominatim_fallback",
                "is_live": False,
                "cache_hit": False,
                "results": results,
            }
            provider_cache.set(cache_key, payload, ttl_seconds=settings.route_cache_ttl_seconds)
            return payload
    except Exception:
        pass

    # Fallback 2: Local curated landmarks
    ql = q.lower()
    matched = [
        item for item in LOCAL_LANDMARKS
        if ql in item["formatted_address"].lower() or ql in item["neighborhood"].lower()
    ]
    if not matched:
        matched = LOCAL_LANDMARKS[:3]
    return {
        "query": q,
        "provider": "local_fallback",
        "is_live": False,
        "cache_hit": False,
        "results": matched[:limit],
    }


async def reverse_geocode_coords(lat: float, lng: float) -> dict[str, Any]:
    """Reverse geocode (lat, lng) into a readable street address."""
    cache_key = f"revgeo:{round(lat, 4)}:{round(lng, 4)}"
    hit, cached, _ = provider_cache.get(cache_key)
    if hit and cached is not None:
        return {**cached, "cache_hit": True}

    api_key = settings.tomtom_api_key.strip()
    if api_key:
        try:
            url = f"https://api.tomtom.com/search/2/reverseGeocode/{lat},{lng}.json"
            data = await fetch_json_with_retry(
                provider="tomtom",
                endpoint_label="reverse_geocode",
                url=url,
                params={"key": api_key},
                timeout_seconds=settings.tomtom_timeout_seconds,
            )
            addrs = data.get("addresses", [])
            if addrs:
                addr = addrs[0].get("address", {})
                formatted = addr.get("freeformAddress") or f"{lat:.5f}, {lng:.5f}"
                hood = addr.get("municipalitySubdivision") or addr.get("municipality") or _infer_neighborhood(lat, lng)
                payload = {
                    "formatted_address": formatted,
                    "neighborhood": hood,
                    "latitude": lat,
                    "longitude": lng,
                    "provider": "tomtom",
                    "is_live": True,
                    "cache_hit": False,
                }
                provider_cache.set(cache_key, payload, ttl_seconds=settings.route_cache_ttl_seconds)
                return payload
        except Exception:
            pass

    try:
        data = await fetch_json_with_retry(
            provider="nominatim_fallback",
            endpoint_label="nominatim_reverse",
            url="https://nominatim.openstreetmap.org/reverse",
            params={"lat": lat, "lon": lng, "format": "json"},
            headers={"User-Agent": "QuickBiteDeliveryPlatform/2.0 (academic-demo)"},
            timeout_seconds=5.0,
            max_retries=1,
        )
        if isinstance(data, dict) and data.get("display_name"):
            addr = data.get("address", {})
            hood = addr.get("neighbourhood") or addr.get("suburb") or addr.get("city") or _infer_neighborhood(lat, lng)
            payload = {
                "formatted_address": data["display_name"],
                "neighborhood": hood,
                "latitude": lat,
                "longitude": lng,
                "provider": "nominatim_fallback",
                "is_live": False,
                "cache_hit": False,
            }
            provider_cache.set(cache_key, payload, ttl_seconds=settings.route_cache_ttl_seconds)
            return payload
    except Exception:
        pass

    hood = _infer_neighborhood(lat, lng)
    return {
        "formatted_address": f"Coordinates ({lat:.4f}, {lng:.4f}), {hood}",
        "neighborhood": hood,
        "latitude": lat,
        "longitude": lng,
        "provider": "local_fallback",
        "is_live": False,
        "cache_hit": False,
    }
