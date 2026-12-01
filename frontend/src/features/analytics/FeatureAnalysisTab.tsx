import React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { api } from "../../services/api";
import { PageTransition } from "../../components/MotionPrimitives";

export const FeatureAnalysisTab: React.FC = () => {
  const { data: analytics } = useQuery({
    queryKey: ["analytics"],
    queryFn: () => api.getAnalytics(),
  });
  const { data: modelData } = useQuery({
    queryKey: ["model-metrics"],
    queryFn: () => api.getModelMetrics(),
  });

  const dist = analytics?.feature_distributions;
  const globalShap = modelData?.shap_global?.global_importance || [];

  if (!dist) {
    return <div className="h-80 animate-pulse rounded-2xl border border-[#EAE7E2] bg-white" />;
  }

  return (
    <PageTransition className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#20201E]">
          Module 2: Context-Aware Feature Analysis & Global SHAP
        </h1>
        <p className="mt-1 text-sm text-[#77736D]">
          Empirical feature relationships from 23,860 cleaned records paired with SHAP KernelExplainer feature importance.
        </p>
      </div>

      {/* Global SHAP + Correlations */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
          <h2 className="text-base font-bold text-[#20201E]">Global SHAP Feature Importance (|SHAP| min)</h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={globalShap.slice(0, 10)} layout="vertical" margin={{ left: 30, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: "#77736D" }} unit="m" />
                <YAxis dataKey="feature" type="category" width={145} tick={{ fontSize: 11, fill: "#20201E" }} />
                <Tooltip />
                <Bar dataKey="mean_abs_shap_min" name="Mean |SHAP| (min)" fill="#E85D3F" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
          <h2 className="text-base font-bold text-[#20201E]">Pearson Correlation with Delivery Duration</h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dist.target_correlations} layout="vertical" margin={{ left: 30, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" horizontal={false} />
                <XAxis type="number" domain={[-0.4, 0.8]} tick={{ fontSize: 11, fill: "#77736D" }} />
                <YAxis dataKey="feature" type="category" width={155} tick={{ fontSize: 10, fill: "#20201E" }} />
                <Tooltip />
                <Bar dataKey="correlation" name="Correlation (r)" fill="#20201E" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Distance, Traffic, Weather, Kitchen Workload */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
          <h2 className="text-base font-bold text-[#20201E]">Route Distance vs Average ETA</h2>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dist.by_distance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: "#77736D" }} />
                <YAxis tick={{ fontSize: 11, fill: "#77736D" }} unit="m" />
                <Tooltip />
                <Bar dataKey="avg_eta_min" name="Avg ETA (min)" fill="#E85D3F" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
          <h2 className="text-base font-bold text-[#20201E]">Traffic Level Impact on ETA</h2>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dist.by_traffic}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" />
                <XAxis dataKey="traffic_level" tick={{ fontSize: 11, fill: "#77736D" }} />
                <YAxis tick={{ fontSize: 11, fill: "#77736D" }} unit="m" />
                <Tooltip />
                <Bar dataKey="avg_eta_min" name="Avg ETA (min)" fill="#D99A31" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
          <h2 className="text-base font-bold text-[#20201E]">Weather Condition Impact on ETA</h2>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dist.by_weather}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" />
                <XAxis dataKey="weather_condition" tick={{ fontSize: 11, fill: "#77736D" }} />
                <YAxis tick={{ fontSize: 11, fill: "#77736D" }} unit="m" />
                <Tooltip />
                <Bar dataKey="avg_eta_min" name="Avg ETA (min)" fill="#26845B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
          <h2 className="text-base font-bold text-[#20201E]">Kitchen Workload vs Average ETA</h2>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dist.by_kitchen_workload}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: "#77736D" }} />
                <YAxis tick={{ fontSize: 11, fill: "#77736D" }} unit="m" />
                <Tooltip />
                <Bar dataKey="avg_eta_min" name="Avg ETA (min)" fill="#20201E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </PageTransition>
  );
};
