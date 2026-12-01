"""Runtime SHAP explainability and human-readable factor attribution."""

from __future__ import annotations

from typing import Any
import numpy as np
import shap

from backend.app.services.ml_service import ml_service
from ml.preprocessing.clean_and_engineer import CATEGORICAL_FEATURES, NUMERIC_FEATURES


def _group_for_feature(raw_name: str) -> str:
    clean = raw_name.replace("num__", "").replace("cat__", "")
    if "traffic" in clean or "congestion" in clean or "average_speed" in clean or "incident" in clean:
        if "distance" not in clean:
            return "Traffic conditions"
    if "weather" in clean or clean in ("temperature_c", "rainfall_mm", "humidity", "wind_speed_kmh"):
        if "distance" not in clean:
            return "Weather conditions"
    if clean in ("base_prep_time_min", "kitchen_workload", "prep_remaining_ratio", "effective_prep_load"):
        return "Restaurant preparation"
    if (
        clean
        in (
            "distance_km",
            "route_distance_km",
            "remaining_distance_km",
            "travel_time_min",
            "freeflow_travel_time_min",
            "remaining_route_ratio",
            "remaining_travel_time_est",
            "distance_traffic_interaction",
            "weather_distance_interaction",
        )
    ):
        return "Route distance"
    if "driver" in clean:
        return "Driver performance"
    return "Order & peak timing"


def explain_instance(payload: dict[str, Any]) -> dict[str, Any]:
    """Compute local SHAP attributions for a single delivery feature payload."""
    ml_service.ensure_loaded()
    assert ml_service.dnn_model is not None and ml_service.preprocessor is not None

    df = ml_service.build_feature_frame(payload)
    x_tab = ml_service.preprocessor.transform(df[NUMERIC_FEATURES + CATEGORICAL_FEATURES]).astype(
        np.float32
    )
    rest_id = int(np.clip(df["restaurant_id"].iloc[0], 0, 20))
    drv_id = int(np.clip(df["driver_id"].iloc[0], 0, 30))

    bg = ml_service.shap_background
    if bg is None or len(bg) == 0:
        bg = np.repeat(x_tab, 10, axis=0)

    def predict_p50_batch(arr: np.ndarray) -> np.ndarray:
        n = arr.shape[0]
        preds = ml_service.dnn_model(
            {
                "tabular_features": arr.astype(np.float32),
                "restaurant_id": np.full((n, 1), rest_id, dtype=np.int32),
                "driver_id": np.full((n, 1), drv_id, dtype=np.int32),
            },
            training=False,
        ).numpy()
        return np.sort(preds, axis=-1)[:, 1]

    explainer = shap.KernelExplainer(predict_p50_batch, bg[:20])
    shap_vals = explainer.shap_values(x_tab, nsamples=64, silent=True)
    shap_vec = np.asarray(shap_vals).reshape(-1)

    base_val = float(np.asarray(explainer.expected_value).item())
    pred_p50 = float(predict_p50_batch(x_tab)[0])

    feature_names = list(ml_service.preprocessor.get_feature_names_out())

    grouped: dict[str, float] = {
        "Traffic conditions": 0.0,
        "Weather conditions": 0.0,
        "Restaurant preparation": 0.0,
        "Route distance": 0.0,
        "Driver performance": 0.0,
        "Order & peak timing": 0.0,
    }
    for fname, sval in zip(feature_names, shap_vec):
        grp = _group_for_feature(fname)
        grouped[grp] = grouped.get(grp, 0.0) + float(sval)

    contributions = [
        {
            "factor": grp,
            "impact_min": round(val, 2),
            "direction": "delay" if val > 0.15 else ("faster" if val < -0.15 else "neutral"),
        }
        for grp, val in sorted(grouped.items(), key=lambda kv: abs(kv[1]), reverse=True)
    ]

    top = contributions[0]
    direction_txt = "added" if top["impact_min"] >= 0 else "saved"
    summary = (
        f"Baseline expected ETA is {base_val:.1f} min. {top['factor']} {direction_txt} "
        f"{abs(top['impact_min']):.1f} min relative to average conditions, yielding {pred_p50:.1f} min."
    )

    return {
        "predicted_p50_min": round(pred_p50, 1),
        "base_value_min": round(base_val, 1),
        "method": "SHAP KernelExplainer (Runtime DNN P50)",
        "contributions": contributions,
        "summary": summary,
    }
