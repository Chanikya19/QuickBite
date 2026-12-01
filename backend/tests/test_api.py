"""Tests 9-12, 15: Mode A vs Mode B ETA, feature_spec order, direct model.predict parity, traffic/weather provenance."""

from __future__ import annotations

from pathlib import Path
from typing import Any
from unittest.mock import patch

import joblib
import keras
import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

from backend.app.database_v4 import init_db_and_seed
from backend.app.main import app
from backend.app.services.provider_client import provider_cache
from ml.preprocessing import FEATURE_SPEC
from ml.training import multi_quantile_loss, prepare_dnn_inputs

ROOT = Path(__file__).resolve().parents[2]


def _mock_route_weather_patches():
    async def fake_route(from_lat: float, from_lon: float, to_lat: float, to_lon: float, allow_public_osrm: bool = True):
        return {
            "provider": "osrm_local",
            "is_road_route": True,
            "is_live_traffic": False,
            "route_note": "Free-flow road route (excludes live traffic)",
            "road_distance_km": 3.4,
            "route_duration_free_flow_min": 8.2,
            "geometry": [[from_lon, from_lat], [to_lon, to_lat]],
            "alternatives": [],
            "straight_line_km": 2.6,
            "fallbacks_used": [],
        }

    async def fake_weather(lat: float, lon: float):
        return {
            "provider": "open_meteo",
            "is_live": True,
            "attribution": "Weather data by Open-Meteo.com",
            "attribution_url": "https://open-meteo.com/",
            "grid_lat": round(lat, 1),
            "grid_lon": round(lon, 1),
            "temperature_c": 16.5,
            "precipitation_mm": 2.1,
            "wind_speed_kmh": 14.0,
            "weather_code": 61,
            "weather_code_group": "Rain",
            "timezone": "Europe/London",
            "fetched_at": "2026-11-29T18:00:00Z",
            "cache_hit": False,
        }

    return fake_route, fake_weather


def test_mode_a_vs_mode_b_direct_model_parity_and_trace() -> None:
    init_db_and_seed()
    provider_cache.clear()
    fake_route, fake_weather = _mock_route_weather_patches()

    with TestClient(app) as client, \
         patch("backend.app.services.eta_service.get_route", side_effect=fake_route), \
         patch("backend.app.services.eta_service.get_weather", side_effect=fake_weather):

        # Mode A: Partner restaurant ETA + direct model.predict parity
        res = client.post(
            "/eta/predict",
            json={"restaurant_id": "partner-london-1", "customer_lat": 51.522, "customer_lon": -0.125, "num_items": 2},
        )
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["mode"] == "mode_a_partner"
        assert data["provenance"]["traffic_status_label"] == "Live traffic unavailable"
        assert data["provenance"]["traffic_prior_label"] == "Modelled, not live"
        assert data["provenance"]["weather_attribution"] == "Weather data by Open-Meteo.com"
        assert "Research model trained on synthetic data" in data["model_trust"]

        # Assert feature_spec.json exact key order
        ordered_keys = list(data["features"].keys())
        expected_keys = FEATURE_SPEC["numeric_features"] + FEATURE_SPEC["categorical_onehot_features"] + FEATURE_SPEC["embedding_features"]
        assert ordered_keys == expected_keys

        # Direct model.predict on exact same input
        bundle = joblib.load(ROOT / "ml" / "models" / "preprocessor_bundle.joblib")
        model = keras.models.load_model(ROOT / "ml" / "models" / "eta_dnn.keras", custom_objects={"multi_quantile_loss": multi_quantile_loss})
        x_in = prepare_dnn_inputs(pd.DataFrame([data["features"]]), bundle)
        direct_q = np.sort(model.predict(x_in, verbose=0), axis=1)[0]
        assert abs(data["p10"] - round(float(direct_q[0]), 1)) <= 0.1
        assert abs(data["p50"] - round(float(direct_q[1]), 1)) <= 0.1
        assert abs(data["p90"] - round(float(direct_q[2]), 1)) <= 0.1

        # Replay trace matches returned ETA
        trace = client.get(f"/eta/{data['eta_request_id']}/trace").json()
        assert abs(trace["p50_min"] - float(direct_q[1])) < 0.05
        assert len(trace["steps"]) >= 10

        # Mode B: non-partner restaurant hypothetical estimate (cannot place order)
        client.post(
            "/auth/login",
            json={"email": "admin@quickbite.local", "password": "quickbite-admin-demo"},
        )
        # Ensure non-partner restaurant exists via admin create with is_partner=False
        tok = client.post("/auth/login", json={"email": "admin@quickbite.local", "password": "quickbite-admin-demo"}).json()["token"]
        client.post(
            "/admin/restaurants",
            headers={"Authorization": f"Bearer {tok}"},
            json={"id": "nonpartner-test-1", "name": "Test Cafe", "latitude": 51.51, "longitude": -0.13, "is_partner": False},
        )
        hyp = client.post(
            "/eta/predict",
            json={"restaurant_id": "nonpartner-test-1", "customer_lat": 51.52, "customer_lon": -0.12, "num_items": 1},
        ).json()
        assert hyp["mode"] == "mode_b_research"
        assert "hypothetical delivery scenario" in hyp["mode_label"]

        bad_order = client.post(
            "/orders",
            json={
                "restaurant_id": "nonpartner-test-1",
                "customer_lat": 51.52,
                "customer_lon": -0.12,
                "customer_address_label": "Test St",
                "items": [{"menu_item_id": "x", "quantity": 1}],
            },
        )
        assert bad_order.status_code == 400
