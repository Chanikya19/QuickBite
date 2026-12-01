import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Cpu, Activity, Layers, CheckCircle2, Play, Sparkles } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Cell,
} from "recharts";
import { api } from "../../services/api";
import type { ExplainResponse, PredictRequestPayload, PredictResponse } from "../../types";
import { PageTransition } from "../../components/MotionPrimitives";

export const OverviewTab: React.FC = () => {
  const { data: analytics } = useQuery({
    queryKey: ["analytics"],
    queryFn: () => api.getAnalytics(),
  });
  const { data: modelData } = useQuery({
    queryKey: ["model-metrics"],
    queryFn: () => api.getModelMetrics(),
  });

  const [form, setForm] = useState<PredictRequestPayload>({
    restaurant_id: 1,
    driver_id: 4,
    distance_km: 4.5,
    base_prep_time_min: 18,
    kitchen_workload: 0.55,
    prep_remaining_ratio: 1.0,
    order_item_count: 3,
    order_complexity: 2.2,
    driver_experience_months: 32,
    driver_avg_speed_kmh: 29.0,
    driver_on_time_rate: 0.94,
    traffic_level: "Moderate",
    weather_condition: "Clear",
    time_of_day: "Dinner Peak",
    is_weekend: 0,
    stage_progress: 0.0,
  });

  const [predResult, setPredResult] = useState<PredictResponse | null>(null);
  const [explainResult, setExplainResult] = useState<ExplainResponse | null>(null);

  const testModelMutation = useMutation({
    mutationFn: async (payload: PredictRequestPayload) => {
      const [p, e] = await Promise.all([api.predictEta(payload), api.explainEta(payload)]);
      return { p, e };
    },
    onSuccess: ({ p, e }) => {
      setPredResult(p);
      setExplainResult(e);
    },
  });

  const ov = analytics?.overview;
  const dnn = modelData?.metrics?.dnn_metrics;
  const meta = modelData?.metadata;

  return (
    <PageTransition className="space-y-8">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#20201E] sm:text-3xl">
          ML System Overview & Live Inference Lab
        </h1>
        <p className="mt-1 text-sm text-[#77736D]">
          Production telemetry for the trained TensorFlow Quantile DNN and independent What-If prediction evaluator.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card">
          <p className="text-xs font-medium text-[#77736D]">Active DNN Version</p>
          <p className="mt-1 text-lg font-extrabold text-[#20201E]">
            {ov?.model_version || "quickbite-dnn-v1.0.0"}
          </p>
          <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#26845B]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{meta?.trainable_params?.toLocaleString() || "—"} parameters</span>
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card">
          <p className="text-xs font-medium text-[#77736D]">Held-out Test MAE / R²</p>
          <p className="mt-1 text-2xl font-extrabold text-[#20201E] tabular-nums">
            {dnn ? `${dnn.mae} min` : "—"}
          </p>
          <p className="mt-1 text-xs text-[#77736D] tabular-nums">
            R² = {dnn ? dnn.r2 : "—"} • RMSE = {dnn ? `${dnn.rmse}m` : "—"}
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card">
          <p className="text-xs font-medium text-[#77736D]">P10–P90 Interval Coverage</p>
          <p className="mt-1 text-2xl font-extrabold text-[#26845B] tabular-nums">
            {modelData?.metrics?.prediction_interval?.observed_coverage_pct ?? "—"}%
          </p>
          <p className="mt-1 text-xs text-[#77736D]">
            Mean spread: {modelData?.metrics?.prediction_interval?.mean_width_min ?? "—"} min
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card">
          <p className="text-xs font-medium text-[#77736D]">Runtime Predictions Logged</p>
          <p className="mt-1 text-2xl font-extrabold text-[#E85D3F] tabular-nums">
            {ov?.total_runtime_predictions ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#77736D] tabular-nums">
            Avg inference latency: {ov?.avg_latency_ms ?? "—"} ms
          </p>
        </div>
      </div>

      {/* 4-Module Architecture Pipeline */}
      <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#E85D3F]" />
          <h2 className="text-base font-bold text-[#20201E]">Four-Module Architecture</h2>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              step: "Module 1",
              title: "Data & Preprocessing",
              desc: "24,290 synthetic records cleaned to 23,860; StandardScaler + OneHotEncoder.",
            },
            {
              step: "Module 2",
              title: "Feature Engineering",
              desc: "Effective prep load, distance×traffic, weather severity, driver efficiency.",
            },
            {
              step: "Module 3",
              title: "Quantile DNN",
              desc: "Entity embeddings + BatchNorm + ReLU + Dropout predicting P10, P50, P90.",
            },
            {
              step: "Module 4",
              title: "Dynamic ETA & SHAP",
              desc: "Live condition re-inference on events + SHAP KernelExplainer attributions.",
            },
          ].map((m) => (
            <div key={m.step} className="rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#E85D3F]">
                {m.step}
              </span>
              <h3 className="mt-1 text-sm font-bold text-[#20201E]">{m.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#77736D]">{m.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Independent Model What-If Evaluator */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card lg:col-span-6">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#E85D3F]" />
            <h2 className="text-base font-bold text-[#20201E]">
              What-If Runtime Model Evaluator
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#77736D]">
            Adjust delivery conditions and run live TensorFlow DNN inference + SHAP explanation.
          </p>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#77736D]">
                Route Distance ({form.distance_km} km)
              </label>
              <input
                type="range"
                min="0.8"
                max="12.0"
                step="0.2"
                value={form.distance_km}
                onChange={(e) => setForm({ ...form, distance_km: Number(e.target.value) })}
                className="mt-2 w-full accent-[#E85D3F]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#77736D]">
                Base Prep Time ({form.base_prep_time_min} min)
              </label>
              <input
                type="range"
                min="8"
                max="30"
                step="1"
                value={form.base_prep_time_min}
                onChange={(e) => setForm({ ...form, base_prep_time_min: Number(e.target.value) })}
                className="mt-2 w-full accent-[#E85D3F]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#77736D]">
                Kitchen Workload ({Math.round(form.kitchen_workload * 100)}%)
              </label>
              <input
                type="range"
                min="0.1"
                max="1.0"
                step="0.05"
                value={form.kitchen_workload}
                onChange={(e) => setForm({ ...form, kitchen_workload: Number(e.target.value) })}
                className="mt-2 w-full accent-[#E85D3F]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#77736D]">
                Driver Avg Speed ({form.driver_avg_speed_kmh} km/h)
              </label>
              <input
                type="range"
                min="16"
                max="36"
                step="1"
                value={form.driver_avg_speed_kmh}
                onChange={(e) => setForm({ ...form, driver_avg_speed_kmh: Number(e.target.value) })}
                className="mt-2 w-full accent-[#E85D3F]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#77736D]">Traffic Level</label>
              <select
                value={form.traffic_level}
                onChange={(e) =>
                  setForm({
                    ...form,
                    traffic_level: e.target.value as PredictRequestPayload["traffic_level"],
                  })
                }
                className="mt-1.5 w-full rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-2 text-sm"
              >
                <option value="Low">Low</option>
                <option value="Moderate">Moderate</option>
                <option value="High">High</option>
                <option value="Severe">Severe</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#77736D]">Weather Condition</label>
              <select
                value={form.weather_condition}
                onChange={(e) =>
                  setForm({
                    ...form,
                    weather_condition: e.target.value as PredictRequestPayload["weather_condition"],
                  })
                }
                className="mt-1.5 w-full rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-2 text-sm"
              >
                <option value="Clear">Clear</option>
                <option value="Overcast">Overcast</option>
                <option value="Light Rain">Light Rain</option>
                <option value="Heavy Rain">Heavy Rain</option>
                <option value="Foggy">Foggy</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#77736D]">Service Window</label>
              <select
                value={form.time_of_day}
                onChange={(e) =>
                  setForm({
                    ...form,
                    time_of_day: e.target.value as PredictRequestPayload["time_of_day"],
                  })
                }
                className="mt-1.5 w-full rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-2 text-sm"
              >
                <option value="Morning">Morning</option>
                <option value="Lunch Peak">Lunch Peak</option>
                <option value="Afternoon">Afternoon</option>
                <option value="Dinner Peak">Dinner Peak</option>
                <option value="Late Night">Late Night</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#77736D]">Order Items</label>
              <input
                type="number"
                min={1}
                max={12}
                value={form.order_item_count}
                onChange={(e) =>
                  setForm({ ...form, order_item_count: Math.max(1, Number(e.target.value)) })
                }
                className="mt-1.5 w-full rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={testModelMutation.isPending}
            onClick={() => testModelMutation.mutate(form)}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-[#E85D3F] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#D44D30] disabled:opacity-60"
          >
            <Play className="h-4 w-4" />
            <span>
              {testModelMutation.isPending
                ? "Running DNN + SHAP..."
                : "Run Runtime DNN Prediction & Explain"}
            </span>
          </button>
        </div>

        {/* Result & SHAP Panel */}
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card lg:col-span-6">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#26845B]" />
            <h2 className="text-base font-bold text-[#20201E]">Inference Output & SHAP Trace</h2>
          </div>

          {!predResult ? (
            <div className="flex h-72 flex-col items-center justify-center text-center">
              <Sparkles className="h-8 w-8 text-[#E85D3F]" />
              <p className="mt-3 text-sm font-semibold text-[#20201E]">
                Click "Run Runtime DNN Prediction & Explain"
              </p>
              <p className="mt-1 max-w-sm text-xs text-[#77736D]">
                Executes `/predict` and `/explain` against the trained Keras model and logs the result into Prediction History.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              <div className="grid grid-cols-3 gap-3 rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] p-4 text-center">
                <div>
                  <p className="text-[11px] font-semibold text-[#77736D]">P10 Optimistic</p>
                  <p className="mt-1 text-xl font-extrabold text-[#26845B] tabular-nums">
                    {predResult.p10_min} min
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-[#77736D]">P50 Median ETA</p>
                  <p className="mt-1 text-2xl font-extrabold text-[#20201E] tabular-nums">
                    {predResult.p50_min} min
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-[#77736D]">P90 Conservative</p>
                  <p className="mt-1 text-xl font-extrabold text-[#E85D3F] tabular-nums">
                    {predResult.p90_min} min
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-[#77736D]">
                <span>Model: <strong className="text-[#20201E]">{predResult.model_version}</strong></span>
                <span>Inference latency: <strong className="text-[#20201E] tabular-nums">{predResult.latency_ms} ms</strong></span>
              </div>

              {explainResult && (
                <div>
                  <p className="text-xs leading-relaxed text-[#77736D]">{explainResult.summary}</p>
                  <div className="mt-3 h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={explainResult.contributions}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 20, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" horizontal={false} />
                        <XAxis type="number" tick={{ fontSize: 11, fill: "#77736D" }} unit="m" />
                        <YAxis dataKey="factor" type="category" width={125} tick={{ fontSize: 11, fill: "#20201E" }} />
                        <Tooltip />
                        <ReferenceLine x={0} stroke="#77736D" />
                        <Bar dataKey="impact_min" name="SHAP Impact (min)" radius={[4, 4, 4, 4]}>
                          {explainResult.contributions.map((entry, idx) => (
                            <Cell key={idx} fill={entry.impact_min >= 0 ? "#E85D3F" : "#26845B"} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
};
