"""Train QuickBite ETA Quantile DNN (256-128-64-32 + Cuisine/Weather/Courier Embeddings) and 3 baselines."""

from __future__ import annotations

import json
import os
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")
os.environ.setdefault("LOKY_MAX_CPU_COUNT", "4")

from pathlib import Path
from typing import Any

import joblib
import keras
from keras import layers
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import LinearRegression
import tensorflow as tf

from ml.preprocessing import NUMERIC_FEATURES, ONEHOT_FEATURES, TARGET_COL

SEED = 42
QUANTILES = [0.10, 0.50, 0.90]
DNN_TOWER_UNITS = [256, 128, 64, 32]
DNN_DROPOUT_RATES = [0.14, 0.12, 0.08, 0.0]


@keras.saving.register_keras_serializable(package="quickbite")
def multi_quantile_loss(y_true: tf.Tensor, y_pred: tf.Tensor) -> tf.Tensor:
    y_true_exp = tf.expand_dims(tf.cast(y_true, tf.float32), axis=-1)
    y_pred_f = tf.cast(y_pred, tf.float32)
    q = tf.constant(QUANTILES, dtype=tf.float32)
    err = y_true_exp - y_pred_f
    pinball = tf.maximum(q * err, (q - 1.0) * err)
    weights = tf.constant([1.0, 2.0, 1.0], dtype=tf.float32)
    cross = 0.3 * tf.reduce_mean(tf.nn.relu(y_pred_f[:, 0] - y_pred_f[:, 1]) + tf.nn.relu(y_pred_f[:, 1] - y_pred_f[:, 2]))
    return tf.reduce_mean(pinball * weights) + cross


def prepare_dnn_inputs(df: pd.DataFrame, bundle: dict[str, Any]) -> dict[str, np.ndarray]:
    """Build Keras input dictionary strictly adhering to ml/feature_spec.json ordering."""
    ct = bundle["column_transformer"]
    c_vocab: dict[str, int] = bundle["cuisine_vocab"]
    w_vocab: dict[str, int] = bundle["weather_vocab"]
    drv_vocab: dict[int, int] = bundle["courier_vocab"]

    x_tab = ct.transform(df[NUMERIC_FEATURES + ONEHOT_FEATURES]).astype(np.float32)
    c_idx = np.array([c_vocab.get(str(v), 0) for v in df["cuisine_group"]], dtype=np.int32).reshape(-1, 1)
    w_idx = np.array([w_vocab.get(str(v), 0) for v in df["weather_code_group"]], dtype=np.int32).reshape(-1, 1)
    d_idx = np.array([drv_vocab.get(int(v), 0) for v in df["courier_id"]], dtype=np.int32).reshape(-1, 1)
    return {
        "tabular_features": x_tab,
        "cuisine_group": c_idx,
        "weather_code_group": w_idx,
        "courier_id": d_idx,
    }


def build_eta_dnn(
    n_tabular_features: int,
    n_cuisines: int,
    n_weathers: int,
    n_couriers: int,
    initial_bias: float = 30.0,
) -> keras.Model:
    tab_in = layers.Input(shape=(n_tabular_features,), name="tabular_features", dtype="float32")
    cuisine_in = layers.Input(shape=(1,), name="cuisine_group", dtype="int32")
    weather_in = layers.Input(shape=(1,), name="weather_code_group", dtype="int32")
    courier_in = layers.Input(shape=(1,), name="courier_id", dtype="int32")

    c_vec = layers.Flatten(name="cuisine_flatten")(
        layers.Embedding(n_cuisines + 1, 6, embeddings_regularizer=keras.regularizers.l2(3e-4), name="cuisine_embedding")(cuisine_in)
    )
    w_vec = layers.Flatten(name="weather_flatten")(
        layers.Embedding(n_weathers + 1, 4, embeddings_regularizer=keras.regularizers.l2(3e-4), name="weather_embedding")(weather_in)
    )
    d_vec = layers.Flatten(name="courier_flatten")(
        layers.Embedding(n_couriers + 1, 6, embeddings_regularizer=keras.regularizers.l2(3e-4), name="courier_embedding")(courier_in)
    )

    num_branch = layers.BatchNormalization(name="numeric_branch")(tab_in)
    x = layers.Concatenate(name="feature_fusion")([num_branch, c_vec, w_vec, d_vec])

    for i, (units, dr) in enumerate(zip(DNN_TOWER_UNITS, DNN_DROPOUT_RATES), start=1):
        x = layers.Dense(units, name=f"dense_{i}")(x)
        x = layers.BatchNormalization(name=f"bn_{i}")(x)
        x = layers.Activation("relu", name=f"relu_{i}")(x)
        if dr > 0:
            x = layers.Dropout(dr, name=f"dropout_{i}")(x)

    outputs = layers.Dense(
        3,
        activation="linear",
        bias_initializer=keras.initializers.Constant([initial_bias - 4.0, initial_bias, initial_bias + 4.0]),
        name="quantile_outputs",
    )(x)

    model = keras.Model(
        inputs={
            "tabular_features": tab_in,
            "cuisine_group": cuisine_in,
            "weather_code_group": weather_in,
            "courier_id": courier_in,
        },
        outputs=outputs,
        name="ETA-DNN",
    )
    model.compile(
        optimizer=keras.optimizers.AdamW(learning_rate=1.5e-3, weight_decay=2e-4),
        loss=multi_quantile_loss,
    )
    return model


def train_dnn_and_baselines(processed_dir: Path, models_dir: Path, epochs: int = 70, batch_size: int = 256, seed: int = SEED) -> dict[str, Any]:
    np.random.seed(seed)
    tf.keras.utils.set_random_seed(seed)

    train_df = pd.read_csv(processed_dir / "train.csv")
    val_df = pd.read_csv(processed_dir / "val.csv")
    bundle = joblib.load(models_dir / "preprocessor_bundle.joblib")

    x_train = prepare_dnn_inputs(train_df, bundle)
    y_train = train_df[TARGET_COL].to_numpy(dtype=np.float32)
    x_val = prepare_dnn_inputs(val_df, bundle)
    y_val = val_df[TARGET_COL].to_numpy(dtype=np.float32)

    n_tab = int(x_train["tabular_features"].shape[1])
    model = build_eta_dnn(
        n_tabular_features=n_tab,
        n_cuisines=len(bundle["cuisine_vocab"]),
        n_weathers=len(bundle["weather_vocab"]),
        n_couriers=len(bundle["courier_vocab"]),
        initial_bias=float(np.median(y_train)),
    )

    history = model.fit(
        x_train,
        y_train,
        validation_data=(x_val, y_val),
        epochs=epochs,
        batch_size=batch_size,
        callbacks=[
            keras.callbacks.EarlyStopping(monitor="val_loss", patience=10, restore_best_weights=True),
            keras.callbacks.ReduceLROnPlateau(monitor="val_loss", factor=0.5, patience=4, min_lr=1e-5),
        ],
        verbose=2,
    )
    model.save(models_dir / "eta_dnn.keras")

    val_losses = [float(v) for v in history.history["val_loss"]]
    train_losses = [float(v) for v in history.history["loss"]]
    best_epoch = int(np.argmin(val_losses) + 1)

    training_history = {
        "epochs": list(range(1, len(train_losses) + 1)),
        "train_loss": [round(v, 5) for v in train_losses],
        "val_loss": [round(v, 5) for v in val_losses],
        "best_epoch": best_epoch,
        "best_val_loss": round(min(val_losses), 5),
        "early_stopping_patience": 10,
    }
    with open(models_dir / "training_history.json", "w", encoding="utf-8") as f:
        json.dump(training_history, f, indent=2)

    # Baselines on identical splits
    x_train_base = np.hstack([x_train["tabular_features"], x_train["cuisine_group"], x_train["weather_code_group"], x_train["courier_id"]])

    lr_model = LinearRegression().fit(x_train_base, y_train)
    rf_model = RandomForestRegressor(n_estimators=90, max_depth=13, min_samples_leaf=4, random_state=seed, n_jobs=-1).fit(x_train_base, y_train)
    hgb_model = HistGradientBoostingRegressor(max_iter=100, max_depth=5, learning_rate=0.06, random_state=seed).fit(x_train_base, y_train)

    joblib.dump({"Linear Regression": lr_model, "Random Forest": rf_model, "HistGradientBoosting": hgb_model}, models_dir / "baselines.joblib")

    arch = {
        "model_name": "ETA-DNN",
        "model_version": "quickbite-eta-dnn-v4.0",
        "quantiles": QUANTILES,
        "n_tabular_features": n_tab,
        "embeddings": {"cuisine_group": 6, "weather_code_group": 4, "courier_id": 6},
        "fusion_dim": n_tab + 16,
        "dense_layers": [
            {"name": f"dense_{i}", "activation_layer": f"relu_{i}", "units": u, "dropout": d, "batch_norm": True}
            for i, (u, d) in enumerate(zip(DNN_TOWER_UNITS, DNN_DROPOUT_RATES), start=1)
        ],
        "output_names": ["P10", "P50", "P90"],
        "trainable_params": int(model.count_params()),
    }
    with open(models_dir / "architecture.json", "w", encoding="utf-8") as f:
        json.dump(arch, f, indent=2)

    return {"training_history": training_history, "architecture": arch}
