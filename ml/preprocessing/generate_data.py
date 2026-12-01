"""Synthetic delivery dataset generator (v2.0) for QuickBite ETA Prediction.

Includes real-world geospatial routing, traffic flow, incident, and Open-Meteo
weather telemetry aligned features so the trained Quantile DNN ingests live
TomTom + Open-Meteo features directly at runtime.
"""

from __future__ import annotations

import json
from pathlib import Path
import numpy as np
import pandas as pd

SEED = 42

RESTAURANT_PROFILES = {
    1: {"name": "Saffron & Ember", "base_prep": 18.0, "bias": 1.4},
    2: {"name": "Osteria Verde", "base_prep": 20.0, "bias": 2.1},
    3: {"name": "Kuro Ramen House", "base_prep": 15.0, "bias": -0.8},
    4: {"name": "Brioche & Grill", "base_prep": 12.0, "bias": -1.2},
    5: {"name": "Baan Thai Kitchen", "base_prep": 16.0, "bias": 0.5},
    6: {"name": "Verde Bowl Co.", "base_prep": 10.0, "bias": -1.5},
    7: {"name": "Taco Masa", "base_prep": 14.0, "bias": -0.4},
    8: {"name": "Cedar Wood Pizza", "base_prep": 17.0, "bias": 0.9},
    9: {"name": "Lotus Dumpling Bar", "base_prep": 19.0, "bias": 1.8},
    10: {"name": "Mezze & Olive", "base_prep": 14.0, "bias": 0.0},
    11: {"name": "Seoul Fire Kitchen", "base_prep": 21.0, "bias": 2.6},
    12: {"name": "Crumb & Cocoa", "base_prep": 9.0, "bias": -1.8},
}

DRIVER_PROFILES = {
    i: {
        "experience_months": int(exp),
        "avg_speed_kmh": float(spd),
        "on_time_rate": float(otr),
        "bias": float(bias),
    }
    for i, (exp, spd, otr, bias) in enumerate(
        [
            (42, 31.5, 0.96, -1.6),
            (28, 28.0, 0.92, -0.5),
            (11, 24.5, 0.85, 1.3),
            (54, 33.0, 0.98, -2.1),
            (19, 26.8, 0.89, 0.4),
            (7, 22.0, 0.79, 2.2),
            (35, 30.2, 0.95, -1.1),
            (24, 27.4, 0.91, 0.1),
            (48, 32.1, 0.97, -1.8),
            (14, 25.0, 0.86, 0.9),
            (31, 29.5, 0.94, -0.9),
            (9, 23.2, 0.82, 1.8),
            (60, 34.0, 0.98, -2.3),
            (22, 26.5, 0.90, 0.3),
            (16, 25.8, 0.88, 0.7),
            (39, 30.8, 0.95, -1.3),
        ],
        start=1,
    )
}

WEATHER_OPTIONS = ["Clear", "Overcast", "Light Rain", "Heavy Rain", "Foggy"]
WEATHER_PROBS = [0.46, 0.22, 0.17, 0.09, 0.06]
WEATHER_SEVERITY = {
    "Clear": 0.0,
    "Overcast": 0.15,
    "Light Rain": 0.45,
    "Heavy Rain": 0.88,
    "Foggy": 0.60,
}

TRAFFIC_OPTIONS = ["Low", "Moderate", "High", "Severe"]
TRAFFIC_MULTIPLIER = {
    "Low": 1.08,
    "Moderate": 1.28,
    "High": 1.58,
    "Severe": 2.02,
}

TIME_SLOTS = ["Morning", "Lunch Peak", "Afternoon", "Dinner Peak", "Late Night"]
TIME_PROBS = [0.10, 0.28, 0.18, 0.34, 0.10]


def generate_synthetic_deliveries(
    n_base: int = 25000,
    output_path: Path | None = None,
) -> tuple[pd.DataFrame, dict]:
    """Generate synthetic delivery records with TomTom/Open-Meteo compatible telemetry."""
    rng = np.random.default_rng(SEED)

    restaurant_ids = rng.integers(1, 13, size=n_base)
    driver_ids = rng.integers(1, 17, size=n_base)

    time_of_day = rng.choice(TIME_SLOTS, size=n_base, p=TIME_PROBS)
    is_peak_hour = np.isin(time_of_day, ["Lunch Peak", "Dinner Peak"]).astype(int)
    is_weekend = rng.binomial(1, 0.32, size=n_base)

    weather_condition = rng.choice(WEATHER_OPTIONS, size=n_base, p=WEATHER_PROBS)
    weather_severity = np.array([WEATHER_SEVERITY[w] for w in weather_condition]) + rng.normal(
        0, 0.04, size=n_base
    )
    weather_severity = np.clip(weather_severity, 0.0, 1.0)

    # Open-Meteo compatible continuous weather readings
    rainfall_mm = np.where(
        weather_condition == "Heavy Rain",
        rng.uniform(4.2, 16.0, size=n_base),
        np.where(
            weather_condition == "Light Rain",
            rng.uniform(0.3, 3.8, size=n_base),
            0.0,
        ),
    )
    rainfall_mm = np.round(rainfall_mm, 2)
    temperature_c = np.round(
        np.clip(
            rng.normal(19.5, 5.2, size=n_base) - 3.0 * (weather_severity > 0.4),
            2.0,
            37.0,
        ),
        1,
    )
    humidity = np.round(
        np.clip(
            52.0 + 34.0 * weather_severity + rng.normal(0, 8.0, size=n_base),
            25.0,
            99.0,
        ),
        1,
    )
    wind_speed_kmh = np.round(
        np.clip(
            9.0 + 16.0 * weather_severity + rng.gamma(2.0, 2.5, size=n_base),
            2.0,
            52.0,
        ),
        1,
    )

    # Traffic correlates with peak hour and heavy weather
    traffic_levels = []
    for peak, wsev in zip(is_peak_hour, weather_severity):
        if peak and wsev > 0.6:
            p = [0.04, 0.20, 0.44, 0.32]
        elif peak:
            p = [0.08, 0.34, 0.40, 0.18]
        elif wsev > 0.6:
            p = [0.10, 0.35, 0.38, 0.17]
        else:
            p = [0.42, 0.38, 0.16, 0.04]
        traffic_levels.append(rng.choice(TRAFFIC_OPTIONS, p=p))
    traffic_level = np.array(traffic_levels)
    traffic_multiplier = np.array([TRAFFIC_MULTIPLIER[t] for t in traffic_level]) + rng.normal(
        0, 0.05, size=n_base
    )
    traffic_multiplier = np.clip(traffic_multiplier, 0.98, 2.45)

    # TomTom route & traffic flow measurements
    route_distance_km = np.round(np.clip(rng.gamma(shape=2.5, scale=1.8, size=n_base), 0.7, 13.5), 2)
    distance_km = route_distance_km
    freeflow_speed_kmh = np.clip(rng.normal(35.0, 4.0, size=n_base), 25.0, 46.0)
    freeflow_travel_time_min = np.round((route_distance_km / freeflow_speed_kmh) * 60.0, 2)

    traffic_incident_count = np.where(
        traffic_level == "Severe",
        rng.integers(2, 6, size=n_base),
        np.where(
            traffic_level == "High",
            rng.integers(1, 4, size=n_base),
            np.where(traffic_level == "Moderate", rng.binomial(1, 0.35, size=n_base), 0),
        ),
    )

    congestion_ratio = np.round(
        np.clip(traffic_multiplier + 0.06 * traffic_incident_count + rng.normal(0, 0.04, size=n_base), 1.0, 2.7),
        3,
    )
    travel_time_min = np.round(freeflow_travel_time_min * congestion_ratio, 2)
    average_speed_kmh = np.round(
        np.clip((route_distance_km / np.maximum(0.05, travel_time_min / 60.0)), 8.0, 44.0),
        1,
    )

    order_item_count = rng.integers(1, 9, size=n_base)
    order_complexity = np.round(
        np.clip(1.0 + 0.38 * (order_item_count - 1) + rng.normal(0, 0.35, size=n_base), 1.0, 5.0),
        2,
    )

    kitchen_workload = np.round(
        np.clip(
            0.35 + 0.35 * is_peak_hour + 0.10 * is_weekend + rng.normal(0, 0.14, size=n_base),
            0.10,
            1.0,
        ),
        2,
    )

    base_prep_time_min = np.array([RESTAURANT_PROFILES[r]["base_prep"] for r in restaurant_ids])
    rest_bias = np.array([RESTAURANT_PROFILES[r]["bias"] for r in restaurant_ids])

    driver_experience_months = np.array(
        [DRIVER_PROFILES[d]["experience_months"] for d in driver_ids]
    )
    driver_avg_speed_kmh = np.array([DRIVER_PROFILES[d]["avg_speed_kmh"] for d in driver_ids])
    driver_on_time_rate = np.array([DRIVER_PROFILES[d]["on_time_rate"] for d in driver_ids])
    drv_bias = np.array([DRIVER_PROFILES[d]["bias"] for d in driver_ids])

    # Journey progress: 55% at order placement (0.0), 45% mid-delivery snapshots
    is_initial = rng.random(n_base) < 0.55
    stage_progress = np.where(is_initial, 0.0, np.round(rng.uniform(0.10, 0.85, size=n_base), 2))
    prep_remaining_ratio = np.where(
        stage_progress == 0.0,
        1.0,
        np.where(stage_progress < 0.35, np.round(1.0 - stage_progress * 2.2, 2), 0.0),
    )
    prep_remaining_ratio = np.clip(prep_remaining_ratio, 0.0, 1.0)
    remaining_distance_km = np.round(
        np.where(
            stage_progress <= 0.35,
            route_distance_km,
            route_distance_km * (1.0 - (stage_progress - 0.35) / 0.65),
        ),
        2,
    )
    remaining_distance_km = np.clip(remaining_distance_km, 0.15, 13.5)

    # Nonlinear ground-truth physics incorporating TomTom route time, incidents, and Open-Meteo rain/wind
    effective_prep = (
        base_prep_time_min * (0.78 + 0.52 * kitchen_workload + 0.06 * (order_complexity - 1.0))
        + rest_bias
    ) * prep_remaining_ratio

    remaining_route_frac = remaining_distance_km / np.maximum(0.4, route_distance_km)
    rider_speed_factor = np.clip(28.0 / driver_avg_speed_kmh, 0.78, 1.25) * (1.04 - 0.08 * driver_on_time_rate)
    weather_road_penalty = 1.0 + 0.24 * weather_severity + 0.015 * np.minimum(12.0, rainfall_mm) + 0.002 * np.maximum(0.0, wind_speed_kmh - 20.0)

    route_transit_min = travel_time_min * remaining_route_frac * rider_speed_factor * weather_road_penalty
    incident_penalty = 0.75 * traffic_incident_count * remaining_route_frac
    handover_min = np.where(stage_progress < 0.80, 2.2 + 0.35 * weather_severity, 1.0)
    interaction_penalty = 1.4 * is_peak_hour * weather_severity + 0.8 * (kitchen_workload > 0.78).astype(float)

    noise_std = (
        1.05
        + 0.14 * remaining_distance_km
        + 1.1 * weather_severity
        + 0.65 * (congestion_ratio - 1.0)
    )
    noise = rng.normal(0.0, noise_std)

    remaining_eta_min = np.round(
        np.clip(
            effective_prep + route_transit_min + incident_penalty + handover_min + interaction_penalty + drv_bias + noise,
            3.0,
            95.0,
        ),
        2,
    )

    df = pd.DataFrame(
        {
            "record_id": [f"SYN-{i+1:06d}" for i in range(n_base)],
            "restaurant_id": restaurant_ids,
            "driver_id": driver_ids,
            "distance_km": distance_km,
            "route_distance_km": route_distance_km,
            "remaining_distance_km": remaining_distance_km,
            "travel_time_min": travel_time_min,
            "freeflow_travel_time_min": freeflow_travel_time_min,
            "congestion_ratio": congestion_ratio,
            "average_speed_kmh": average_speed_kmh,
            "traffic_incident_count": traffic_incident_count,
            "temperature_c": temperature_c,
            "rainfall_mm": rainfall_mm,
            "humidity": humidity,
            "wind_speed_kmh": wind_speed_kmh,
            "base_prep_time_min": base_prep_time_min,
            "kitchen_workload": kitchen_workload,
            "prep_remaining_ratio": prep_remaining_ratio,
            "order_item_count": order_item_count,
            "order_complexity": order_complexity,
            "driver_experience_months": driver_experience_months,
            "driver_avg_speed_kmh": driver_avg_speed_kmh,
            "driver_on_time_rate": driver_on_time_rate,
            "traffic_level": traffic_level,
            "traffic_multiplier": np.round(traffic_multiplier, 3),
            "weather_condition": weather_condition,
            "weather_severity": np.round(weather_severity, 3),
            "time_of_day": time_of_day,
            "is_peak_hour": is_peak_hour,
            "is_weekend": is_weekend,
            "stage_progress": stage_progress,
            "actual_remaining_eta_min": remaining_eta_min,
        }
    )

    # Inject controlled missing values
    missing_cols = ["kitchen_workload", "driver_avg_speed_kmh", "weather_severity", "distance_km", "rainfall_mm"]
    for col in missing_cols:
        mask = rng.random(n_base) < 0.007
        df.loc[mask, col] = np.nan

    # Inject controlled outliers
    outlier_idx = rng.choice(n_base, size=140, replace=False)
    df.loc[outlier_idx[:70], "actual_remaining_eta_min"] = rng.uniform(145.0, 240.0, size=70)
    df.loc[outlier_idx[70:], "distance_km"] = rng.uniform(35.0, 65.0, size=70)

    # Inject controlled duplicates
    dup_idx = rng.choice(n_base, size=290, replace=False)
    df_with_dups = pd.concat([df, df.iloc[dup_idx]], ignore_index=True)
    df_with_dups = df_with_dups.sample(frac=1.0, random_state=SEED).reset_index(drop=True)

    meta = {
        "dataset_source": "Synthetic Data (QuickBite Delivery Physics Simulator v2.0 - TomTom/Open-Meteo Schema)",
        "is_synthetic": True,
        "raw_records": int(len(df_with_dups)),
        "injected_duplicates": int(len(dup_idx)),
        "injected_outliers": int(len(outlier_idx)),
    }

    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        df_with_dups.to_csv(output_path, index=False)

    return df_with_dups, meta


if __name__ == "__main__":
    raw_path = Path(__file__).resolve().parents[1] / "data" / "raw" / "deliveries_synthetic.csv"
    df_raw, info = generate_synthetic_deliveries(output_path=raw_path)
    print(json.dumps({"saved_to": str(raw_path), **info}, indent=2))
