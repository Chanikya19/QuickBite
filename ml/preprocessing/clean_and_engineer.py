"""Data cleaning, outlier handling, feature engineering, and train/val/test split (v2.0)."""

from __future__ import annotations

import json
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import OneHotEncoder, StandardScaler

NUMERIC_FEATURES = [
    "distance_km",
    "route_distance_km",
    "remaining_distance_km",
    "travel_time_min",
    "freeflow_travel_time_min",
    "congestion_ratio",
    "average_speed_kmh",
    "traffic_incident_count",
    "temperature_c",
    "rainfall_mm",
    "humidity",
    "wind_speed_kmh",
    "base_prep_time_min",
    "kitchen_workload",
    "prep_remaining_ratio",
    "order_item_count",
    "order_complexity",
    "driver_experience_months",
    "driver_avg_speed_kmh",
    "driver_on_time_rate",
    "traffic_multiplier",
    "weather_severity",
    "is_peak_hour",
    "is_weekend",
    "stage_progress",
    # Engineered interaction features
    "effective_prep_load",
    "distance_traffic_interaction",
    "weather_distance_interaction",
    "driver_efficiency_index",
    "remaining_route_ratio",
    "remaining_travel_time_est",
]

CATEGORICAL_FEATURES = ["traffic_level", "weather_condition", "time_of_day"]
EMBEDDING_FEATURES = ["restaurant_id", "driver_id"]
TARGET_COL = "actual_remaining_eta_min"

FEATURE_DESCRIPTIONS = [
    {"name": "restaurant_id", "type": "Embedding (dim=6)", "description": "Unique restaurant identifier capturing kitchen speed biases"},
    {"name": "driver_id", "type": "Embedding (dim=6)", "description": "Courier identifier capturing rider route familiarity"},
    {"name": "route_distance_km", "type": "Numeric (km)", "description": "TomTom calculated street route distance"},
    {"name": "remaining_distance_km", "type": "Numeric (km)", "description": "Remaining route distance from courier position to customer"},
    {"name": "travel_time_min", "type": "Numeric (min)", "description": "TomTom traffic-aware travel duration"},
    {"name": "freeflow_travel_time_min", "type": "Numeric (min)", "description": "TomTom uncongested free-flow travel duration"},
    {"name": "congestion_ratio", "type": "Numeric (ratio)", "description": "Traffic slowdown ratio (travel_time / freeflow_time)"},
    {"name": "average_speed_kmh", "type": "Numeric (km/h)", "description": "Measured road segment average speed"},
    {"name": "traffic_incident_count", "type": "Integer", "description": "Active TomTom traffic incidents intersecting route corridor"},
    {"name": "temperature_c", "type": "Numeric (°C)", "description": "Open-Meteo temperature reading"},
    {"name": "rainfall_mm", "type": "Numeric (mm)", "description": "Open-Meteo precipitation / rainfall rate"},
    {"name": "humidity", "type": "Numeric (%)", "description": "Open-Meteo relative humidity"},
    {"name": "wind_speed_kmh", "type": "Numeric (km/h)", "description": "Open-Meteo 10m wind speed"},
    {"name": "base_prep_time_min", "type": "Numeric (min)", "description": "Restaurant historical baseline preparation duration"},
    {"name": "kitchen_workload", "type": "Numeric (0-1)", "description": "Current kitchen queue saturation factor"},
    {"name": "prep_remaining_ratio", "type": "Numeric (0-1)", "description": "Fraction of food preparation still remaining"},
    {"name": "order_item_count", "type": "Integer", "description": "Total number of dishes in the order"},
    {"name": "order_complexity", "type": "Numeric (1-5)", "description": "Composite preparation complexity score"},
    {"name": "driver_experience_months", "type": "Numeric (months)", "description": "Active tenure of assigned delivery partner"},
    {"name": "driver_avg_speed_kmh", "type": "Numeric (km/h)", "description": "Historical average urban travel speed of rider"},
    {"name": "driver_on_time_rate", "type": "Numeric (0-1)", "description": "Rolling 90-day on-time delivery ratio"},
    {"name": "traffic_level", "type": "Categorical", "description": "Traffic state classified from congestion ratio & incidents"},
    {"name": "weather_condition", "type": "Categorical", "description": "Weather state mapped from Open-Meteo WMO code & rainfall"},
    {"name": "time_of_day", "type": "Categorical", "description": "Service window (Morning, Lunch Peak, Afternoon, Dinner Peak, Late Night)"},
    {"name": "remaining_travel_time_est", "type": "Engineered", "description": "travel_time_min * remaining_route_ratio"},
    {"name": "effective_prep_load", "type": "Engineered", "description": "base_prep_time_min * (0.8 + 0.5 * kitchen_workload) * prep_remaining_ratio"},
]


def add_engineered_features(df: pd.DataFrame) -> pd.DataFrame:
    """Compute context-aware interaction features deterministically."""
    out = df.copy()
    out["effective_prep_load"] = (
        out["base_prep_time_min"]
        * (0.8 + 0.5 * out["kitchen_workload"])
        * out["prep_remaining_ratio"]
    )
    out["distance_traffic_interaction"] = out["remaining_distance_km"] * out["congestion_ratio"]
    out["weather_distance_interaction"] = out["remaining_distance_km"] * (
        out["weather_severity"] + 0.05 * out["rainfall_mm"]
    )
    out["driver_efficiency_index"] = out["driver_avg_speed_kmh"] * out["driver_on_time_rate"]
    out["remaining_route_ratio"] = np.clip(
        out["remaining_distance_km"] / np.maximum(0.4, out["route_distance_km"]), 0.02, 1.25
    )
    out["remaining_travel_time_est"] = out["travel_time_min"] * out["remaining_route_ratio"]
    return out


def clean_and_prepare(
    raw_path: Path,
    processed_dir: Path,
    models_dir: Path,
) -> dict:
    """Clean raw synthetic data, build splits, fit preprocessor, and export summaries."""
    df_raw = pd.read_csv(raw_path)

    raw_rows = int(len(df_raw))
    missing_before = {col: int(df_raw[col].isna().sum()) for col in df_raw.columns if df_raw[col].isna().sum() > 0}
    total_missing_before = int(df_raw.isna().sum().sum())
    duplicates_removed = int(df_raw.duplicated(subset=["record_id"]).sum())

    # 1. Deduplicate on record_id
    df = df_raw.drop_duplicates(subset=["record_id"]).copy()

    # 2. Impute missing numeric values using column medians
    for col in ["kitchen_workload", "driver_avg_speed_kmh", "weather_severity", "distance_km", "rainfall_mm"]:
        median_val = float(df[col].median())
        df[col] = df[col].fillna(median_val)
    df["route_distance_km"] = np.where(df["distance_km"] < 22.0, df["distance_km"], df["route_distance_km"])
    df["remaining_distance_km"] = np.minimum(df["remaining_distance_km"], df["route_distance_km"])

    # 3. IQR + domain-bound outlier removal on target & distance
    q1_eta, q3_eta = df[TARGET_COL].quantile([0.25, 0.75])
    iqr_eta = q3_eta - q1_eta
    eta_upper = min(float(q3_eta + 2.8 * iqr_eta), 110.0)
    outlier_mask = (df["distance_km"] > 22.0) | (df[TARGET_COL] > eta_upper) | (df[TARGET_COL] < 2.0)
    outliers_removed = int(outlier_mask.sum())
    df = df.loc[~outlier_mask].copy().reset_index(drop=True)

    # 4. Feature engineering
    df = add_engineered_features(df)

    # 5. Train / Validation / Test split (70% / 15% / 15%)
    train_df, temp_df = train_test_split(df, test_size=0.30, random_state=42)
    val_df, test_df = train_test_split(temp_df, test_size=0.50, random_state=42)

    # 6. Fit tabular preprocessor (StandardScaler + OneHotEncoder) on train split only
    preprocessor = ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), NUMERIC_FEATURES),
            (
                "cat",
                OneHotEncoder(handle_unknown="ignore", sparse_output=False),
                CATEGORICAL_FEATURES,
            ),
        ]
    )
    preprocessor.fit(train_df[NUMERIC_FEATURES + CATEGORICAL_FEATURES])

    processed_dir.mkdir(parents=True, exist_ok=True)
    models_dir.mkdir(parents=True, exist_ok=True)

    df.to_csv(processed_dir / "cleaned_deliveries.csv", index=False)
    train_df.to_csv(processed_dir / "train.csv", index=False)
    val_df.to_csv(processed_dir / "val.csv", index=False)
    test_df.to_csv(processed_dir / "test.csv", index=False)
    joblib.dump(preprocessor, models_dir / "preprocessor.joblib")

    summary = {
        "dataset_label": "Synthetic Delivery Dataset v2.0 (25,000+ records, TomTom/Open-Meteo Schema)",
        "is_synthetic": True,
        "raw_records": raw_rows,
        "cleaned_records": int(len(df)),
        "duplicates_removed": duplicates_removed,
        "outliers_removed": outliers_removed,
        "missing_values_before": total_missing_before,
        "missing_by_column": missing_before,
        "missing_values_after": int(df.isna().sum().sum()),
        "splits": {
            "train": int(len(train_df)),
            "validation": int(len(val_df)),
            "test": int(len(test_df)),
            "ratios": {"train": 0.70, "validation": 0.15, "test": 0.15},
        },
        "target_stats": {
            "mean_min": round(float(df[TARGET_COL].mean()), 2),
            "median_min": round(float(df[TARGET_COL].median()), 2),
            "std_min": round(float(df[TARGET_COL].std()), 2),
            "p10_min": round(float(df[TARGET_COL].quantile(0.10)), 2),
            "p90_min": round(float(df[TARGET_COL].quantile(0.90)), 2),
        },
        "features": FEATURE_DESCRIPTIONS,
    }

    dist_bins = pd.cut(df["route_distance_km"], bins=[0, 2, 4, 6, 8, 10, 15], labels=["0-2km", "2-4km", "4-6km", "6-8km", "8-10km", "10+km"])
    by_distance = (
        df.groupby(dist_bins, observed=False)[TARGET_COL]
        .agg(["mean", "count"])
        .reset_index()
        .rename(columns={"route_distance_km": "bucket", "mean": "avg_eta_min"})
    )
    by_traffic = (
        df.groupby("traffic_level")[TARGET_COL]
        .agg(["mean", "median", "count"])
        .reindex(["Low", "Moderate", "High", "Severe"])
        .reset_index()
    )
    by_weather = (
        df.groupby("weather_condition")[TARGET_COL]
        .agg(["mean", "median", "count"])
        .reindex(["Clear", "Overcast", "Light Rain", "Foggy", "Heavy Rain"])
        .reset_index()
    )
    by_time = (
        df.groupby("time_of_day")[TARGET_COL]
        .agg(["mean", "count"])
        .reindex(["Morning", "Lunch Peak", "Afternoon", "Dinner Peak", "Late Night"])
        .reset_index()
    )
    workload_bins = pd.cut(df["kitchen_workload"], bins=[0, 0.3, 0.5, 0.7, 0.85, 1.01], labels=["0-30%", "30-50%", "50-70%", "70-85%", "85-100%"])
    by_workload = (
        df.groupby(workload_bins, observed=False)[TARGET_COL]
        .agg(["mean", "count"])
        .reset_index()
        .rename(columns={"kitchen_workload": "bucket", "mean": "avg_eta_min"})
    )
    corr_cols = [
        "remaining_distance_km",
        "travel_time_min",
        "congestion_ratio",
        "rainfall_mm",
        "weather_severity",
        "base_prep_time_min",
        "kitchen_workload",
        "prep_remaining_ratio",
        "traffic_incident_count",
        "driver_avg_speed_kmh",
    ]
    correlations = [
        {"feature": c, "correlation": round(float(df[c].corr(df[TARGET_COL])), 4)}
        for c in corr_cols
    ]
    correlations.sort(key=lambda x: abs(x["correlation"]), reverse=True)

    feature_insights = {
        "by_distance": [
            {"bucket": str(r["bucket"]), "avg_eta_min": round(float(r["avg_eta_min"]), 2), "count": int(r["count"])}
            for _, r in by_distance.iterrows()
        ],
        "by_traffic": [
            {"traffic_level": r["traffic_level"], "avg_eta_min": round(float(r["mean"]), 2), "median_eta_min": round(float(r["median"]), 2), "count": int(r["count"])}
            for _, r in by_traffic.iterrows()
        ],
        "by_weather": [
            {"weather_condition": r["weather_condition"], "avg_eta_min": round(float(r["mean"]), 2), "median_eta_min": round(float(r["median"]), 2), "count": int(r["count"])}
            for _, r in by_weather.iterrows()
        ],
        "by_time_of_day": [
            {"time_of_day": r["time_of_day"], "avg_eta_min": round(float(r["mean"]), 2), "count": int(r["count"])}
            for _, r in by_time.iterrows()
        ],
        "by_kitchen_workload": [
            {"bucket": str(r["bucket"]), "avg_eta_min": round(float(r["avg_eta_min"]), 2), "count": int(r["count"])}
            for _, r in by_workload.iterrows()
        ],
        "target_correlations": correlations,
    }

    with open(processed_dir / "data_summary.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
    with open(processed_dir / "feature_distributions.json", "w", encoding="utf-8") as f:
        json.dump(feature_insights, f, indent=2)

    return summary


if __name__ == "__main__":
    ml_root = Path(__file__).resolve().parents[1]
    res = clean_and_prepare(
        raw_path=ml_root / "data" / "raw" / "deliveries_synthetic.csv",
        processed_dir=ml_root / "data" / "processed",
        models_dir=ml_root / "models",
    )
    print(json.dumps({"cleaned_records": res["cleaned_records"], "splits": res["splits"]}, indent=2))
