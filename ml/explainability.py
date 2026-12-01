"""SHAP global importance and cached training background aligned with feature_spec.json."""

from __future__ import annotations

import json
import os
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")

from pathlib import Path
from typing import Any

import joblib
import keras
import numpy as np
import pandas as pd
import shap

from ml.preprocessing import EMBEDDING_FEATURES, ONEHOT_FEATURES
from ml.training import multi_quantile_loss, prepare_dnn_inputs

RAW_FACTOR_LABELS: dict[str, str] = {
    "road_distance_km": "Road distance",
    "route_duration_free_flow_min": "Free-flow route duration",
    "traffic_delay_ratio": "Traffic congestion ratio",
    "traffic_source": "Traffic data source",
    "temperature_c": "Temperature",
    "precipitation_mm": "Precipitation",
    "wind_speed": "Wind speed",
    "weather_code_group": "Weather condition",
    "prep_time_estimate_min": "Kitchen preparation time",
    "prep_time_source": "Preparation source",
    "num_items": "Item count",
    "order_size_class": "Order size",
    "hour": "Hour of day",
    "day_of_week": "Day of week",
    "is_weekend": "Weekend flag",
    "courier_to_restaurant_km": "Courier-to-restaurant distance",
    "courier_experience_months": "Courier experience",
    "courier_rating": "Courier rating",
    "historical_prep_prior_min": "Historical prep prior",
    "historical_delivery_prior_min": "Historical delivery prior",
    "cuisine_group": "Cuisine group",
    "courier_id": "Courier profile",
}


def map_transformed_to_raw(name: str) -> str:
    if name.startswith("num__"):
        return name[5:]
    if name.startswith("cat__"):
        rest = name[5:]
        for col in ONEHOT_FEATURES:
            if rest.startswith(col + "_"):
                return col
        return rest
    return name


def build_background_and_global_shap(processed_dir: Path, models_dir: Path, bg_size: int = 40, eval_size: int = 50, seed: int = 42) -> dict[str, Any]:
    train_df = pd.read_csv(processed_dir / "train.csv")
    test_df = pd.read_csv(processed_dir / "test.csv")
    bundle = joblib.load(models_dir / "preprocessor_bundle.joblib")
    model = keras.models.load_model(models_dir / "eta_dnn.keras", custom_objects={"multi_quantile_loss": multi_quantile_loss})

    rng = np.random.default_rng(seed)
    bg_df = train_df.iloc[rng.choice(len(train_df), size=min(bg_size, len(train_df)), replace=False)].reset_index(drop=True)
    bg_in = prepare_dnn_inputs(bg_df, bundle)
    bg_mat = np.hstack([
        bg_in["tabular_features"],
        bg_in["cuisine_group"].astype(np.float32),
        bg_in["weather_code_group"].astype(np.float32),
        bg_in["courier_id"].astype(np.float32),
    ])
    np.save(models_dir / "shap_background.npy", bg_mat)

    n_tab = len(bundle["feature_names_transformed"])
    feat_names = list(bundle["feature_names_transformed"]) + EMBEDDING_FEATURES

    def predict_p50(mat: np.ndarray) -> np.ndarray:
        preds = model.predict(
            {
                "tabular_features": mat[:, :n_tab].astype(np.float32),
                "cuisine_group": np.round(mat[:, n_tab:n_tab + 1]).astype(np.int32),
                "weather_code_group": np.round(mat[:, n_tab + 1:n_tab + 2]).astype(np.int32),
                "courier_id": np.round(mat[:, n_tab + 2:n_tab + 3]).astype(np.int32),
            },
            batch_size=128,
            verbose=0,
        )
        return np.sort(preds, axis=1)[:, 1]

    ev_df = test_df.iloc[rng.choice(len(test_df), size=min(eval_size, len(test_df)), replace=False)].reset_index(drop=True)
    ev_in = prepare_dnn_inputs(ev_df, bundle)
    ev_mat = np.hstack([
        ev_in["tabular_features"],
        ev_in["cuisine_group"].astype(np.float32),
        ev_in["weather_code_group"].astype(np.float32),
        ev_in["courier_id"].astype(np.float32),
    ])

    explainer = shap.KernelExplainer(predict_p50, bg_mat)
    sv = explainer.shap_values(ev_mat, nsamples=80, silent=True)
    if isinstance(sv, list):
        sv = sv[0]

    grouped: dict[str, list[float]] = {}
    for j, fname in enumerate(feat_names):
        rk = map_transformed_to_raw(fname)
        grouped.setdefault(rk, []).append(float(np.mean(np.abs(sv[:, j]))))

    ranked = [
        {"feature": k, "label": RAW_FACTOR_LABELS.get(k, k), "mean_abs_shap_min": round(float(sum(v)), 3)}
        for k, v in grouped.items()
    ]
    ranked.sort(key=lambda x: x["mean_abs_shap_min"], reverse=True)

    payload = {
        "method": "SHAP KernelExplainer (cached 40-row training background)",
        "baseline_eta_min": round(float(explainer.expected_value), 2),
        "global_importance": ranked[:15],
    }
    with open(models_dir / "shap_global.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
    return payload
