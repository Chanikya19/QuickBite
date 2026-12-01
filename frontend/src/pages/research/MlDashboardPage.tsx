import React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../../api/client";
import { useTheme } from "../../hooks/useTheme";
import { PageTransition, SkeletonBlock } from "../../components/MotionPrimitives";
import { ResearchNav } from "../../components/ResearchNav";

export function MlDashboardPage() {
  const { tokens } = useTheme();
  const mlQuery = useQuery({ queryKey: ["analytics-ml"], queryFn: api.getMlAnalytics });
  const histQuery = useQuery({ queryKey: ["model-metrics"], queryFn: api.getModelMetrics });

  if (mlQuery.isLoading || histQuery.isLoading || !mlQuery.data || !histQuery.data) {
    return (
      <div>
        <ResearchNav />
        <SkeletonBlock className="h-80 w-full" />
      </div>
    );
  }

  const { metadata, metrics, architecture, data_summary, shap_global } = mlQuery.data;
  const hist = histQuery.data.training_history;
  const log = data_summary.cleaning_log;
  const curveData = hist.epochs.map((ep, i) => ({
    epoch: ep,
    train_loss: hist.train_loss[i],
    val_loss: hist.val_loss[i],
  }));

  return (
    <PageTransition>
      <div className="space-y-6">
        <ResearchNav />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium tracking-tight text-ink">ML research dashboard</h1>
            <p className="mt-1 text-sm text-secondary">{metadata.model_trust}</p>
          </div>
          <span className="rounded-control bg-warning-bg px-3 py-1.5 text-xs font-medium text-warning-text">
            {metadata.data_source_label} · {metadata.model_version}
          </span>
        </div>

        {/* Recorded KPIs */}
        <div className="grid gap-3 sm:grid-cols-4 text-xs">
          <Stat label="Test MAE (DNN P50)" value={`${metrics.dnn_metrics.mae.toFixed(4)} min`} />
          <Stat label="Test RMSE" value={`${metrics.dnn_metrics.rmse.toFixed(4)} min`} />
          <Stat label="Test R²" value={metrics.dnn_metrics.r2.toFixed(4)} />
          <Stat
            label="P10–P90 Coverage"
            value={`${metrics.prediction_interval.empirical_coverage_pct}% (w=${metrics.prediction_interval.mean_width_min}m)`}
          />
        </div>

        {/* Benchmark comparison table */}
        <div className="rounded-card border border-border bg-surface p-5">
          <h2 className="text-base font-medium text-ink">
            Model benchmarks on held-out test set ({metrics.test_rows.toLocaleString()} orders)
          </h2>
          <div className="mt-3 overflow-x-auto rounded-control border border-border">
            <table className="w-full text-left text-sm tabular-nums">
              <thead className="border-b border-border bg-bg text-xs text-secondary">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Model</th>
                  <th className="px-4 py-2.5 font-medium">MAE</th>
                  <th className="px-4 py-2.5 font-medium">RMSE</th>
                  <th className="px-4 py-2.5 font-medium">R²</th>
                  <th className="px-4 py-2.5 font-medium">MAPE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {metrics.benchmarks.map((b) => (
                  <tr key={b.model} className={b.is_dnn ? "bg-success-bg font-medium text-ink" : "text-secondary"}>
                    <td className="px-4 py-2.5 text-ink">{b.model}</td>
                    <td className="px-4 py-2.5">{b.mae.toFixed(4)}</td>
                    <td className="px-4 py-2.5">{b.rmse.toFixed(4)}</td>
                    <td className="px-4 py-2.5">{b.r2.toFixed(4)}</td>
                    <td className="px-4 py-2.5">{b.mape.toFixed(2)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Cleaning & Architecture summary */}
        <div className="grid gap-5 lg:grid-cols-2 text-xs">
          <div className="rounded-card border border-border bg-surface p-5 space-y-2">
            <h2 className="text-base font-medium text-ink">Dataset cleaning & splits ({metadata.data_source_label})</h2>
            <p className="text-secondary">
              Raw {log.raw_rows.toLocaleString()} → {log.cleaned_rows.toLocaleString()} cleaned ({log.duplicates_removed} duplicates removed, {log.categories_normalized} categories normalized, {log.missing_cells_before_impute} missing values imputed, {log.feature_outliers_clipped} outliers clipped).
            </p>
            <p className="text-secondary tabular-nums">
              Split 80:10:10 → Train {metadata.split_sizes.train.toLocaleString()} · Val {metadata.split_sizes.val.toLocaleString()} · Test {metadata.split_sizes.test.toLocaleString()}
            </p>
          </div>
          <div className="rounded-card border border-border bg-surface p-5 space-y-2">
            <h2 className="text-base font-medium text-ink">Architecture ({architecture.trainable_params.toLocaleString()} params)</h2>
            <p className="text-secondary">
              {architecture.n_tabular_features} standardized features + learned embeddings (cuisine, weather, courier) → {architecture.dense_layers.map((l) => l.units).join(" → ")} BatchNorm/ReLU/Dropout → (P10, P50, P90) pinball quantile outputs.
            </p>
          </div>
        </div>

        {/* Charts: Training Curves & Global SHAP */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-card border border-border bg-surface p-5">
            <h2 className="text-base font-medium text-ink">Training & validation pinball loss</h2>
            <div className="mt-3 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={curveData}>
                  <CartesianGrid stroke={tokens.border} strokeDasharray="3 3" />
                  <XAxis dataKey="epoch" stroke={tokens.muted} fontSize={11} />
                  <YAxis stroke={tokens.muted} fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: tokens.surface, borderColor: tokens.border, color: tokens.text, fontSize: 12 }} />
                  <ReferenceLine x={hist.best_epoch} stroke={tokens.success} strokeDasharray="4 4" />
                  <Line type="monotone" dataKey="train_loss" name="Train" stroke={tokens.secondary} strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="val_loss" name="Validation" stroke={tokens.accent} strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-card border border-border bg-surface p-5">
            <h2 className="text-base font-medium text-ink">Global SHAP importance (min)</h2>
            <div className="mt-3 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={shap_global.global_importance.slice(0, 8)} layout="vertical" margin={{ left: 40 }}>
                  <CartesianGrid stroke={tokens.border} strokeDasharray="3 3" />
                  <XAxis type="number" stroke={tokens.muted} fontSize={11} />
                  <YAxis type="category" dataKey="label" stroke={tokens.muted} fontSize={11} width={140} />
                  <Tooltip contentStyle={{ backgroundColor: tokens.surface, borderColor: tokens.border, color: tokens.text, fontSize: 12 }} />
                  <Bar dataKey="mean_abs_shap_min" name="Mean |SHAP| (min)" fill={tokens.accent} radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Predicted vs Actual & Residuals */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-card border border-border bg-surface p-5">
            <h2 className="text-base font-medium text-ink">Predicted vs actual (test sample)</h2>
            <div className="mt-3 h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart>
                  <CartesianGrid stroke={tokens.border} strokeDasharray="3 3" />
                  <XAxis type="number" dataKey="actual" name="Actual" stroke={tokens.muted} fontSize={11} />
                  <YAxis type="number" dataKey="predicted" name="Predicted" stroke={tokens.muted} fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: tokens.surface, borderColor: tokens.border, color: tokens.text, fontSize: 12 }} />
                  <Scatter data={metrics.scatter_sample} fill={tokens.success} />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-card border border-border bg-surface p-5">
            <h2 className="text-base font-medium text-ink">Residual distribution</h2>
            <div className="mt-3 h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.residual_histogram}>
                  <CartesianGrid stroke={tokens.border} strokeDasharray="3 3" />
                  <XAxis dataKey="midpoint" stroke={tokens.muted} fontSize={11} />
                  <YAxis stroke={tokens.muted} fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: tokens.surface, borderColor: tokens.border, color: tokens.text, fontSize: 12 }} />
                  <Bar dataKey="count" name="Orders" fill={tokens.accent} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <div className="text-muted">{label}</div>
      <div className="mt-1 text-lg font-medium text-ink tabular-nums">{value}</div>
    </div>
  );
}
