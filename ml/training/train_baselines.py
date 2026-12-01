"""Train baseline regression models for benchmark comparison against the DNN."""

from __future__ import annotations

from pathlib import Path
import joblib
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import LinearRegression

from ml.preprocessing.clean_and_engineer import (
    CATEGORICAL_FEATURES,
    NUMERIC_FEATURES,
    TARGET_COL,
)


def train_baselines(processed_dir: Path, models_dir: Path) -> dict:
    """Fit LinearRegression, RandomForestRegressor, and HistGradientBoostingRegressor."""
    train_df = pd.read_csv(processed_dir / "train.csv")
    preprocessor = joblib.load(models_dir / "preprocessor.joblib")

    x_train = preprocessor.transform(train_df[NUMERIC_FEATURES + CATEGORICAL_FEATURES])
    y_train = train_df[TARGET_COL].to_numpy()

    lr = LinearRegression()
    lr.fit(x_train, y_train)

    rf = RandomForestRegressor(
        n_estimators=120,
        max_depth=14,
        min_samples_leaf=4,
        n_jobs=-1,
        random_state=42,
    )
    rf.fit(x_train, y_train)

    hgb = HistGradientBoostingRegressor(
        max_iter=200,
        max_depth=8,
        learning_rate=0.07,
        random_state=42,
    )
    hgb.fit(x_train, y_train)

    models = {
        "Linear Regression": lr,
        "Random Forest": rf,
        "HistGradientBoosting": hgb,
    }
    joblib.dump(models, models_dir / "baselines.joblib")
    return {"trained_baselines": list(models.keys())}


if __name__ == "__main__":
    ml_root = Path(__file__).resolve().parents[1]
    print(train_baselines(ml_root / "data" / "processed", ml_root / "models"))
