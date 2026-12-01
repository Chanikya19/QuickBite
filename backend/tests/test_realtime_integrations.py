"""Mode A simulated partner courier lifecycle, dynamic events, and provider health endpoints."""

from __future__ import annotations

from unittest.mock import patch
from fastapi.testclient import TestClient

from backend.app.database_v4 import init_db_and_seed
from backend.app.main import app
from backend.tests.test_api import _mock_route_weather_patches


def test_partner_simulated_order_lifecycle_and_provider_health() -> None:
    init_db_and_seed()
    fake_route, fake_weather = _mock_route_weather_patches()

    with TestClient(app) as client, \
         patch("backend.app.services.eta_service.get_route", side_effect=fake_route), \
         patch("backend.app.services.eta_service.get_weather", side_effect=fake_weather):

        order = client.post(
            "/orders",
            json={
                "restaurant_id": "partner-london-1",
                "customer_lat": 51.521,
                "customer_lon": -0.128,
                "customer_address_label": "Russell Square, London",
                "items": [{"menu_item_id": "p-lon-1", "quantity": 1}],
            },
        ).json()
        oid = order["id"]
        assert order["workflow_label"] == "Simulated delivery workflow (demo)"
        assert order["stage"] == "Placed"

        ev = client.post(f"/orders/{oid}/events", json={"event_type": "traffic_worsens"}).json()
        assert any("Traffic snapshot worsened" in e["reason"] for e in ev["events"])

        for st in ["Preparing", "Picked up", "On the way", "Arriving", "Delivered"]:
            adv = client.post(f"/orders/{oid}/advance").json()
            assert adv["stage"] == st

        assert adv["current_eta_min"] == 0
        assert adv["actual_delivery_min"] is not None

        ph = client.get("/providers/health").json()
        assert len(ph["providers"]) >= 7
