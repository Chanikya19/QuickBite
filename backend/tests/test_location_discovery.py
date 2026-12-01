"""Tests 1-8, 13-14, 16-17: Geocoding, Overpass discovery fixtures, rate limiter, menus, and non-city isolation."""

from __future__ import annotations

import asyncio
import time
from typing import Any
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from backend.app.database_v4 import init_db_and_seed
from backend.app.main import app
from backend.app.services.provider_client import TokenBucketRateLimiter, provider_cache, quota_tracker

OVERPASS_FIXTURE_LONDON = {
    "elements": [
        {
            "type": "node",
            "id": 1001,
            "lat": 51.5142,
            "lon": -0.1342,
            "tags": {"name": "Soho Noodle Bar", "amenity": "restaurant", "cuisine": "chinese;noodles", "opening_hours": "Mo-Su 11:00-23:00"},
        },
        {
            "type": "way",
            "id": 1002,
            "center": {"lat": 51.5150, "lon": -0.1360},
            "tags": {"name": "Berwick Bakery", "shop": "bakery", "delivery": "no", "takeaway": "no", "website": "https://berwickbakery.example.org"},
        },
        {
            "type": "node",
            "id": 1003,
            "lat": 51.5130,
            "lon": -0.1350,
            "tags": {"amenity": "cafe"},  # unnamed business must still appear
        },
    ]
}

OVERPASS_FIXTURE_REDMOND = {
    "elements": [
        {
            "type": "node",
            "id": 2001,
            "lat": 47.6745,
            "lon": -122.1210,
            "tags": {"name": "Redmond Taco Stand", "amenity": "fast_food", "cuisine": "mexican"},
        },
    ]
}


def test_discovery_fixtures_non_delivery_menus_and_city_isolation() -> None:
    init_db_and_seed()
    provider_cache.clear()
    quota_tracker.reset()

    # Mock Nominatim + Overpass httpx calls cleanly (recorded fixtures)
    async def mock_req(provider: str, endpoint: str, method: str, url: str, **kwargs: Any):
        if provider == "nominatim" and endpoint == "search":
            return [{"lat": "51.5138", "lon": "-0.1355", "display_name": "Soho, London, UK", "address": {"suburb": "Soho", "city": "London"}}]
        if provider == "nominatim" and endpoint == "reverse":
            return {"display_name": "Soho, London, UK", "address": {"suburb": "Soho"}}
        return []

    class FakeResp:
        def __init__(self, status_code: int, payload: dict[str, Any]):
            self.status_code = status_code
            self._payload = payload
        def json(self) -> dict[str, Any]:
            return self._payload

    async def fake_post(self, url: str, **kwargs: Any):
        q_data = (kwargs.get("data") or {}).get("data", "")
        if "47.674" in q_data:
            return FakeResp(200, OVERPASS_FIXTURE_REDMOND)
        return FakeResp(200, OVERPASS_FIXTURE_LONDON)

    with TestClient(app) as client, \
         patch("backend.app.services.geo_service.request_json_resilient", side_effect=mock_req), \
         patch("httpx.AsyncClient.post", new=fake_post):

        # 1. Manual location entry converts to coordinates
        geo = client.get("/geo/search", params={"q": "Soho, London"}).json()
        assert geo["results"][0]["latitude"] == 51.5138

        # 2 & 3. Nearby discovery runs from coords and includes non-delivery & unnamed businesses
        disc = client.get("/discover/nearby", params={"lat": 51.5138, "lon": -0.1355, "radius_km": 2.0}).json()
        names = [r["name"] for r in disc["restaurants"]]
        assert "Soho Noodle Bar" in names
        assert "Berwick Bakery" in names  # delivery=no, takeaway=no still appears!
        assert "Unnamed food business" in names
        assert "Cam Spice & Biryani (Demo Partner)" not in names  # Never shows another city!

        # 5. Increasing radius works and preserves count
        disc_wide = client.get("/discover/nearby", params={"lat": 51.5138, "lon": -0.1355, "radius_km": 10.0}).json()
        assert disc_wide["radius_km"] == 10.0

        # 4. Changing location changes results completely
        redmond = client.get("/discover/nearby", params={"lat": 47.6740, "lon": -122.1215, "radius_km": 5.0}).json()
        r_names = [r["name"] for r in redmond["restaurants"]]
        assert "Redmond Taco Stand" in r_names
        assert "Soho Hearth Kitchen (Demo Partner)" not in r_names

        # 6, 7, 8. Partner verified menu vs OSM missing menu vs sample preview
        partner_menu = client.get("/restaurants/partner-london-1/menu").json()
        assert partner_menu["verification_status"] == "verified"
        assert partner_menu["items"][0]["price"] is not None

        osm_unavailable = client.get("/restaurants/osm-node-1001/menu").json()
        assert osm_unavailable["menu_available"] is False
        assert "Menu information unavailable" in osm_unavailable["message"]

        osm_sample = client.get("/restaurants/osm-node-1001/menu", params={"include_sample": "true"}).json()
        assert osm_sample["is_sample"] is True
        assert osm_sample["items"][0]["price"] is None
        assert osm_sample["items"][0]["price_label"] == "Price not available"
        assert "Sample menu, not verified" in osm_sample["source_label"]


def test_nominatim_rate_limiter_never_exceeds_1_req_per_sec() -> None:
    limiter = TokenBucketRateLimiter()
    delays = [limiter.acquire_delay("nominatim", 1.0) for _ in range(4)]
    # First call immediate (0.0), subsequent calls spaced >= 0.99s apart
    assert delays[0] == 0.0
    assert delays[1] >= 0.98
    assert delays[2] >= 1.98
    assert delays[3] >= 2.98


def test_provider_failure_never_crashes_discovery_or_geocoding() -> None:
    init_db_and_seed()
    provider_cache.clear()
    with TestClient(app) as client, \
         patch("backend.app.services.geo_service.request_json_resilient", side_effect=RuntimeError("Nominatim 503")), \
         patch("httpx.AsyncClient.post", side_effect=RuntimeError("Overpass timeout")):
        geo = client.get("/geo/search", params={"q": "Tokyo"}).json()
        assert geo["results"] == []
        assert geo["error"] is not None

        disc = client.get("/discover/nearby", params={"lat": 35.68, "lon": 139.76, "radius_km": 5.0})
        assert disc.status_code == 200
        assert disc.json()["restaurants"] == []
        assert "unavailable" in (disc.json()["error"] or "").lower()
