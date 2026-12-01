"""Map tile proxy and MapLibre GL JS style/config service (keeps TomTom API keys server-side)."""

from __future__ import annotations

import time
from typing import Any
import httpx

from backend.app.core.config import settings
from backend.app.services.http_client import log_provider_request


def get_maplibre_config() -> dict[str, Any]:
    """Return MapLibre tile/attribution configuration without exposing provider API keys."""
    has_tomtom = bool(settings.tomtom_api_key.strip()) and settings.map_provider.lower() == "tomtom"
    if has_tomtom:
        return {
            "provider": "tomtom",
            "is_live": True,
            "tile_url": "/api/maps/tiles/{z}/{x}/{y}.png",
            "traffic_tile_url": "/api/maps/traffic-tiles/{z}/{x}/{y}.png",
            "attribution": "© TomTom | Weather © Open-Meteo",
            "max_zoom": 19,
        }
    return {
        "provider": "openstreetmap_fallback",
        "is_live": False,
        "tile_url": "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        "traffic_tile_url": None,
        "attribution": "© OpenStreetMap contributors | Weather © Open-Meteo",
        "max_zoom": 19,
    }


async def proxy_tomtom_tile(kind: str, z: int, x: int, y: int) -> tuple[bytes, str]:
    """Fetch raster map or traffic tiles from TomTom server-side so the key stays secret."""
    api_key = settings.tomtom_api_key.strip()
    if not api_key:
        raise ValueError("TOMTOM_API_KEY is not configured")

    if kind == "traffic":
        url = f"https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png"
    else:
        url = f"https://api.tomtom.com/map/1/tile/basic/main/{z}/{x}/{y}.png"

    t0 = time.perf_counter()
    async with httpx.AsyncClient(timeout=settings.tomtom_timeout_seconds) as client:
        resp = await client.get(url, params={"key": api_key})
    latency_ms = (time.perf_counter() - t0) * 1000.0
    log_provider_request(
        "tomtom",
        f"map_tile_{kind}",
        resp.status_code,
        resp.status_code == 200,
        False,
        latency_ms,
        None if resp.status_code == 200 else f"HTTP {resp.status_code}",
    )
    resp.raise_for_status()
    return resp.content, resp.headers.get("content-type", "image/png")
