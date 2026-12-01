"""Evaluate trained DNN and baseline models on the held-out test split."""

from __future__ import annotations

import json
import os
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

from pathlib import Path
import joblib
import keras
import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, mean_absolute_percentage_error, r2_score, root_mean_squared_error

from ml.preprocessing.clean_and_engineer import (
    CATEGORICAL_FEATURES,
    NUMERIC_FEATURES,
    TARGET_COL,
)
from ml.training.train_dnn import _to_model_inputs, multi_quantile_loss  # noqa: F401


def _compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    return {
        "mae": round(float(mean_absolute_error(y_true, y_pred)), 3),
        "rmse": round(float(root_mean_squared_error(y_true, y_pred)), 3),
        "r2": round(float(r2_score(y_true, y_pred)), 4),
        "mape_pct": round(float(mean_absolute_percentage_error(y_true, y_pred) * 100.0), 2),
    }


def evaluate_all_models(processed_dir: Path, models_dir: Path) -> dict:
    """Run held-out test evaluation for DNN and all baseline models."""
    test_df = pd.read_csv(processed_dir / "test.csv")
    preprocessor = joblib.load(models_dir / "preprocessor.joblib")
    baselines = joblib.load(models_dir / "baselines.joblib")
    dnn_model = keras.models.load_model(
        models_dir / "eta_dnn.keras",
        custom_objects={"multi_quantile_loss": multi_quantile_loss},
    )

    y_test = test_df[TARGET_COL].to_numpy()
    x_test_tab = preprocessor.transform(test_df[NUMERIC_FEATURES + CATEGORICAL_FEATURES])
    x_test_dnn = _to_model_inputs(test_df, preprocessor)

    dnn_quantiles = np.sort(dnn_model.predict(x_test_dnn, batch_size=256, verbose=0), axis=-1)
    p10 = dnn_quantiles[:, 0]
    p50 = dnn_quantiles[:, 1]
    p90 = dnn_quantiles[:, 2]

    coverage_p10_p90 = float(np.mean((y_test >= p10) & (y_test <= p90)) * 100.0)
    mean_interval_width = float(np.mean(p90 - p10))

    comparison = []
    for name, mdl in baselines.items():
        preds = mdl.predict(x_test_tab)
        comparison.append({"model": name, **_compute_metrics(y_test, preds)})

    dnn_metrics = _compute_metrics(y_test, p50)
    comparison.append({"model": "QuickBite DNN (P50)", **dnn_metrics})

    # Residual histogram and actual vs predicted sample (200 random test points)
    residuals = y_test - p50
    hist_counts, bin_edges = np.histogram(residuals, bins=16, range=(-12, 12))
    residual_bins = [
        {
            "bin_label": f"{bin_edges[i]:.1f} to {bin_edges[i+1]:.1f}",
            "midpoint": round(float((bin_edges[i] + bin_edges[i + 1]) / 2), 2),
            "count": int(hist_counts[i]),
        }
        for i in range(len(hist_counts))
    ]

    rng = np.random.default_rng(42)
    sample_idx = rng.choice(len(y_test), size=min(180, len(y_test)), replace=False)
    scatter_samples = [
        {
            "actual": round(float(y_test[i]), 2),
            "predicted": round(float(p50[i]), 2),
            "p10": round(float(p10[i]), 2),
            "p90": round(float(p90[i]), 2),
            "residual": round(float(residuals[i]), 2),
            "traffic": str(test_df.iloc[i]["traffic_level"]),
            "weather": str(test_df.iloc[i]["weather_condition"]),
        }
        for i in sample_idx
    ]

    payload = {
        "test_samples": int(len(y_test)),
        "dnn_metrics": dnn_metrics,
        "prediction_interval": {
            "target_coverage_pct": 80.0,
            "observed_coverage_pct": round(coverage_p10_p90, 2),
            "mean_width_min": round(mean_interval_width, 2),
        },
        "model_comparison": comparison,
        "residual_distribution": residual_bins,
        "actual_vs_predicted": scatter_samples,
    }

    with open(models_dir / "metrics.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    return payload


if __name__ == "__main__":
    ml_root = Path(__file__).resolve().parents[1]
    res = evaluate_all_models(ml_root / "data" / "processed", ml_root / "models")
    print(json.dumps({"dnn_metrics": res["dnn_metrics"], "interval": res["prediction_interval"]}, indent=2))
