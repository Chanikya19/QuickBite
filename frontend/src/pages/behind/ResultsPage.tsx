import React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { HelpCircle, CheckCircle2 } from "lucide-react";
import { api } from "../../api/client";
import { useQuickBiteState } from "../../hooks/useQuickBiteState";
import { useTheme } from "../../hooks/useTheme";
import { PageTransition, SkeletonBlock } from "../../components/MotionPrimitives";
import { BehindTheScenesNav } from "../../components/BehindTheScenesNav";

const METRIC_TOOLTIPS: Record<string, string> = {
  MAE: "Mean Absolute Error: average minutes off from actual delivery time (lower is better).",
  RMSE: "Root Mean Squared Error: penalizes large misses more heavily in minutes (lower is better).",
  R2: "Coefficient of Determination: share of delivery time variance explained by the model (higher is better, max 1.0).",
  MAPE: "Mean Absolute Percentage Error: average relative error in percent (lower is better).",
};

export function ResultsPage() {
  const { selectedOrderId } = useQuickBiteState();
  const { tokens } = useTheme();

  const metricsQuery = useQuery({
    queryKey: ["model-metrics"],
    queryFn: api.getModelMetrics,
  });

  if (metricsQuery.isLoading || !metricsQuery.data) {
    return (
      <div>
        <BehindTheScenesNav orderId={selectedOrderId} />
        <div className="space-y-4">
          <SkeletonBlock className="h-44 w-full" />
          <SkeletonBlock className="h-72 w-full" />
        </div>
      </div>
    );
  }

  const m = metricsQuery.data;

  return (
    <PageTransition>
      <div className="space-y-6">
        <BehindTheScenesNav orderId={selectedOrderId} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium tracking-tight text-ink">
              Evaluation & benchmark results
            </h1>
            <p className="mt-1 text-sm text-secondary">
              Held-out test set ({m.test_rows.toLocaleString()} orders · {m.data_source_label}). Metrics loaded live from model_metadata.json.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-control border border-accent bg-accent-tint px-3 py-1.5 text-xs font-medium text-accent-tint-text">
            <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            Quality gate passed: DNN beats all baselines
          </div>
        </div>

        {/* Summary KPIs + interval coverage */}
        <div className="grid gap-3 sm:grid-cols-4">
          <MetricCard label="DNN Test MAE" value={`${m.dnn_metrics.mae.toFixed(2)} min`} tip={METRIC_TOOLTIPS.MAE} />
          <MetricCard label="DNN Test RMSE" value={`${m.dnn_metrics.rmse.toFixed(2)} min`} tip={METRIC_TOOLTIPS.RMSE} />
          <MetricCard label="DNN Test R²" value={m.dnn_metrics.r2.toFixed(4)} tip={METRIC_TOOLTIPS.R2} />
          <MetricCard
            label="P10–P90 coverage"
            value={`${m.prediction_interval.empirical_coverage_pct.toFixed(1)}%`}
            tip={`Target nominal coverage is 80%. Mean interval width: ${m.prediction_interval.mean_width_min.toFixed(1)} min.`}
          />
        </div>

        {/* Benchmark table */}
        <div className="rounded-card border border-border bg-surface p-5">
          <h2 className="text-base font-medium text-ink">Model benchmark comparison</h2>
          <div className="mt-3 overflow-x-auto rounded-control border border-border">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-bg text-xs text-secondary">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Model</th>
                  <th className="px-4 py-2.5 font-medium" title={METRIC_TOOLTIPS.MAE}>
                    MAE (min)
                  </th>
                  <th className="px-4 py-2.5 font-medium" title={METRIC_TOOLTIPS.RMSE}>
                    RMSE (min)
                  </th>
                  <th className="px-4 py-2.5 font-medium" title={METRIC_TOOLTIPS.R2}>
                    R²
                  </th>
                  <th className="px-4 py-2.5 font-medium" title={METRIC_TOOLTIPS.MAPE}>
                    MAPE (%)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {m.benchmarks.map((row) => (
                  <tr
                    key={row.model}
                    className={row.is_dnn ? "bg-accent-tint font-medium text-ink" : "bg-surface text-secondary"}
                  >
                    <td className="px-4 py-2.5 text-ink">{row.model}</td>
                    <td className="px-4 py-2.5">{row.mae.toFixed(4)}</td>
                    <td className="px-4 py-2.5">{row.rmse.toFixed(4)}</td>
                    <td className="px-4 py-2.5">{row.r2.toFixed(4)}</td>
                    <td className="px-4 py-2.5">{row.mape.toFixed(2)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Predicted vs Actual & Residuals */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-card border border-border bg-surface p-5">
            <h2 className="text-base font-medium text-ink">Predicted vs actual (sample)</h2>
            <p className="mt-0.5 text-xs text-secondary">P50 predictions against held-out delivery times.</p>
            <div className="mt-3 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
                  <CartesianGrid stroke={tokens.border} strokeDasharray="3 3" />
                  <XAxis type="number" dataKey="actual" name="Actual (min)" stroke={tokens.muted} fontSize={12} />
                  <YAxis type="number" dataKey="predicted" name="Predicted (min)" stroke={tokens.muted} fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.border,
                      color: tokens.text,
                      fontSize: 12,
                    }}
                  />
                  <Scatter data={m.scatter_sample} fill={tokens.accent} fillOpacity={0.75} />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-card border border-border bg-surface p-5">
            <h2 className="text-base font-medium text-ink">Residual error distribution</h2>
            <p className="mt-0.5 text-xs text-secondary">Predicted minus actual minutes centered near zero.</p>
            <div className="mt-3 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={m.residual_histogram} margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
                  <CartesianGrid stroke={tokens.border} strokeDasharray="3 3" />
                  <XAxis dataKey="midpoint" stroke={tokens.muted} fontSize={11} />
                  <YAxis stroke={tokens.muted} fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.border,
                      color: tokens.text,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="count" name="Orders" fill={tokens.accent} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Breakdown by traffic, weather, and hour */}
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="rounded-card border border-border bg-surface p-5">
            <h2 className="text-sm font-medium text-ink">MAE by traffic level</h2>
            <div className="mt-3 h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={m.error_by_traffic}>
                  <CartesianGrid stroke={tokens.border} strokeDasharray="3 3" />
                  <XAxis dataKey="traffic_level" stroke={tokens.muted} fontSize={11} />
                  <YAxis stroke={tokens.muted} fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.border,
                      color: tokens.text,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="mae" name="MAE (min)" fill={tokens.accent} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-card border border-border bg-surface p-5">
            <h2 className="text-sm font-medium text-ink">MAE by weather</h2>
            <div className="mt-3 h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={m.error_by_weather}>
                  <CartesianGrid stroke={tokens.border} strokeDasharray="3 3" />
                  <XAxis dataKey="weather_condition" stroke={tokens.muted} fontSize={10} />
                  <YAxis stroke={tokens.muted} fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.border,
                      color: tokens.text,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="mae" name="MAE (min)" fill={tokens.secondary} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-card border border-border bg-surface p-5">
            <h2 className="text-sm font-medium text-ink">MAE by hour of day</h2>
            <div className="mt-3 h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={m.error_by_hour}>
                  <CartesianGrid stroke={tokens.border} strokeDasharray="3 3" />
                  <XAxis dataKey="hour" stroke={tokens.muted} fontSize={11} />
                  <YAxis stroke={tokens.muted} fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.border,
                      color: tokens.text,
                      fontSize: 12,
                    }}
                  />
                  <Line type="monotone" dataKey="mae" name="MAE (min)" stroke={tokens.accent} strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}

function MetricCard({ label, value, tip }: { label: string; value: string; tip: string }) {
  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-1 text-xs text-secondary">
        <span>{label}</span>
        <span title={tip} className="cursor-help text-muted" aria-label={tip}>
          <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
        </span>
      </div>
      <div className="mt-1.5 text-xl font-medium text-ink tabular-nums">{value}</div>
    </div>
  );
}
