"""Held-out test evaluation, quality gate (DNN beats baselines on MAE and R2), and model_metadata.json."""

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
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

from ml.preprocessing import TARGET_COL
from ml.simulator import WEATHER_GROUPS
from ml.training import multi_quantile_loss, prepare_dnn_inputs


def _metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))
    r2 = float(r2_score(y_true, y_pred))
    mape = float(np.mean(np.abs((y_true - y_pred) / np.maximum(1.0, y_true))) * 100.0)
    return {"mae": round(mae, 4), "rmse": round(rmse, 4), "r2": round(r2, 4), "mape": round(mape, 2)}


def evaluate_all_models(processed_dir: Path, models_dir: Path) -> dict[str, Any]:
    test_df = pd.read_csv(processed_dir / "test.csv")
    bundle = joblib.load(models_dir / "preprocessor_bundle.joblib")
    baselines = joblib.load(models_dir / "baselines.joblib")
    dnn_model = keras.models.load_model(models_dir / "eta_dnn.keras", custom_objects={"multi_quantile_loss": multi_quantile_loss})
    with open(models_dir / "training_history.json", "r", encoding="utf-8") as f:
        training_history = json.load(f)
    with open(models_dir / "architecture.json", "r", encoding="utf-8") as f:
        architecture = json.load(f)
    with open(processed_dir / "data_summary.json", "r", encoding="utf-8") as f:
        data_summary = json.load(f)

    x_test = prepare_dnn_inputs(test_df, bundle)
    y_test = test_df[TARGET_COL].to_numpy(dtype=np.float32)
    x_test_base = np.hstack([x_test["tabular_features"], x_test["cuisine_group"], x_test["weather_code_group"], x_test["courier_id"]])

    sorted_q = np.sort(dnn_model.predict(x_test, batch_size=256, verbose=0), axis=1)
    p10, p50, p90 = sorted_q[:, 0], sorted_q[:, 1], sorted_q[:, 2]

    dnn_metrics = _metrics(y_test, p50)
    in_int = (y_test >= p10) & (y_test <= p90)
    coverage = float(np.mean(in_int) * 100.0)
    mean_width = float(np.mean(p90 - p10))

    benchmarks = [{"model": "ETA-DNN (P50)", "is_dnn": True, **dnn_metrics}]
    base_maes, base_r2s = [], []
    for name, reg in baselines.items():
        m = _metrics(y_test, reg.predict(x_test_base))
        benchmarks.append({"model": name, "is_dnn": False, **m})
        base_maes.append(m["mae"])
        base_r2s.append(m["r2"])

    quality_gate = {
        "passed": bool(dnn_metrics["mae"] < min(base_maes) and dnn_metrics["r2"] > max(base_r2s)),
        "dnn_mae": dnn_metrics["mae"],
        "best_baseline_mae": min(base_maes),
        "dnn_r2": dnn_metrics["r2"],
        "best_baseline_r2": max(base_r2s),
    }
    if not quality_gate["passed"]:
        raise RuntimeError(f"Quality gate failed: {quality_gate}")

    eval_df = test_df.copy()
    eval_df["pred_p10"] = p10
    eval_df["pred_p50"] = p50
    eval_df["pred_p90"] = p90
    eval_df["abs_err"] = np.abs(eval_df[TARGET_COL] - eval_df["pred_p50"])
    eval_df["err"] = eval_df["pred_p50"] - eval_df[TARGET_COL]
    eval_df["covered"] = in_int.astype(float)

    # Breakdown by traffic bucket, weather, and hour
    eval_df["traffic_bucket"] = pd.cut(eval_df["traffic_delay_ratio"], bins=[0.0, 1.15, 1.38, 1.65, 5.0], labels=["Low", "Moderate", "High", "Severe"])
    by_traffic = []
    for lbl in ["Low", "Moderate", "High", "Severe"]:
        sub = eval_df[eval_df["traffic_bucket"] == lbl]
        if len(sub) > 0:
            by_traffic.append({"traffic_level": lbl, "count": int(len(sub)), "mae": round(float(sub["abs_err"].mean()), 3), "coverage_pct": round(float(sub["covered"].mean() * 100.0), 1)})

    by_weather = []
    for w in WEATHER_GROUPS:
        sub = eval_df[eval_df["weather_code_group"] == w]
        if len(sub) > 0:
            by_weather.append({"weather_condition": w, "count": int(len(sub)), "mae": round(float(sub["abs_err"].mean()), 3), "coverage_pct": round(float(sub["covered"].mean() * 100.0), 1)})

    by_hour = [
        {"hour": int(h), "count": int(len(sub)), "mae": round(float(sub["abs_err"].mean()), 3)}
        for h, sub in eval_df.groupby("hour")
    ]
    by_hour.sort(key=lambda x: x["hour"])

    rng = np.random.default_rng(42)
    s_idx = rng.choice(len(eval_df), size=min(120, len(eval_df)), replace=False)
    scatter_sample = [
        {
            "actual": round(float(eval_df.iloc[i][TARGET_COL]), 2),
            "predicted": round(float(eval_df.iloc[i]["pred_p50"]), 2),
            "residual": round(float(eval_df.iloc[i]["err"]), 2),
        }
        for i in s_idx
    ]
    h_counts, h_edges = np.histogram(eval_df["err"].to_numpy(), bins=15, range=(-15.0, 15.0))
    residual_histogram = [
        {"bin": f"{h_edges[i]:.0f} to {h_edges[i+1]:.0f}", "midpoint": round(float((h_edges[i] + h_edges[i+1]) / 2.0), 1), "count": int(h_counts[i])}
        for i in range(len(h_counts))
    ]

    metrics_payload = {
        "data_source_label": data_summary["data_source_label"],
        "test_rows": int(len(test_df)),
        "dnn_metrics": dnn_metrics,
        "prediction_interval": {
            "target_coverage_pct": 80.0,
            "empirical_coverage_pct": round(coverage, 2),
            "mean_width_min": round(mean_width, 2),
        },
        "benchmarks": benchmarks,
        "quality_gate": quality_gate,
        "error_by_traffic": by_traffic,
        "error_by_weather": by_weather,
        "error_by_hour": by_hour,
        "scatter_sample": scatter_sample,
        "residual_histogram": residual_histogram,
    }
    with open(models_dir / "metrics.json", "w", encoding="utf-8") as f:
        json.dump(metrics_payload, f, indent=2)

    metadata = {
        "model_name": architecture["model_name"],
        "model_version": architecture["model_version"],
        "data_source_label": data_summary["data_source_label"],
        "model_trust": "Research model trained on synthetic data; not validated against real deliveries.",
        "architecture": architecture,
        "training_history": training_history,
        "feature_spec": bundle["feature_spec"],
        "feature_names_transformed": bundle["feature_names_transformed"],
        "dnn_metrics": dnn_metrics,
        "prediction_interval": metrics_payload["prediction_interval"],
        "benchmarks": benchmarks,
        "quality_gate": quality_gate,
        "split_sizes": data_summary["cleaning_log"]["split_sizes"],
    }
    with open(models_dir / "model_metadata.json", "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    return metrics_payload
