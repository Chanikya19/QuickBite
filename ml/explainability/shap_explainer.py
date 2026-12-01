"""SHAP explainability for the QuickBite Quantile DNN."""

from __future__ import annotations

import json
import os
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

from pathlib import Path
import joblib
import keras
import numpy as np
import pandas as pd
import shap

from ml.preprocessing.clean_and_engineer import CATEGORICAL_FEATURES, NUMERIC_FEATURES
from ml.training.train_dnn import multi_quantile_loss  # noqa: F401


def _pretty_feature_name(raw_name: str) -> str:
    clean = raw_name.replace("num__", "").replace("cat__", "")
    mapping = {
        "remaining_distance_km": "Remaining Distance",
        "distance_km": "Route Distance",
        "base_prep_time_min": "Restaurant Prep Time",
        "kitchen_workload": "Kitchen Workload",
        "prep_remaining_ratio": "Prep Remaining Ratio",
        "effective_prep_load": "Effective Prep Load",
        "distance_traffic_interaction": "Distance x Traffic",
        "weather_distance_interaction": "Distance x Weather",
        "traffic_multiplier": "Traffic Congestion",
        "weather_severity": "Weather Severity",
        "driver_avg_speed_kmh": "Driver Speed",
        "driver_on_time_rate": "Driver On-Time Rate",
        "driver_efficiency_index": "Driver Efficiency",
        "driver_experience_months": "Driver Experience",
        "order_item_count": "Order Item Count",
        "order_complexity": "Order Complexity",
        "is_peak_hour": "Peak Hour",
        "is_weekend": "Weekend",
        "stage_progress": "Journey Progress",
    }
    return mapping.get(clean, clean.replace("_", " ").title())


def compute_global_shap(processed_dir: Path, models_dir: Path) -> dict:
    """Compute global SHAP importance using KernelExplainer on the DNN P50 output."""
    train_df = pd.read_csv(processed_dir / "train.csv")
    test_df = pd.read_csv(processed_dir / "test.csv")
    preprocessor = joblib.load(models_dir / "preprocessor.joblib")
    dnn_model = keras.models.load_model(
        models_dir / "eta_dnn.keras",
        custom_objects={"multi_quantile_loss": multi_quantile_loss},
    )

    bg_sample = train_df.sample(60, random_state=42)
    eval_sample = test_df.sample(120, random_state=42)

    x_bg = preprocessor.transform(bg_sample[NUMERIC_FEATURES + CATEGORICAL_FEATURES]).astype(np.float32)
    x_eval = preprocessor.transform(eval_sample[NUMERIC_FEATURES + CATEGORICAL_FEATURES]).astype(np.float32)

    mean_rest = int(round(train_df["restaurant_id"].median()))
    mean_drv = int(round(train_df["driver_id"].median()))

    def predict_p50(x_tab: np.ndarray) -> np.ndarray:
        n = x_tab.shape[0]
        preds = dnn_model.predict(
            {
                "tabular_features": x_tab.astype(np.float32),
                "restaurant_id": np.full((n, 1), mean_rest, dtype=np.int32),
                "driver_id": np.full((n, 1), mean_drv, dtype=np.int32),
            },
            batch_size=128,
            verbose=0,
        )
        return np.sort(preds, axis=-1)[:, 1]

    explainer = shap.KernelExplainer(predict_p50, x_bg)
    shap_values = explainer.shap_values(x_eval, nsamples=80, silent=True)
    shap_arr = np.asarray(shap_values)

    feature_names = list(preprocessor.get_feature_names_out())
    mean_abs = np.mean(np.abs(shap_arr), axis=0)

    ranked = sorted(
        [
            {
                "raw_feature": feat,
                "feature": _pretty_feature_name(feat),
                "mean_abs_shap_min": round(float(val), 3),
            }
            for feat, val in zip(feature_names, mean_abs)
        ],
        key=lambda item: item["mean_abs_shap_min"],
        reverse=True,
    )

    # Save lightweight SHAP background matrix for fast local explanations in FastAPI
    np.save(models_dir / "shap_background.npy", x_bg[:30])

    payload = {
        "method": "SHAP KernelExplainer (P50 Quantile Output)",
        "base_value_min": round(float(np.asarray(explainer.expected_value).item()), 2),
        "samples_evaluated": int(len(eval_sample)),
        "global_importance": ranked[:15],
    }
    with open(models_dir / "shap_global.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    return payload


if __name__ == "__main__":
    ml_root = Path(__file__).resolve().parents[1]
    res = compute_global_shap(ml_root / "data" / "processed", ml_root / "models")
    print(json.dumps(res["global_importance"][:8], indent=2))
