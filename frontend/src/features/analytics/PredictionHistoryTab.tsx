import React from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../services/api";
import { PageTransition } from "../../components/MotionPrimitives";

export const PredictionHistoryTab: React.FC = () => {
  const { data: analytics, isLoading } = useQuery({
    queryKey: ["analytics"],
    queryFn: () => api.getAnalytics(),
  });

  if (isLoading) {
    return <div className="h-72 animate-pulse rounded-2xl border border-[#EAE7E2] bg-white" />;
  }

  const rows = analytics?.prediction_history || [];

  return (
    <PageTransition className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#20201E]">Runtime Prediction History</h1>
        <p className="mt-1 text-sm text-[#77736D]">
          Audit log of every TensorFlow DNN quantile inference persisted in SQLite ({rows.length} recent calls).
        </p>
      </div>

      <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#EAE7E2] text-[#77736D]">
                <th className="py-2.5 pr-4 font-semibold">Source</th>
                <th className="py-2.5 pr-4 font-semibold">Order / Context</th>
                <th className="py-2.5 pr-4 font-semibold">Distance</th>
                <th className="py-2.5 pr-4 font-semibold">Traffic / Weather</th>
                <th className="py-2.5 pr-4 font-semibold">P10</th>
                <th className="py-2.5 pr-4 font-semibold">P50 (ETA)</th>
                <th className="py-2.5 pr-4 font-semibold">P90</th>
                <th className="py-2.5 text-right font-semibold">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE7E2]">
              {rows.map(
                (p: {
                  id: number;
                  order_code: string;
                  trigger_source: string;
                  distance_km: number;
                  traffic_level: string;
                  weather_condition: string;
                  p10_min: number;
                  p50_min: number;
                  p90_min: number;
                  latency_ms: number;
                }) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-4">
                      <span className="rounded-full bg-[#FAF9F6] px-2.5 py-0.5 font-semibold text-[#20201E]">
                        {p.trigger_source}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-semibold text-[#20201E]">{p.order_code}</td>
                    <td className="py-2.5 pr-4 tabular-nums">{Number(p.distance_km).toFixed(1)} km</td>
                    <td className="py-2.5 pr-4 text-[#77736D]">
                      {p.traffic_level} • {p.weather_condition}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums text-[#26845B]">{p.p10_min}m</td>
                    <td className="py-2.5 pr-4 font-bold tabular-nums text-[#20201E]">{p.p50_min}m</td>
                    <td className="py-2.5 pr-4 tabular-nums text-[#E85D3F]">{p.p90_min}m</td>
                    <td className="py-2.5 text-right tabular-nums text-[#77736D]">
                      {p.latency_ms} ms
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
      </div>
    </PageTransition>
  );
};
