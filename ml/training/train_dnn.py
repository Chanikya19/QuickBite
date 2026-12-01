"""Train the QuickBite Quantile Deep Neural Network (P10, P50, P90) with Keras."""

from __future__ import annotations

import json
import os
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

from pathlib import Path
import joblib
import numpy as np
import pandas as pd
import tensorflow as tf
import keras
from keras import layers

from ml.preprocessing.clean_and_engineer import (
    CATEGORICAL_FEATURES,
    NUMERIC_FEATURES,
    TARGET_COL,
)

QUANTILES = [0.10, 0.50, 0.90]


@keras.saving.register_keras_serializable(package="quickbite")
def multi_quantile_loss(y_true: tf.Tensor, y_pred: tf.Tensor) -> tf.Tensor:
    """Pinball loss averaged across P10, P50, and P90 outputs."""
    y_true_expanded = tf.expand_dims(tf.cast(y_true, tf.float32), axis=-1)
    y_pred_f = tf.cast(y_pred, tf.float32)
    q = tf.constant(QUANTILES, dtype=tf.float32)
    err = y_true_expanded - y_pred_f
    pinball = tf.maximum(q * err, (q - 1.0) * err)
    # Soft monotonicity penalty to prevent quantile crossing
    cross_low = tf.nn.relu(y_pred_f[:, 0] - y_pred_f[:, 1])
    cross_high = tf.nn.relu(y_pred_f[:, 1] - y_pred_f[:, 2])
    return tf.reduce_mean(pinball) + 0.5 * tf.reduce_mean(cross_low + cross_high)


def build_eta_dnn(
    n_tabular_features: int,
    max_restaurant_id: int = 20,
    max_driver_id: int = 30,
) -> keras.Model:
    """Build Keras Functional DNN with entity embeddings, BatchNorm, ReLU, and Dropout."""
    tabular_in = layers.Input(shape=(n_tabular_features,), name="tabular_features", dtype="float32")
    rest_in = layers.Input(shape=(1,), name="restaurant_id", dtype="int32")
    driver_in = layers.Input(shape=(1,), name="driver_id", dtype="int32")

    rest_emb = layers.Embedding(input_dim=max_restaurant_id + 1, output_dim=6, name="restaurant_embedding")(rest_in)
    rest_vec = layers.Flatten()(rest_emb)

    driver_emb = layers.Embedding(input_dim=max_driver_id + 1, output_dim=6, name="driver_embedding")(driver_in)
    driver_vec = layers.Flatten()(driver_emb)

    x = layers.Concatenate(name="feature_fusion")([tabular_in, rest_vec, driver_vec])

    for units, drop_rate, idx in [(128, 0.15, 1), (96, 0.15, 2), (48, 0.10, 3)]:
        x = layers.Dense(units, name=f"dense_{idx}")(x)
        x = layers.BatchNormalization(name=f"bn_{idx}")(x)
        x = layers.Activation("relu", name=f"relu_{idx}")(x)
        x = layers.Dropout(drop_rate, name=f"dropout_{idx}")(x)

    x = layers.Dense(24, activation="relu", name="dense_head")(x)
    outputs = layers.Dense(3, activation="linear", name="quantile_outputs")(x)

    model = keras.Model(
        inputs={"tabular_features": tabular_in, "restaurant_id": rest_in, "driver_id": driver_in},
        outputs=outputs,
        name="QuickBite_Quantile_ETA_DNN",
    )
    model.compile(
        optimizer=keras.optimizers.Adam(learning_rate=1.2e-3),
        loss=multi_quantile_loss,
    )
    return model


def _to_model_inputs(df: pd.DataFrame, preprocessor) -> dict[str, np.ndarray]:
    x_tab = preprocessor.transform(df[NUMERIC_FEATURES + CATEGORICAL_FEATURES]).astype(np.float32)
    rest_ids = np.clip(df["restaurant_id"].to_numpy(dtype=np.int32), 0, 20).reshape(-1, 1)
    drv_ids = np.clip(df["driver_id"].to_numpy(dtype=np.int32), 0, 30).reshape(-1, 1)
    return {
        "tabular_features": x_tab,
        "restaurant_id": rest_ids,
        "driver_id": drv_ids,
    }


def train_dnn_model(processed_dir: Path, models_dir: Path, epochs: int = 28) -> dict:
    """Train and save the Quantile DNN along with its training history."""
    tf.keras.utils.set_random_seed(42)

    train_df = pd.read_csv(processed_dir / "train.csv")
    val_df = pd.read_csv(processed_dir / "val.csv")
    preprocessor = joblib.load(models_dir / "preprocessor.joblib")

    x_train = _to_model_inputs(train_df, preprocessor)
    y_train = train_df[TARGET_COL].to_numpy(dtype=np.float32)

    x_val = _to_model_inputs(val_df, preprocessor)
    y_val = val_df[TARGET_COL].to_numpy(dtype=np.float32)

    n_tab = x_train["tabular_features"].shape[1]
    model = build_eta_dnn(n_tabular_features=n_tab)

    callbacks = [
        keras.callbacks.EarlyStopping(
            monitor="val_loss",
            patience=5,
            restore_best_weights=True,
        ),
        keras.callbacks.ReduceLROnPlateau(
            monitor="val_loss",
            factor=0.5,
            patience=2,
            min_lr=1e-4,
        ),
    ]

    history = model.fit(
        x_train,
        y_train,
        validation_data=(x_val, y_val),
        epochs=epochs,
        batch_size=256,
        callbacks=callbacks,
        verbose=2,
    )

    model_path = models_dir / "eta_dnn.keras"
    model.save(model_path)

    hist_data = {
        "epochs": list(range(1, len(history.history["loss"]) + 1)),
        "train_loss": [round(float(v), 4) for v in history.history["loss"]],
        "val_loss": [round(float(v), 4) for v in history.history["val_loss"]],
    }
    with open(models_dir / "training_history.json", "w", encoding="utf-8") as f:
        json.dump(hist_data, f, indent=2)

    metadata = {
        "model_version": "quickbite-dnn-v2.0.0",
        "architecture": "Multi-Input Embedding + 4-Layer Dense/BatchNorm/ReLU/Dropout Quantile DNN (TomTom + Open-Meteo Features)",
        "quantiles": QUANTILES,
        "n_tabular_features": int(n_tab),
        "feature_names_transformed": list(preprocessor.get_feature_names_out()),
        "trainable_params": int(model.count_params()),
        "epochs_trained": len(hist_data["epochs"]),
        "best_val_loss": min(hist_data["val_loss"]),
    }
    with open(models_dir / "model_metadata.json", "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    return metadata


if __name__ == "__main__":
    ml_root = Path(__file__).resolve().parents[1]
    meta = train_dnn_model(ml_root / "data" / "processed", ml_root / "models")
    print(json.dumps(meta, indent=2))
