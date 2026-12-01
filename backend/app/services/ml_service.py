"""Runtime Deep Neural Network inference and ML artifact service (v2.0)."""

from __future__ import annotations

import json
import os
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

import time
from pathlib import Path
from typing import Any
import joblib
import keras
import numpy as np
import pandas as pd

from backend.app.core.config import settings
from ml.preprocessing.clean_and_engineer import (
    CATEGORICAL_FEATURES,
    NUMERIC_FEATURES,
    add_engineered_features,
)
from ml.training.train_dnn import multi_quantile_loss

TRAFFIC_MULTIPLIER_MAP = {
    "Low": 1.08,
    "Moderate": 1.28,
    "High": 1.58,
    "Severe": 2.02,
}

WEATHER_SEVERITY_MAP = {
    "Clear": 0.0,
    "Overcast": 0.15,
    "Light Rain": 0.45,
    "Foggy": 0.60,
    "Heavy Rain": 0.88,
}


class MLService:
    """Singleton-style service holding the loaded Keras Quantile DNN and ML metadata."""

    def __init__(self) -> None:
        self.dnn_model: keras.Model | None = None
        self.preprocessor = None
        self.shap_background: np.ndarray | None = None
        self.metadata: dict[str, Any] = {}
        self.metrics: dict[str, Any] = {}
        self.training_history: dict[str, Any] = {}
        self.shap_global: dict[str, Any] = {}
        self.data_summary: dict[str, Any] = {}
        self.feature_distributions: dict[str, Any] = {}
        self.loaded = False

    def load(self) -> None:
        models_dir: Path = settings.ml_models_dir
        processed_dir: Path = settings.ml_processed_dir

        model_path = models_dir / "eta_dnn.keras"
        prep_path = models_dir / "preprocessor.joblib"
        if not model_path.exists() or not prep_path.exists():
            raise FileNotFoundError(
                f"Trained ML artifacts missing in {models_dir}. Run `python ml/run_pipeline.py` first."
            )

        self.dnn_model = keras.models.load_model(
            model_path,
            custom_objects={"multi_quantile_loss": multi_quantile_loss},
        )
        self.preprocessor = joblib.load(prep_path)

        bg_path = models_dir / "shap_background.npy"
        if bg_path.exists():
            self.shap_background = np.load(bg_path)

        self.metadata = self._read_json(models_dir / "model_metadata.json")
        self.metrics = self._read_json(models_dir / "metrics.json")
        self.training_history = self._read_json(models_dir / "training_history.json")
        self.shap_global = self._read_json(models_dir / "shap_global.json")
        self.data_summary = self._read_json(processed_dir / "data_summary.json")
        self.feature_distributions = self._read_json(processed_dir / "feature_distributions.json")
        self.loaded = True

    @staticmethod
    def _read_json(path: Path) -> dict[str, Any]:
        if not path.exists():
            return {}
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)

    def ensure_loaded(self) -> None:
        if not self.loaded:
            self.load()

    def build_feature_frame(self, payload: dict[str, Any]) -> pd.DataFrame:
        traffic_level = payload.get("traffic_level", "Moderate")
        weather_condition = payload.get("weather_condition", "Clear")
        time_of_day = payload.get("time_of_day", "Dinner Peak")

        route_distance_km = float(payload.get("route_distance_km") or payload.get("distance_km", 4.2))
        distance_km = float(payload.get("distance_km", route_distance_km))
        remaining_distance_km = float(
            payload.get("remaining_distance_km")
            if payload.get("remaining_distance_km") is not None
            else route_distance_km
        )

        traffic_mult = float(
            payload.get("traffic_multiplier", TRAFFIC_MULTIPLIER_MAP.get(traffic_level, 1.28))
        )
        congestion_ratio = float(payload.get("congestion_ratio") or traffic_mult)
        freeflow_travel_min = float(
            payload.get("freeflow_travel_time_min")
            or round((route_distance_km / 34.0) * 60.0, 2)
        )
        travel_time_min = float(
            payload.get("travel_time_min")
            or round(freeflow_travel_min * congestion_ratio, 2)
        )
        average_speed_kmh = float(
            payload.get("average_speed_kmh")
            or round(max(8.0, route_distance_km / max(0.05, travel_time_min / 60.0)), 1)
        )

        weather_sev = float(
            payload.get("weather_severity", WEATHER_SEVERITY_MAP.get(weather_condition, 0.0))
        )
        rainfall_mm = float(
            payload.get("rainfall_mm")
            if payload.get("rainfall_mm") is not None
            else (6.0 if weather_condition == "Heavy Rain" else (1.5 if weather_condition == "Light Rain" else 0.0))
        )

        row = {
            "restaurant_id": int(payload.get("restaurant_id", 1)),
            "driver_id": int(payload.get("driver_id", 1)),
            "distance_km": distance_km,
            "route_distance_km": route_distance_km,
            "remaining_distance_km": max(0.15, min(remaining_distance_km, route_distance_km)),
            "travel_time_min": travel_time_min,
            "freeflow_travel_time_min": freeflow_travel_min,
            "congestion_ratio": congestion_ratio,
            "average_speed_kmh": average_speed_kmh,
            "traffic_incident_count": int(payload.get("traffic_incident_count", 0)),
            "temperature_c": float(payload.get("temperature_c", 19.5)),
            "rainfall_mm": rainfall_mm,
            "humidity": float(payload.get("humidity", 58.0)),
            "wind_speed_kmh": float(payload.get("wind_speed_kmh", 11.0)),
            "base_prep_time_min": float(payload.get("base_prep_time_min", 16.0)),
            "kitchen_workload": float(payload.get("kitchen_workload", 0.5)),
            "prep_remaining_ratio": float(payload.get("prep_remaining_ratio", 1.0)),
            "order_item_count": int(payload.get("order_item_count", 3)),
            "order_complexity": float(payload.get("order_complexity", 2.0)),
            "driver_experience_months": float(payload.get("driver_experience_months", 28.0)),
            "driver_avg_speed_kmh": float(payload.get("driver_avg_speed_kmh", 28.0)),
            "driver_on_time_rate": float(payload.get("driver_on_time_rate", 0.92)),
            "traffic_level": traffic_level,
            "traffic_multiplier": traffic_mult,
            "weather_condition": weather_condition,
            "weather_severity": weather_sev,
            "time_of_day": time_of_day,
            "is_peak_hour": int(
                payload.get("is_peak_hour", 1 if time_of_day in ("Lunch Peak", "Dinner Peak") else 0)
            ),
            "is_weekend": int(payload.get("is_weekend", 0)),
            "stage_progress": float(payload.get("stage_progress", 0.0)),
        }
        return add_engineered_features(pd.DataFrame([row]))

    def predict(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Run real-time DNN quantile inference (P10, P50, P90)."""
        self.ensure_loaded()
        assert self.dnn_model is not None and self.preprocessor is not None

        t0 = time.perf_counter()
        df = self.build_feature_frame(payload)
        x_tab = self.preprocessor.transform(df[NUMERIC_FEATURES + CATEGORICAL_FEATURES]).astype(
            np.float32
        )
        rest_id = np.array([[int(np.clip(df["restaurant_id"].iloc[0], 0, 20))]], dtype=np.int32)
        drv_id = np.array([[int(np.clip(df["driver_id"].iloc[0], 0, 30))]], dtype=np.int32)

        raw_preds = self.dnn_model(
            {
                "tabular_features": x_tab,
                "restaurant_id": rest_id,
                "driver_id": drv_id,
            },
            training=False,
        ).numpy()

        quantiles = np.sort(raw_preds[0])
        p10 = max(2.0, round(float(quantiles[0]), 1))
        p50 = max(p10 + 0.5, round(float(quantiles[1]), 1))
        p90 = max(p50 + 1.0, round(float(quantiles[2]), 1))
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        return {
            "p10_min": p10,
            "p50_min": p50,
            "p90_min": p90,
            "uncertainty_width_min": round(p90 - p10, 1),
            "model_version": self.metadata.get("model_version", "quickbite-dnn-v2.0.0"),
            "latency_ms": latency_ms,
            "engineered_features": df.iloc[0].to_dict(),
        }


ml_service = MLService()
