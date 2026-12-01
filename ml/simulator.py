"""Seeded delivery dataset simulator matching feature_spec.json with realistic non-linear physics and noise."""

from __future__ import annotations

from pathlib import Path
from typing import Any
import numpy as np
import pandas as pd

from ml.cuisine_classifier import CUISINE_GROUPS, CUISINE_PREP_PRIORS_MIN

SEED = 42
WEATHER_GROUPS = ["Clear", "Cloudy", "Fog", "Rain", "Snow", "Storm"]


def generate_synthetic_deliveries(
    output_path: Path,
    n_clean_target: int = 24000,
    seed: int = SEED,
) -> dict[str, Any]:
    """Generate 20,000+ simulated deliveries aligned to ml/feature_spec.json with injected defects."""
    rng = np.random.default_rng(seed)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    hour_probs = np.array([
        0.01, 0.008, 0.005, 0.005, 0.005, 0.007,
        0.012, 0.02, 0.03, 0.035, 0.045, 0.075,
        0.105, 0.095, 0.06, 0.04, 0.04, 0.055,
        0.095, 0.115, 0.09, 0.035, 0.015, 0.005,
    ])
    hour_probs /= hour_probs.sum()

    rows: list[dict[str, Any]] = []
    for idx in range(n_clean_target):
        hour = int(rng.choice(24, p=hour_probs))
        dow = int(rng.integers(0, 7))
        is_weekend = 1 if dow >= 5 else 0
        is_peak = 1 if (12 <= hour <= 14 or 18 <= hour <= 21) else 0

        cuisine = str(rng.choice(CUISINE_GROUPS))
        base_prior_prep = CUISINE_PREP_PRIORS_MIN[cuisine]
        prep_source = str(rng.choice(["verified", "assumed"], p=[0.42, 0.58]))
        prep_est = round(
            float(np.clip(base_prior_prep + (rng.normal(0, 2.2) if prep_source == "verified" else rng.normal(0, 0.8)), 5.0, 35.0)),
            2,
        )

        num_items = int(rng.choice([1, 2, 3, 4, 5, 6], p=[0.24, 0.34, 0.22, 0.12, 0.05, 0.03]))
        size_class = "Small" if num_items <= 2 else ("Medium" if num_items <= 4 else "Large")

        road_dist = round(float(np.clip(rng.lognormal(mean=1.1, sigma=0.52), 0.4, 18.0)), 2)
        base_speed_kmh = float(np.clip(rng.normal(31.0, 4.5), 18.0, 48.0))
        free_flow_min = round(float((road_dist / base_speed_kmh) * 60.0 + 1.5), 2)

        traffic_source = str(rng.choice(["live", "modelled"], p=[0.45, 0.55]))
        # Traffic delay ratio (e.g. 1.0 = free-flow, 1.85 = heavy congestion)
        peak_bump = 0.28 if is_peak else 0.05
        traffic_delay_ratio = round(
            float(np.clip(1.0 + peak_bump + rng.gamma(shape=1.6, scale=0.14), 1.0, 2.6)),
            3,
        )

        weather_group = str(rng.choice(WEATHER_GROUPS, p=[0.44, 0.24, 0.07, 0.17, 0.03, 0.05]))
        if weather_group == "Clear":
            temp_c = round(float(rng.normal(22.0, 6.0)), 1)
            precip = 0.0
            wind = round(float(np.clip(rng.normal(9.0, 4.0), 1.0, 25.0)), 1)
        elif weather_group == "Cloudy":
            temp_c = round(float(rng.normal(18.0, 5.5)), 1)
            precip = round(float(max(0.0, rng.normal(0.1, 0.2))), 1)
            wind = round(float(np.clip(rng.normal(12.0, 5.0), 2.0, 32.0)), 1)
        elif weather_group == "Fog":
            temp_c = round(float(rng.normal(11.0, 4.0)), 1)
            precip = round(float(max(0.0, rng.normal(0.2, 0.3))), 1)
            wind = round(float(np.clip(rng.normal(6.0, 3.0), 1.0, 18.0)), 1)
        elif weather_group == "Rain":
            temp_c = round(float(rng.normal(15.0, 4.0)), 1)
            precip = round(float(np.clip(rng.gamma(2.0, 2.5), 0.5, 18.0)), 1)
            wind = round(float(np.clip(rng.normal(18.0, 6.0), 4.0, 45.0)), 1)
        elif weather_group == "Snow":
            temp_c = round(float(rng.normal(-1.0, 2.5)), 1)
            precip = round(float(np.clip(rng.gamma(1.8, 1.8), 0.4, 12.0)), 1)
            wind = round(float(np.clip(rng.normal(16.0, 6.0), 3.0, 40.0)), 1)
        else:  # Storm
            temp_c = round(float(rng.normal(14.0, 4.0)), 1)
            precip = round(float(np.clip(rng.gamma(3.0, 4.2), 4.0, 35.0)), 1)
            wind = round(float(np.clip(rng.normal(28.0, 8.0), 10.0, 60.0)), 1)

        # Courier features: 0 = Mode B assumed/non-partner, 1..30 = Mode A partner fleet
        is_partner_row = rng.random() < 0.55
        if is_partner_row:
            courier_id = int(rng.integers(1, 31))
            courier_exp = int(4 + (courier_id * 2) % 54)
            courier_rating = round(float(min(4.98, 4.35 + courier_exp * 0.008)), 2)
            courier_to_rest_km = round(float(np.clip(rng.gamma(1.6, 0.8), 0.2, 4.8)), 2)
            hist_deliv_prior = round(float(31.0 - courier_exp * 0.09), 2)
        else:
            courier_id = 0
            courier_exp = 18
            courier_rating = 4.60
            courier_to_rest_km = round(float(np.clip(rng.normal(1.4, 0.4), 0.4, 3.0)), 2)
            hist_deliv_prior = 28.0

        # Non-linear target physics
        prep_component = (
            prep_est * (0.85 + 0.14 * is_peak)
            + 1.35 * max(0, num_items - 1) ** 0.9
            + (1.2 if is_weekend and is_peak else 0.0)
        )
        courier_pickup_min = courier_to_rest_km * 2.4 * (1.0 + 0.25 * (traffic_delay_ratio - 1.0))
        weather_mult_map = {"Clear": 1.0, "Cloudy": 1.03, "Fog": 1.12, "Rain": 1.20, "Snow": 1.32, "Storm": 1.44}
        w_mult = weather_mult_map[weather_group]
        exp_skill = 1.0 - 0.16 * min(1.0, courier_exp / 48.0) * (traffic_delay_ratio - 1.0)

        travel_component = (
            free_flow_min * traffic_delay_ratio * w_mult * exp_skill
            + 0.22 * precip * (1.0 + 0.4 * is_peak) * (road_dist ** 0.85)
            + 0.04 * max(0.0, wind - 15.0) * road_dist
            + 2.2  # handoff + doorstep walk
        )

        # Latent entity effects for cuisine & courier IDs
        cuisine_idx = CUISINE_GROUPS.index(cuisine)
        latent_offset = 1.4 * np.sin(cuisine_idx * 1.5 + 0.3) + (1.6 * np.cos(courier_id * 2.1) if courier_id > 0 else 0.0)

        mean_total = prep_component + max(0.0, courier_pickup_min - 0.4 * prep_component) + travel_component + latent_offset
        noise_std = 1.5 + 0.28 * road_dist + 0.9 * (traffic_delay_ratio - 1.0) + (1.4 if weather_group in ("Rain", "Snow", "Storm") else 0.3)
        delivery_time = round(float(np.clip(mean_total + rng.normal(0, noise_std), 7.0, 110.0)), 2)

        rows.append({
            "order_id": f"SIM-{idx + 10001}",
            "road_distance_km": road_dist,
            "route_duration_free_flow_min": free_flow_min,
            "traffic_delay_ratio": traffic_delay_ratio,
            "traffic_source": traffic_source,
            "temperature_c": temp_c,
            "precipitation_mm": precip,
            "wind_speed": wind,
            "weather_code_group": weather_group,
            "prep_time_estimate_min": prep_est,
            "prep_time_source": prep_source,
            "num_items": num_items,
            "order_size_class": size_class,
            "hour": hour,
            "day_of_week": dow,
            "is_weekend": is_weekend,
            "courier_to_restaurant_km": courier_to_rest_km,
            "courier_experience_months": courier_exp,
            "courier_rating": courier_rating,
            "historical_prep_prior_min": base_prior_prep,
            "historical_delivery_prior_min": hist_deliv_prior,
            "cuisine_group": cuisine,
            "courier_id": courier_id,
            "delivery_time_min": delivery_time,
        })

    df = pd.DataFrame(rows)

    # Inject controlled data-quality defects for cleaning verification
    dup_idx = rng.choice(len(df), size=400, replace=False)
    df = pd.concat([df, df.iloc[dup_idx].copy()], ignore_index=True)

    n_total = len(df)
    dirty_spelling = {
        "weather_code_group": {"Rain": ["rain", "RAIN"], "Clear": ["clear", "CLEAR"], "Cloudy": ["cloudy", "overcast"]},
        "traffic_source": {"live": ["LIVE", "Live "], "modelled": ["MODELLED", "modeled"]},
        "order_size_class": {"Small": ["small", "S"], "Medium": ["medium", "MED"], "Large": ["large", "L"]},
    }
    spelling_count = 0
    for col, mp in dirty_spelling.items():
        idxs = rng.choice(n_total, size=220, replace=False)
        for i in idxs:
            val = str(df.at[i, col])
            if val in mp:
                df.at[i, col] = mp[val][int(rng.integers(0, len(mp[val])))]
                spelling_count += 1

    missing_cells = 0
    for col in ["temperature_c", "precipitation_mm", "wind_speed", "traffic_delay_ratio", "courier_rating"]:
        m_idx = rng.choice(n_total, size=int(0.015 * n_total), replace=False)
        df.loc[m_idx, col] = np.nan
        missing_cells += len(m_idx)

    outlier_idx = rng.choice(n_total, size=140, replace=False)
    for k, i in enumerate(outlier_idx):
        if k % 3 == 0:
            df.at[i, "delivery_time_min"] = float(rng.choice([1.0, 185.0]))
        elif k % 3 == 1:
            df.at[i, "road_distance_km"] = float(rng.choice([-3.0, 62.0]))
        else:
            df.at[i, "temperature_c"] = float(rng.choice([-45.0, 72.0]))

    df = df.sample(frac=1.0, random_state=seed).reset_index(drop=True)
    df.to_csv(output_path, index=False)

    return {
        "source_label": "Synthetic data",
        "output_path": str(output_path),
        "raw_rows": int(len(df)),
        "injected_duplicates": int(len(dup_idx)),
        "injected_spelling_variants": int(spelling_count),
        "injected_missing_cells": int(missing_cells),
        "injected_outliers": int(len(outlier_idx)),
    }
