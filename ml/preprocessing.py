"""Feature-spec-driven preprocessing, cleaning, and leak-free 80:10:10 splitting."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from ml.cuisine_classifier import CUISINE_GROUPS
from ml.simulator import WEATHER_GROUPS, generate_synthetic_deliveries

SEED = 42
SPEC_PATH = Path(__file__).resolve().parent / "feature_spec.json"

with open(SPEC_PATH, "r", encoding="utf-8") as _f:
    FEATURE_SPEC: dict[str, Any] = json.load(_f)

NUMERIC_FEATURES: list[str] = FEATURE_SPEC["numeric_features"]
ONEHOT_FEATURES: list[str] = FEATURE_SPEC["categorical_onehot_features"]
EMBEDDING_FEATURES: list[str] = FEATURE_SPEC["embedding_features"]
TARGET_COL: str = FEATURE_SPEC["target"]

RAW_COLUMN_MAPPING: dict[str, str] = {
    col: col for col in (NUMERIC_FEATURES + ONEHOT_FEATURES + EMBEDDING_FEATURES + [TARGET_COL, "order_id"])
}

_CANONICAL_MAPS = {
    "traffic_source": {"live": "live", "modelled": "modelled", "modeled": "modelled"},
    "prep_time_source": {"verified": "verified", "assumed": "assumed"},
    "order_size_class": {"small": "Small", "s": "Small", "medium": "Medium", "med": "Medium", "large": "Large", "l": "Large"},
    "weather_code_group": {
        "clear": "Clear", "cloudy": "Cloudy", "overcast": "Cloudy", "fog": "Fog",
        "rain": "Rain", "snow": "Snow", "storm": "Storm",
    },
    "cuisine_group": {c.lower(): c for c in CUISINE_GROUPS},
}

_OUTLIER_BOUNDS = {
    "road_distance_km": (0.1, 35.0),
    "route_duration_free_flow_min": (0.5, 90.0),
    "traffic_delay_ratio": (0.8, 3.5),
    "temperature_c": (-25.0, 50.0),
    "precipitation_mm": (0.0, 60.0),
    "wind_speed": (0.0, 90.0),
    "prep_time_estimate_min": (3.0, 50.0),
    "courier_rating": (1.0, 5.0),
}


def normalize_category(col: str, val: Any) -> str:
    s = " ".join(str(val).strip().lower().split())
    mp = _CANONICAL_MAPS.get(col, {})
    if s in mp:
        return mp[s]
    if col == "weather_code_group":
        return "Cloudy"
    if col == "cuisine_group":
        return "other"
    if col == "order_size_class":
        return "Small"
    if col == "traffic_source":
        return "modelled"
    return "assumed"


def load_raw_deliveries(root_dir: Path, n_clean_target: int = 24000) -> tuple[pd.DataFrame, str, dict[str, Any]]:
    """Load data/raw/deliveries.csv if present via RAW_COLUMN_MAPPING, else generate synthetic dataset."""
    for cand in (root_dir / "data" / "raw" / "deliveries.csv", root_dir / "ml" / "data" / "raw" / "deliveries.csv"):
        if cand.exists():
            df = pd.read_csv(cand)
            df = df.rename(columns={k: v for k, v in RAW_COLUMN_MAPPING.items() if k in df.columns})
            return df, "External dataset (deliveries.csv)", {"input_path": str(cand), "raw_rows": int(len(df))}

    syn_path = root_dir / "ml" / "data" / "raw" / "deliveries_synthetic.csv"
    gen_meta = generate_synthetic_deliveries(output_path=syn_path, n_clean_target=n_clean_target, seed=SEED)
    df = pd.read_csv(syn_path)
    return df, "Synthetic data", gen_meta


def clean_and_prepare(root_dir: Path, n_clean_target: int = 24000, seed: int = SEED) -> dict[str, Any]:
    """Clean, 80:10:10 split BEFORE fitting imputer/scaler/encoder, and persist preprocessor bundle."""
    processed_dir = root_dir / "ml" / "data" / "processed"
    models_dir = root_dir / "ml" / "models"
    processed_dir.mkdir(parents=True, exist_ok=True)
    models_dir.mkdir(parents=True, exist_ok=True)

    raw_df, data_source_label, gen_meta = load_raw_deliveries(root_dir, n_clean_target=n_clean_target)
    raw_rows = int(len(raw_df))
    missing_before = int(raw_df.isna().sum().sum())

    # 1. Deduplicate
    df = raw_df.drop_duplicates()
    if "order_id" in df.columns:
        df = df.drop_duplicates(subset=["order_id"])
    df = df.copy()
    duplicates_removed = raw_rows - int(len(df))

    # 2. Normalize categorical spellings
    categories_normalized = 0
    for col in ONEHOT_FEATURES + ["cuisine_group", "weather_code_group"]:
        before = df[col].astype(str)
        after = df[col].map(lambda v, c=col: normalize_category(c, v))
        categories_normalized += int((before != after).sum())
        df[col] = after

    # 3. Drop invalid target outliers and clip numeric feature outliers
    valid_mask = df[TARGET_COL].notna() & (df[TARGET_COL] >= 4.0) & (df[TARGET_COL] <= 120.0)
    target_outliers_dropped = int((~valid_mask).sum())
    df = df.loc[valid_mask].copy()

    outliers_clipped = 0
    for col, (lo, hi) in _OUTLIER_BOUNDS.items():
        s = df[col]
        mask = s.notna() & ((s < lo) | (s > hi))
        outliers_clipped += int(mask.sum())
        df[col] = s.clip(lower=lo, upper=hi)

    df = df.reset_index(drop=True)
    cleaned_rows = int(len(df))

    # 4. 80:10:10 split BEFORE any fitting
    train_df, temp_df = train_test_split(df, test_size=0.20, random_state=seed)
    val_df, test_df = train_test_split(temp_df, test_size=0.50, random_state=seed)
    train_df = train_df.reset_index(drop=True)
    val_df = val_df.reset_index(drop=True)
    test_df = test_df.reset_index(drop=True)

    # 5. Fit ColumnTransformer strictly on train_df in exact FEATURE_SPEC order
    num_pipe = Pipeline([("imputer", SimpleImputer(strategy="median")), ("scaler", StandardScaler())])
    cat_pipe = Pipeline([("imputer", SimpleImputer(strategy="most_frequent")), ("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=False))])

    ct = ColumnTransformer(
        transformers=[
            ("num", num_pipe, NUMERIC_FEATURES),
            ("cat", cat_pipe, ONEHOT_FEATURES),
        ],
        remainder="drop",
    )
    ct.fit(train_df[NUMERIC_FEATURES + ONEHOT_FEATURES])

    cuisine_vocab = {c: idx + 1 for idx, c in enumerate(FEATURE_SPEC["cuisine_groups"])}
    weather_vocab = {w: idx + 1 for idx, w in enumerate(FEATURE_SPEC["weather_code_groups"])}
    courier_ids = sorted(int(x) for x in train_df["courier_id"].unique() if int(x) > 0)
    courier_vocab = {cid: idx + 1 for idx, cid in enumerate(courier_ids)}

    fitted_num = ct.named_transformers_["num"]
    medians = {
        col: round(float(val), 4)
        for col, val in zip(NUMERIC_FEATURES, fitted_num.named_steps["imputer"].statistics_)
    }
    scaler_means = {
        col: round(float(val), 6)
        for col, val in zip(NUMERIC_FEATURES, fitted_num.named_steps["scaler"].mean_)
    }
    scaler_stds = {
        col: round(float(val), 6)
        for col, val in zip(NUMERIC_FEATURES, fitted_num.named_steps["scaler"].scale_)
    }

    bundle = {
        "feature_spec": FEATURE_SPEC,
        "column_transformer": ct,
        "numeric_features": NUMERIC_FEATURES,
        "onehot_features": ONEHOT_FEATURES,
        "embedding_features": EMBEDDING_FEATURES,
        "feature_names_transformed": list(ct.get_feature_names_out()),
        "cuisine_vocab": cuisine_vocab,
        "weather_vocab": weather_vocab,
        "courier_vocab": courier_vocab,
        "medians": medians,
        "scaler_means": scaler_means,
        "scaler_stds": scaler_stds,
    }
    joblib.dump(bundle, models_dir / "preprocessor_bundle.joblib")

    train_df.to_csv(processed_dir / "train.csv", index=False)
    val_df.to_csv(processed_dir / "val.csv", index=False)
    test_df.to_csv(processed_dir / "test.csv", index=False)

    cleaning_log = {
        "data_source_label": data_source_label,
        "raw_rows": raw_rows,
        "duplicates_removed": duplicates_removed,
        "categories_normalized": categories_normalized,
        "target_outliers_dropped": target_outliers_dropped,
        "feature_outliers_clipped": outliers_clipped,
        "missing_cells_before_impute": missing_before,
        "cleaned_rows": cleaned_rows,
        "split_sizes": {
            "train": int(len(train_df)),
            "val": int(len(val_df)),
            "test": int(len(test_df)),
        },
        "leakage_guards": [
            "80:10:10 split performed before any imputer, scaler, or encoder fit",
            "Median imputer, OneHotEncoder, and StandardScaler fitted on training rows only",
            "Identical feature_spec.json ordering enforced at training and runtime inference",
        ],
    }
    with open(processed_dir / "cleaning_log.json", "w", encoding="utf-8") as f:
        json.dump(cleaning_log, f, indent=2)

    data_summary = {
        "data_source_label": data_source_label,
        "generation_meta": gen_meta,
        "cleaning_log": cleaning_log,
        "target_stats_train": {
            "mean_min": round(float(train_df[TARGET_COL].mean()), 2),
            "std_min": round(float(train_df[TARGET_COL].std()), 2),
            "p50_min": round(float(train_df[TARGET_COL].median()), 2),
        },
        "n_transformed_tabular_features": len(bundle["feature_names_transformed"]),
    }
    with open(processed_dir / "data_summary.json", "w", encoding="utf-8") as f:
        json.dump(data_summary, f, indent=2)

    # Distributions for ML dashboard
    by_weather = (
        df.groupby("weather_code_group")[TARGET_COL]
        .agg(["count", "mean"])
        .reindex(WEATHER_GROUPS)
        .dropna()
    )
    by_hour = df.groupby("hour")[TARGET_COL].agg(["count", "mean"]).sort_index()
    by_cuisine = df.groupby("cuisine_group")[TARGET_COL].agg(["count", "mean"]).sort_values("mean")
    with open(processed_dir / "feature_distributions.json", "w", encoding="utf-8") as f:
        json.dump({
            "data_source_label": data_source_label,
            "by_weather": [{"weather": idx, "count": int(r["count"]), "mean_min": round(float(r["mean"]), 2)} for idx, r in by_weather.iterrows()],
            "by_hour": [{"hour": int(idx), "count": int(r["count"]), "mean_min": round(float(r["mean"]), 2)} for idx, r in by_hour.iterrows()],
            "by_cuisine": [{"cuisine": idx, "count": int(r["count"]), "mean_min": round(float(r["mean"]), 2)} for idx, r in by_cuisine.iterrows()],
        }, f, indent=2)

    return data_summary
