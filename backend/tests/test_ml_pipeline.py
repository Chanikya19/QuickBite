"""ML preprocessing, feature_spec.json ordering, leakage guard, and quality gate tests."""

from __future__ import annotations

import json
from pathlib import Path
import joblib
import numpy as np
import pandas as pd

from ml.preprocessing import FEATURE_SPEC, NUMERIC_FEATURES, TARGET_COL, clean_and_prepare

ROOT = Path(__file__).resolve().parents[2]


def test_feature_spec_matches_preprocessor_and_metadata() -> None:
    bundle = joblib.load(ROOT / "ml" / "models" / "preprocessor_bundle.joblib")
    with open(ROOT / "ml" / "models" / "model_metadata.json", "r", encoding="utf-8") as f:
        meta = json.load(f)

    assert bundle["numeric_features"] == FEATURE_SPEC["numeric_features"]
    assert bundle["onehot_features"] == FEATURE_SPEC["categorical_onehot_features"]
    assert bundle["embedding_features"] == FEATURE_SPEC["embedding_features"]
    assert meta["quality_gate"]["passed"] is True

    dnn = next(b for b in meta["benchmarks"] if b["is_dnn"])
    baselines = [b for b in meta["benchmarks"] if not b["is_dnn"]]
    assert len(baselines) == 3
    assert all(dnn["mae"] < b["mae"] for b in baselines)
    assert all(dnn["r2"] > b["r2"] for b in baselines)


def test_no_split_overlap_or_scaler_leakage(tmp_path: Path) -> None:
    summary = clean_and_prepare(tmp_path, n_clean_target=2500, seed=42)
    log = summary["cleaning_log"]
    assert log["duplicates_removed"] >= 100
    assert log["categories_normalized"] >= 100
    assert log["missing_cells_before_impute"] >= 100

    processed = tmp_path / "ml" / "data" / "processed"
    models = tmp_path / "ml" / "models"
    train_df = pd.read_csv(processed / "train.csv")
    val_df = pd.read_csv(processed / "val.csv")
    test_df = pd.read_csv(processed / "test.csv")

    assert set(train_df["order_id"]).isdisjoint(set(val_df["order_id"]))
    assert set(train_df["order_id"]).isdisjoint(set(test_df["order_id"]))
    assert set(val_df["order_id"]).isdisjoint(set(test_df["order_id"]))

    bundle = joblib.load(models / "preprocessor_bundle.joblib")
    ct = bundle["column_transformer"]
    scaler = ct.named_transformers_["num"].named_steps["scaler"]
    imputer = ct.named_transformers_["num"].named_steps["imputer"]
    tr_imp = imputer.transform(train_df[NUMERIC_FEATURES])
    np.testing.assert_allclose(scaler.mean_, tr_imp.mean(axis=0), rtol=1e-4, atol=1e-4)
