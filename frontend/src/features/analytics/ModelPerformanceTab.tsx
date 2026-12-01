import React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  BarChart,
  Bar,
  ScatterChart,
  Scatter,
  ReferenceLine,
} from "recharts";
import { api } from "../../services/api";
import { PageTransition } from "../../components/MotionPrimitives";

export const ModelPerformanceTab: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ["model-metrics"],
    queryFn: () => api.getModelMetrics(),
  });

  if (isLoading || !data?.metrics) {
    return <div className="h-80 animate-pulse rounded-2xl border border-[#EAE7E2] bg-white" />;
  }

  const { metadata, metrics, training_history } = data;
  const lossPoints = (training_history?.epochs || []).map((ep: number, i: number) => ({
    epoch: ep,
    train_loss: training_history.train_loss[i],
    val_loss: training_history.val_loss[i],
  }));

  return (
    <PageTransition className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#20201E]">
          Module 3: Deep Neural Network & Baseline Benchmarks
        </h1>
        <p className="mt-1 text-sm text-[#77736D]">
          {metadata?.architecture} • Evaluated on {metrics.test_samples.toLocaleString()} held-out test records.
        </p>
      </div>

      {/* Benchmark Comparison Table */}
      <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#20201E]">Model Comparison (Test Set)</h2>
          <span className="rounded-full bg-[#EAF6F0] px-3 py-1 text-xs font-semibold text-[#26845B]">
            P10–P90 Coverage: {metrics.prediction_interval.observed_coverage_pct}% (Target: 80%)
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#EAE7E2] text-xs text-[#77736D]">
                <th className="py-2.5 pr-4 font-semibold">Model</th>
                <th className="py-2.5 pr-4 font-semibold">MAE (min)</th>
                <th className="py-2.5 pr-4 font-semibold">RMSE (min)</th>
                <th className="py-2.5 pr-4 font-semibold">R² Score</th>
                <th className="py-2.5 font-semibold">MAPE (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE7E2]">
              {metrics.model_comparison.map(
                (row: { model: string; mae: number; rmse: number; r2: number; mape_pct: number }) => {
                  const isDnn = row.model.includes("DNN");
                  return (
                    <tr key={row.model} className={isDnn ? "bg-[#FFF0EB]/50 font-semibold" : ""}>
                      <td className="py-3 pr-4 text-[#20201E]">{row.model}</td>
                      <td className="py-3 pr-4 tabular-nums">{row.mae}</td>
                      <td className="py-3 pr-4 tabular-nums">{row.rmse}</td>
                      <td className="py-3 pr-4 tabular-nums">{row.r2}</td>
                      <td className="py-3 tabular-nums">{row.mape_pct}%</td>
                    </tr>
                  );
                }
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Training Loss + MAE Comparison */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
          <h2 className="text-base font-bold text-[#20201E]">Training & Validation Pinball Loss</h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={lossPoints}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" />
                <XAxis dataKey="epoch" tick={{ fontSize: 11, fill: "#77736D" }} />
                <YAxis tick={{ fontSize: 11, fill: "#77736D" }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="train_loss" name="Train Loss" stroke="#20201E" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="val_loss" name="Validation Loss" stroke="#E85D3F" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
          <h2 className="text-base font-bold text-[#20201E]">MAE & RMSE Across Models</h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.model_comparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" />
                <XAxis dataKey="model" tick={{ fontSize: 10, fill: "#77736D" }} />
                <YAxis tick={{ fontSize: 11, fill: "#77736D" }} unit="m" />
                <Tooltip />
                <Legend />
                <Bar dataKey="mae" name="MAE (min)" fill="#E85D3F" radius={[4, 4, 0, 0]} />
                <Bar dataKey="rmse" name="RMSE (min)" fill="#20201E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Actual vs Predicted & Residuals */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
          <h2 className="text-base font-bold text-[#20201E]">Actual vs Predicted ETA (P50 Test Sample)</h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" />
                <XAxis type="number" dataKey="actual" name="Actual" unit="m" tick={{ fontSize: 11 }} />
                <YAxis type="number" dataKey="predicted" name="Predicted" unit="m" tick={{ fontSize: 11 }} />
                <Tooltip cursor={{ strokeDasharray: "3 3" }} />
                <ReferenceLine segment={[{ x: 5, y: 5 }, { x: 65, y: 65 }]} stroke="#26845B" strokeDasharray="4 4" />
                <Scatter name="Test Records" data={metrics.actual_vs_predicted} fill="#E85D3F" fillOpacity={0.7} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
          <h2 className="text-base font-bold text-[#20201E]">Residual Error Distribution (Actual - Predicted)</h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.residual_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" />
                <XAxis dataKey="midpoint" tick={{ fontSize: 10, fill: "#77736D" }} unit="m" />
                <YAxis tick={{ fontSize: 11, fill: "#77736D" }} />
                <Tooltip />
                <Bar dataKey="count" name="Test Samples" fill="#26845B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </PageTransition>
  );
};
