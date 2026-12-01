import React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../../api/client";
import { useQuickBiteState } from "../../hooks/useQuickBiteState";
import { useTheme } from "../../hooks/useTheme";
import { PageTransition, SkeletonBlock } from "../../components/MotionPrimitives";
import { BehindTheScenesNav } from "../../components/BehindTheScenesNav";

const TRAINING_ALGORITHMS = [
  {
    name: "Pinball (quantile) loss",
    desc: "Asymmetric loss that trains three outputs simultaneously: P10 (10th percentile), P50 (median ETA), and P90 (90th percentile) with a soft non-crossing penalty.",
  },
  {
    name: "Backpropagation with AdamW",
    desc: "Adaptive moment estimation with decoupled weight decay updates weights smoothly across the embedding tables and dense tower.",
  },
  {
    name: "Batch normalization",
    desc: "Normalizes layer activations per mini-batch so deeper layers receive steady distributions without exploding gradients.",
  },
  {
    name: "Dropout regularization",
    desc: "Randomly zeroes 8%–14% of hidden activations during training so the network does not memorize synthetic noise.",
  },
  {
    name: "Early stopping (best weights)",
    desc: "Monitors held-out validation loss and restores the exact weights from the lowest-validation-loss epoch.",
  },
  {
    name: "ReduceLROnPlateau",
    desc: "Halves the learning rate whenever validation loss stalls for 4 epochs, allowing fine convergence.",
  },
];

export function TrainingPage() {
  const { selectedOrderId } = useQuickBiteState();
  const { tokens } = useTheme();

  const analyticsQuery = useQuery({
    queryKey: ["analytics-summary"],
    queryFn: api.getAnalyticsSummary,
  });
  const metricsQuery = useQuery({
    queryKey: ["model-metrics"],
    queryFn: api.getModelMetrics,
  });
  const archQuery = useQuery({
    queryKey: ["model-architecture"],
    queryFn: api.getModelArchitecture,
  });

  if (analyticsQuery.isLoading || metricsQuery.isLoading || archQuery.isLoading) {
    return (
      <div>
        <BehindTheScenesNav orderId={selectedOrderId} />
        <div className="space-y-4">
          <SkeletonBlock className="h-32 w-full" />
          <SkeletonBlock className="h-72 w-full" />
        </div>
      </div>
    );
  }

  const summary = analyticsQuery.data?.data_summary;
  const log = summary?.cleaning_log;
  const hist = metricsQuery.data?.training_history;
  const arch = archQuery.data?.architecture;

  const curveData = (hist?.epochs || []).map((ep, idx) => ({
    epoch: ep,
    train_loss: hist?.train_loss[idx],
    val_loss: hist?.val_loss[idx],
  }));

  return (
    <PageTransition>
      <div className="space-y-6">
        <BehindTheScenesNav orderId={selectedOrderId} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium tracking-tight text-ink">
              How the model was trained
            </h1>
            <p className="mt-1 text-sm text-secondary">
              Dataset simulation, leak-free cleaning log, 80:10:10 splits, and Keras training curves.
            </p>
          </div>
          <span className="rounded-control border border-border bg-accent-tint px-3 py-1.5 text-xs font-medium text-accent-tint-text">
            {summary?.data_source_label || "Synthetic data"}
          </span>
        </div>

        {/* Dataset & cleaning log */}
        {log && (
          <div className="rounded-card border border-border bg-surface p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-medium text-ink">
                Dataset & cleaning pipeline ({log.data_source_label})
              </h2>
              <span className="text-xs text-muted tabular-nums">
                {summary?.n_restaurants} restaurants · {summary?.n_drivers} drivers · {summary?.n_zones} zones
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <StatBox label="Raw simulated rows" value={log.raw_rows.toLocaleString()} />
              <StatBox label="Duplicates removed" value={log.duplicates_removed.toLocaleString()} />
              <StatBox label="Categories normalized" value={log.categories_normalized.toLocaleString()} />
              <StatBox label="Cleaned orders" value={log.cleaned_rows.toLocaleString()} />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <StatBox label="Missing cells imputed" value={log.missing_cells_before_impute.toLocaleString()} />
              <StatBox label="Target outliers dropped" value={log.target_outliers_dropped.toLocaleString()} />
              <StatBox label="Feature outliers clipped" value={log.feature_outliers_clipped.toLocaleString()} />
            </div>

            <div className="rounded-control border border-border bg-bg p-3.5 text-xs">
              <div className="font-medium text-ink">
                80 : 10 : 10 Split Sizes (Train {log.split_sizes.train.toLocaleString()} · Val{" "}
                {log.split_sizes.val.toLocaleString()} · Test {log.split_sizes.test.toLocaleString()})
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-secondary">
                {log.leakage_guards.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Architecture summary */}
        {arch && (
          <div className="rounded-card border border-border bg-surface p-5 space-y-3">
            <h2 className="text-base font-medium text-ink">
              {arch.model_name} architecture ({arch.trainable_params.toLocaleString()} trainable parameters)
            </h2>
            <div className="grid gap-3 sm:grid-cols-4 text-xs">
              <StatBox
                label="Entity embeddings"
                value={`${arch.n_restaurants_vocab - 1} rest + ${arch.n_drivers_vocab - 1} drv (dim ${arch.embedding_dim})`}
              />
              <StatBox label="Tabular features" value={`${arch.n_tabular_features} scaled`} />
              <StatBox
                label="Deep tower"
                value={arch.dense_layers.map((l) => l.units).join(" → ")}
              />
              <StatBox label="Quantile outputs" value={arch.output_names.join(" / ")} />
            </div>
          </div>
        )}

        {/* Training curves */}
        {hist && (
          <div className="rounded-card border border-border bg-surface p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-medium text-ink">
                Training & validation loss curves
              </h2>
              <span className="text-xs text-secondary tabular-nums">
                Early stopping restored Epoch {hist.best_epoch} (val loss {hist.best_val_loss.toFixed(4)})
              </span>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={curveData} margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
                  <CartesianGrid stroke={tokens.border} strokeDasharray="3 3" />
                  <XAxis dataKey="epoch" stroke={tokens.muted} fontSize={12} />
                  <YAxis stroke={tokens.muted} fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.border,
                      color: tokens.text,
                      fontSize: 12,
                    }}
                  />
                  <ReferenceLine
                    x={hist.best_epoch}
                    stroke={tokens.accent}
                    strokeDasharray="4 4"
                    label={{
                      value: `Best epoch ${hist.best_epoch}`,
                      fill: tokens.accent,
                      fontSize: 11,
                      position: "top",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="train_loss"
                    name="Train loss"
                    stroke={tokens.secondary}
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="val_loss"
                    name="Validation loss"
                    stroke={tokens.accent}
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Plain-language algorithm list */}
        <div className="rounded-card border border-border bg-surface p-5">
          <h2 className="text-base font-medium text-ink">Training algorithms used</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {TRAINING_ALGORITHMS.map((alg) => (
              <div key={alg.name} className="rounded-control border border-border bg-bg p-3.5">
                <div className="text-sm font-medium text-ink">{alg.name}</div>
                <p className="mt-1 text-xs text-secondary">{alg.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </PageTransition>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-control border border-border bg-bg p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-sm font-medium text-ink tabular-nums">{value}</div>
    </div>
  );
}
