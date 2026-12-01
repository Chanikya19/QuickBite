"""Prediction service facade wrapping MLService with stage-aware ETA bounds and freshness metadata."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from backend.app.services.ml_service import ml_service


def predict_stage_aware_eta(
    features: dict[str, Any],
    stage_index: int = 0,
    data_freshness: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Run DNN inference and enforce non-negative, stage-consistent remaining ETA bounds."""
    raw = ml_service.predict(features)
    p10 = raw["p10_min"]
    p50 = raw["p50_min"]
    p90 = raw["p90_min"]

    # Stage-aware clamping so arriving/delivered stages never show stale high ETAs
    if stage_index >= 7:
        p10, p50, p90 = 0.0, 0.0, 0.0
    elif stage_index == 6:  # Arriving
        p50 = min(p50, 5.0)
        p10 = max(1.0, min(p10, p50 - 1.0))
        p90 = max(p50 + 1.5, min(p90, 8.0))
    else:
        p10 = max(2.0, p10)
        p50 = max(p10 + 0.5, p50)
        p90 = max(p50 + 1.0, p90)

    return {
        "p10_min": round(p10, 1),
        "p50_min": round(p50, 1),
        "p90_min": round(p90, 1),
        "uncertainty_width_min": round(p90 - p10, 1),
        "model_version": raw["model_version"],
        "latency_ms": raw["latency_ms"],
        "prediction_timestamp": datetime.now(timezone.utc).isoformat(),
        "data_freshness": data_freshness or {},
        "engineered_features": raw["engineered_features"],
    }
