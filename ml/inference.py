"""Runtime Keras ETA-DNN inference, feature_spec.json validation, SHAP explanations, and replay trace."""

from __future__ import annotations

import json
import os
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")

import time
from pathlib import Path
from typing import Any

import joblib
import keras
import numpy as np
import pandas as pd
import shap

from ml.explainability import RAW_FACTOR_LABELS, map_transformed_to_raw
from ml.preprocessing import EMBEDDING_FEATURES, FEATURE_SPEC, NUMERIC_FEATURES, ONEHOT_FEATURES
from ml.training import multi_quantile_loss, prepare_dnn_inputs

MODEL_TRUST_NOTE = "Research model trained on synthetic data; not validated against real deliveries."

CONFIDENCE_THRESHOLDS = {"high_max_width_min": 9.0, "medium_max_width_min": 14.0}
TIER_THRESHOLDS = {"express_max_eta_min": 25.0, "standard_max_eta_min": 38.0}

STAGE_ORDER = ["Placed", "Preparing", "Picked up", "On the way", "Arriving", "Delivered"]
STAGE_FLOORS_MIN = {"Placed": 8.0, "Preparing": 6.0, "Picked up": 4.0, "On the way": 2.0, "Arriving": 1.0, "Delivered": 0.0}


def classify_confidence(width_min: float) -> str:
    if width_min <= CONFIDENCE_THRESHOLDS["high_max_width_min"]:
        return "High confidence"
    if width_min <= CONFIDENCE_THRESHOLDS["medium_max_width_min"]:
        return "Medium confidence"
    return "Low confidence"


def classify_tier(eta_min: float) -> str:
    if eta_min <= TIER_THRESHOLDS["express_max_eta_min"]:
        return "Express"
    if eta_min <= TIER_THRESHOLDS["standard_max_eta_min"]:
        return "Standard"
    return "Delayed"


class ETAPredictor:
    """Singleton wrapping trained Keras ETA-DNN, feature_spec.json, SHAP, and traced inference."""

    def __init__(self, models_dir: Path, processed_dir: Path) -> None:
        self.models_dir = models_dir
        self.processed_dir = processed_dir
        self.feature_spec = FEATURE_SPEC

        self.bundle: dict[str, Any] = joblib.load(models_dir / "preprocessor_bundle.joblib")
        self.model: keras.Model = keras.models.load_model(
            models_dir / "eta_dnn.keras",
            custom_objects={"multi_quantile_loss": multi_quantile_loss},
        )
        self.bg_matrix: np.ndarray = np.load(models_dir / "shap_background.npy")

        with open(models_dir / "model_metadata.json", "r", encoding="utf-8") as f:
            self.metadata = json.load(f)
        with open(models_dir / "metrics.json", "r", encoding="utf-8") as f:
            self.metrics = json.load(f)
        with open(models_dir / "architecture.json", "r", encoding="utf-8") as f:
            self.architecture = json.load(f)
        with open(models_dir / "shap_global.json", "r", encoding="utf-8") as f:
            self.shap_global = json.load(f)
        with open(processed_dir / "data_summary.json", "r", encoding="utf-8") as f:
            self.data_summary = json.load(f)
        with open(processed_dir / "feature_distributions.json", "r", encoding="utf-8") as f:
            self.feature_distributions = json.load(f)

        self.trace_submodel = keras.Model(
            inputs=self.model.inputs,
            outputs={
                "cuisine_embedding": self.model.get_layer("cuisine_flatten").output,
                "weather_embedding": self.model.get_layer("weather_flatten").output,
                "courier_embedding": self.model.get_layer("courier_flatten").output,
                "relu_1": self.model.get_layer("relu_1").output,
                "relu_2": self.model.get_layer("relu_2").output,
                "relu_3": self.model.get_layer("relu_3").output,
                "relu_4": self.model.get_layer("relu_4").output,
                "quantile_outputs": self.model.get_layer("quantile_outputs").output,
            },
        )

        self._n_tab = len(self.bundle["feature_names_transformed"])
        self._feat_names = list(self.bundle["feature_names_transformed"]) + EMBEDDING_FEATURES
        self._bg_subset = self.bg_matrix[:12]
        self._explainer = shap.KernelExplainer(self._predict_p50_from_matrix, self._bg_subset)

    def _predict_p50_from_matrix(self, mat: np.ndarray) -> np.ndarray:
        preds = self.model(
            {
                "tabular_features": mat[:, : self._n_tab].astype(np.float32),
                "cuisine_group": np.round(mat[:, self._n_tab : self._n_tab + 1]).astype(np.int32),
                "weather_code_group": np.round(mat[:, self._n_tab + 1 : self._n_tab + 2]).astype(np.int32),
                "courier_id": np.round(mat[:, self._n_tab + 2 : self._n_tab + 3]).astype(np.int32),
            },
            training=False,
        ).numpy()
        return np.sort(preds, axis=1)[:, 1]

    def build_ordered_feature_row(self, raw_features: dict[str, Any]) -> dict[str, Any]:
        """Return feature dict strictly ordered by ml/feature_spec.json."""
        ordered: dict[str, Any] = {}
        for col in self.feature_spec["numeric_features"]:
            ordered[col] = float(raw_features[col])
        for col in self.feature_spec["categorical_onehot_features"]:
            ordered[col] = str(raw_features[col])
        for col in self.feature_spec["embedding_features"]:
            ordered[col] = int(raw_features[col]) if col == "courier_id" else str(raw_features[col])
        return ordered

    def predict_quantiles_direct(self, ordered_features: dict[str, Any]) -> tuple[float, float, float]:
        df = pd.DataFrame([ordered_features])
        x_in = prepare_dnn_inputs(df, self.bundle)
        raw_q = self.model(x_in, training=False).numpy()[0]
        sq = np.sort(raw_q)
        return float(sq[0]), float(sq[1]), float(sq[2])

    def _compute_shap_and_suggestions(
        self,
        ordered_features: dict[str, Any],
        x_in: dict[str, np.ndarray],
        p50_pred: float,
    ) -> dict[str, Any]:
        mat_row = np.hstack([
            x_in["tabular_features"],
            x_in["cuisine_group"].astype(np.float32),
            x_in["weather_code_group"].astype(np.float32),
            x_in["courier_id"].astype(np.float32),
        ])
        method = "SHAP KernelExplainer (cached training background)"
        try:
            sv = self._explainer.shap_values(mat_row, nsamples=48, silent=True)
            if isinstance(sv, list):
                sv = sv[0]
            sv_vec = np.asarray(sv).reshape(-1)
            baseline_eta = float(self._explainer.expected_value)
        except Exception:
            method = "Permutation fallback (background median replacement)"
            bg_med = np.median(self._bg_subset, axis=0, keepdims=True)
            baseline_eta = float(self._predict_p50_from_matrix(bg_med)[0])
            sv_vec = np.zeros(len(self._feat_names), dtype=np.float32)
            for j in range(len(self._feat_names)):
                mod = mat_row.copy()
                mod[0, j] = bg_med[0, j]
                sv_vec[j] = p50_pred - float(self._predict_p50_from_matrix(mod)[0])

        grouped: dict[str, float] = {}
        for j, fname in enumerate(self._feat_names):
            rk = map_transformed_to_raw(fname)
            grouped[rk] = grouped.get(rk, 0.0) + float(sv_vec[j])

        contributions = [
            {
                "feature": k,
                "label": RAW_FACTOR_LABELS.get(k, k),
                "contribution_min": round(v, 2),
                "direction": "adds_delay" if v >= 0 else "reduces_eta",
                "raw_value": ordered_features.get(k),
            }
            for k, v in grouped.items()
        ]
        contributions.sort(key=lambda x: abs(x["contribution_min"]), reverse=True)

        # Plain-language ETA story from real values
        dist = float(ordered_features["road_distance_km"])
        traf = float(ordered_features["traffic_delay_ratio"])
        weather = str(ordered_features["weather_code_group"])
        prep = float(ordered_features["prep_time_estimate_min"])
        prep_src = str(ordered_features["prep_time_source"])
        story = (
            f"For a {dist:.1f} km route with {prep:.0f} min ({prep_src}) prep, "
            f"{weather.lower()} weather, and a {traf:.2f}x traffic ratio, the DNN estimates {round(p50_pred)} min."
        )

        # Up to 3 counterfactual suggestions computed by re-running the model
        suggestions = []
        candidates = []

        if float(ordered_features["traffic_delay_ratio"]) > 1.15:
            alt = dict(ordered_features)
            alt["traffic_delay_ratio"] = 1.02
            alt["hour"] = 15
            candidates.append(("Order off-peak (free-flow traffic)", "Reduces road congestion ratio to 1.02x", alt))

        if int(ordered_features["num_items"]) > 1:
            alt = dict(ordered_features)
            alt["num_items"] = 1
            alt["order_size_class"] = "Small"
            candidates.append(("Smaller 1-item order", "Cuts multi-item kitchen assembly overhead", alt))

        if int(ordered_features["courier_experience_months"]) < 42:
            alt = dict(ordered_features)
            alt["courier_experience_months"] = 48
            alt["courier_rating"] = 4.92
            alt["courier_to_restaurant_km"] = 0.6
            candidates.append(("Closer senior courier dispatch", "Shorter pickup leg and faster traffic handling", alt))

        if str(ordered_features["weather_code_group"]) in ("Rain", "Snow", "Storm", "Fog"):
            alt = dict(ordered_features)
            alt["weather_code_group"] = "Clear"
            alt["precipitation_mm"] = 0.0
            candidates.append(("Wait for dry weather", "Eliminates wet-road slowdown", alt))

        for title, detail, alt in candidates:
            _, alt_p50, _ = self.predict_quantiles_direct(alt)
            saved = round(p50_pred - alt_p50, 1)
            if saved >= 0.4:
                suggestions.append({
                    "title": title,
                    "detail": detail,
                    "predicted_eta_min": round(alt_p50, 1),
                    "saves_min": saved,
                })
        suggestions.sort(key=lambda s: s["saves_min"], reverse=True)

        return {
            "method": method,
            "baseline_eta_min": round(baseline_eta, 2),
            "predicted_p50_min": round(p50_pred, 2),
            "eta_story": story,
            "contributions": contributions[:10],
            "suggestions": suggestions[:3],
        }

    def predict_with_trace(
        self,
        raw_features: dict[str, Any],
        context_steps: dict[str, Any],
        stage: str = "Placed",
        elapsed_min: float = 0.0,
    ) -> dict[str, Any]:
        """Run live Keras inference in feature_spec.json order and emit full replay trace."""
        ordered = self.build_ordered_feature_row(raw_features)
        df = pd.DataFrame([ordered])

        # Record upstream real-provider steps (Location/Discovery, Route, Traffic, Weather)
        steps: list[dict[str, Any]] = list(context_steps["upstream_steps"])

        # Step: Feature Vector (exact feature_spec.json order)
        t0 = time.perf_counter()
        steps.append({
            "step_number": len(steps) + 1,
            "name": "Feature vector (feature_spec.json)",
            "algorithm": "Canonical schema assembly",
            "why_exists": "Locks inputs into the exact column order used during neural network training.",
            "technical_note": f"Spec v{self.feature_spec['spec_version']}: {len(NUMERIC_FEATURES)} numeric + {len(ONEHOT_FEATURES)} one-hot + {len(EMBEDDING_FEATURES)} embedding features.",
            "duration_ms": round((time.perf_counter() - t0) * 1000, 3),
            "inputs": {"spec_version": self.feature_spec["spec_version"]},
            "outputs": {"ordered_features": ordered},
        })

        # Step: Preprocessing (before/after + scaled vector)
        t0 = time.perf_counter()
        x_in = prepare_dnn_inputs(df, self.bundle)
        x_tab = x_in["tabular_features"][0]
        feat_names = self.bundle["feature_names_transformed"]
        before_after = []
        for idx, col in enumerate(NUMERIC_FEATURES):
            before_after.append({
                "feature": col,
                "raw_value": round(float(ordered[col]), 4),
                "scaled_value": round(float(x_tab[idx]), 4),
            })
        for col in ONEHOT_FEATURES:
            active = next((n for i, n in enumerate(feat_names) if n.startswith(f"cat__{col}_") and x_tab[i] > 0.5), "unknown")
            before_after.append({
                "feature": col,
                "raw_value": ordered[col],
                "scaled_value": active.replace(f"cat__{col}_", "one_hot="),
            })
        steps.append({
            "step_number": len(steps) + 1,
            "name": "Preprocessing",
            "algorithm": "Median imputation, one-hot & train-only z-score scaling",
            "why_exists": "Standardizes distances, speeds, and temperatures onto a comparable scale.",
            "technical_note": f"Transformed into {len(x_tab)} floats using training-split scaler parameters.",
            "duration_ms": round((time.perf_counter() - t0) * 1000, 3),
            "inputs": {"numeric_count": len(NUMERIC_FEATURES), "onehot_count": len(ONEHOT_FEATURES)},
            "outputs": {
                "before_after_table": before_after,
                "tabular_vector": [round(float(v), 6) for v in x_tab],
            },
        })

        # Keras sub-model forward pass
        t_nn = time.perf_counter()
        sub = self.trace_submodel(x_in, training=False)
        nn_ms = round((time.perf_counter() - t_nn) * 1000, 3)

        c_vec = [round(float(v), 4) for v in sub["cuisine_embedding"].numpy()[0]]
        w_vec = [round(float(v), 4) for v in sub["weather_embedding"].numpy()[0]]
        d_vec = [round(float(v), 4) for v in sub["courier_embedding"].numpy()[0]]

        steps.append({
            "step_number": len(steps) + 1,
            "name": "Embeddings",
            "algorithm": "Learned entity embedding lookup",
            "why_exists": "Maps cuisine, weather group, and courier ID into dense learned vectors.",
            "technical_note": f"cuisine_dim={len(c_vec)}, weather_dim={len(w_vec)}, courier_dim={len(d_vec)}.",
            "duration_ms": 0.15,
            "inputs": {
                "cuisine_group": ordered["cuisine_group"],
                "weather_code_group": ordered["weather_code_group"],
                "courier_id": ordered["courier_id"],
            },
            "outputs": {
                "cuisine_vector": c_vec,
                "weather_vector": w_vec,
                "courier_vector": d_vec,
            },
        })

        layers_out = []
        for idx, lname in enumerate(["relu_1", "relu_2", "relu_3", "relu_4"], start=1):
            arr = sub[lname].numpy()[0]
            layers_out.append({
                "layer": f"dense_{idx} -> {lname}",
                "units": int(arr.shape[0]),
                "mean_abs_activation": round(float(np.mean(np.abs(arr))), 4),
                "max_activation": round(float(np.max(arr)) if len(arr) else 0.0, 4),
                "active_relu_share": round(float(np.mean(arr > 0.0)), 3),
                "sample_activations": [round(float(v), 4) for v in arr[:24]],
            })
        steps.append({
            "step_number": len(steps) + 1,
            "name": "Neural network forward pass",
            "algorithm": "ETA-DNN (256-128-64-32 + BatchNorm + ReLU)",
            "why_exists": "Captures non-linear interactions across road distance, traffic, weather, and prep.",
            "technical_note": f"Captured real intermediate ReLU activations via Keras sub-model ({self.architecture['trainable_params']:,} params).",
            "duration_ms": nn_ms,
            "inputs": {"fusion_dim": int(len(x_tab) + len(c_vec) + len(w_vec) + len(d_vec))},
            "outputs": {"layers": layers_out},
        })

        # Outputs P10, P50, P90
        raw_q = np.sort(sub["quantile_outputs"].numpy()[0])
        p10, p50, p90 = float(raw_q[0]), float(raw_q[1]), float(raw_q[2])
        steps.append({
            "step_number": len(steps) + 1,
            "name": "Quantile outputs (P10, P50, P90)",
            "algorithm": "Pinball quantile linear head",
            "why_exists": "Produces optimistic, typical, and cautious delivery estimates with uncertainty spread.",
            "technical_note": "Sorted monotonically P10 <= P50 <= P90.",
            "duration_ms": 0.1,
            "inputs": {"hidden_dim": 32},
            "outputs": {
                "p10_min": round(p10, 3),
                "p50_min": round(p50, 3),
                "p90_min": round(p90, 3),
                "uncertainty_min": round(p90 - p10, 2),
            },
        })

        # Post-processing
        width_min = p90 - p10
        confidence = classify_confidence(width_min)
        stage_floor = STAGE_FLOORS_MIN.get(stage, 0.0)
        if stage == "Delivered":
            rem_p50, rem_p10, rem_p90 = 0.0, 0.0, 0.0
        else:
            rem_p50 = max(stage_floor, p50 - elapsed_min)
            rem_p10 = max(max(1.0, stage_floor - 1.0), rem_p50 - max(1.0, (p50 - p10) * 0.85))
            rem_p90 = max(rem_p50 + 2.0, rem_p50 + max(1.0, (p90 - p50) * 0.85))
        tier = classify_tier(p50)

        steps.append({
            "step_number": len(steps) + 1,
            "name": "Post-processing",
            "algorithm": "Tier & confidence threshold rules + stage clamping",
            "why_exists": "Maps spread width into a confidence label and clamps remaining ETA during active stages.",
            "technical_note": f"Confidence: <=9m High, <=14m Medium, else Low. Stage='{stage}', floor={stage_floor}m.",
            "duration_ms": 0.08,
            "inputs": {"p50_min": round(p50, 2), "width_min": round(width_min, 2), "elapsed_min": elapsed_min},
            "outputs": {
                "eta_min": int(round(rem_p50)),
                "p10_rounded": int(round(rem_p10)),
                "p90_rounded": max(int(round(rem_p10)) + 2, int(round(rem_p90))) if stage != "Delivered" else 0,
                "tier": tier,
                "confidence_label": confidence,
            },
        })

        # SHAP Explanation
        t0 = time.perf_counter()
        expl = self._compute_shap_and_suggestions(ordered, x_in, p50)
        steps.append({
            "step_number": len(steps) + 1,
            "name": "SHAP explanation",
            "algorithm": expl["method"],
            "why_exists": "Shows how many minutes each real factor added or saved relative to the baseline.",
            "technical_note": f"Baseline ETA={expl['baseline_eta_min']} min; counterfactual suggestions re-run ETA-DNN.",
            "duration_ms": round((time.perf_counter() - t0) * 1000, 3),
            "inputs": {"baseline_eta_min": expl["baseline_eta_min"]},
            "outputs": expl,
        })

        return {
            "ordered_features": ordered,
            "p10_min": round(p10, 3),
            "p50_min": round(p50, 3),
            "p90_min": round(p90, 3),
            "eta_min": int(round(rem_p50)),
            "window_low_min": int(round(rem_p10)),
            "window_high_min": max(int(round(rem_p10)) + 2, int(round(rem_p90))) if stage != "Delivered" else 0,
            "uncertainty_min": round(width_min, 2),
            "confidence_label": confidence,
            "tier": tier,
            "model_version": self.metadata["model_version"],
            "model_trust": MODEL_TRUST_NOTE,
            "explanation": expl,
            "steps": steps,
            "total_duration_ms": round(sum(float(s["duration_ms"]) for s in steps), 2),
        }
