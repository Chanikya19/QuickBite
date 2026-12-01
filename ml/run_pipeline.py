"""End-to-end offline ML pipeline: simulate/load -> clean & split -> train DNN & baselines -> evaluate -> SHAP."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ml.evaluation import evaluate_all_models
from ml.explainability import build_background_and_global_shap
from ml.preprocessing import clean_and_prepare
from ml.training import train_dnn_and_baselines


def main() -> None:
    processed_dir = ROOT / "ml" / "data" / "processed"
    models_dir = ROOT / "ml" / "models"

    print("[1/4] Cleaning dataset and building leak-free 80:10:10 splits...")
    summary = clean_and_prepare(ROOT, n_clean_target=24000, seed=42)
    print(" ->", json.dumps(summary["cleaning_log"], indent=2))

    print("[2/4] Training ETA-DNN (feature_spec.json) and 3 baselines...")
    train_res = train_dnn_and_baselines(processed_dir=processed_dir, models_dir=models_dir, epochs=70)
    print(" -> Best epoch:", train_res["training_history"]["best_epoch"], "Best val loss:", train_res["training_history"]["best_val_loss"])

    print("[3/4] Evaluating on held-out test set and checking quality gate...")
    eval_res = evaluate_all_models(processed_dir=processed_dir, models_dir=models_dir)
    print(" -> Benchmarks:", json.dumps(eval_res["benchmarks"], indent=2))
    print(" -> Quality gate:", eval_res["quality_gate"])
    print(" -> P10-P90 Coverage:", eval_res["prediction_interval"])

    print("[4/4] Caching SHAP background and global feature importance...")
    shap_res = build_background_and_global_shap(processed_dir=processed_dir, models_dir=models_dir)
    print(" -> Top 5 SHAP factors:", [x["label"] for x in shap_res["global_importance"][:5]])


if __name__ == "__main__":
    main()
