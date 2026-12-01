import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Download, Activity, Server } from "lucide-react";
import { api } from "../../services/api";
import { useAppState } from "../../hooks/useAppState";
import { MapLibreView } from "../../components/MapLibreView";
import { PageTransition } from "../../components/MotionPrimitives";

export const DeliveryInsightsTab: React.FC = () => {
  const { authToken, loginWithCredentials } = useAppState();
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const { data: analytics, isLoading } = useQuery({
    queryKey: ["analytics"],
    queryFn: () => api.getAnalytics(),
  });

  const { data: providersHealth } = useQuery({
    queryKey: ["providers-health"],
    queryFn: () => api.getProvidersHealth(),
  });

  const handleExportSnapshot = async () => {
    setExportStatus("Exporting snapshot...");
    try {
      let token = authToken;
      if (!token) {
        await loginWithCredentials("admin@quickbite.demo", "demo123");
        token = window.localStorage?.getItem("qb_auth_token");
      }
      const data = await api.exportAdminData(token || "");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `quickbite-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setExportStatus(`Exported ${data.orders_count} orders & ${data.predictions_count} predictions.`);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : "Export failed.");
    }
  };

  if (isLoading || !analytics?.delivery_insights) {
    return <div className="h-80 animate-pulse rounded-2xl border border-[#EAE7E2] bg-white" />;
  }

  const overview = analytics.overview || {};
  const { restaurants, drivers, recent_reports, active_deliveries_map = [], provider_logs = [] } =
    analytics.delivery_insights;

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#20201E]">Operational Delivery Insights</h1>
          <p className="mt-1 text-sm text-[#77736D]">
            Live delivery fleet telemetry, provider freshness, kitchen workload, and completed ETA accuracy.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {exportStatus && <span className="text-xs font-medium text-[#26845B]">{exportStatus}</span>}
          <button
            type="button"
            onClick={handleExportSnapshot}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#20201E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#353532]"
          >
            <Download className="h-3.5 w-3.5 text-[#E85D3F]" />
            <span>Export Snapshot JSON</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-4 shadow-card">
          <p className="text-xs font-medium text-[#77736D]">On-Time P10–P90 Rate</p>
          <p className="mt-1 text-2xl font-bold text-[#26845B] tabular-nums">
            {overview.on_time_delivery_rate_pct !== null && overview.on_time_delivery_rate_pct !== undefined
              ? `${overview.on_time_delivery_rate_pct}%`
              : "Pending"}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-4 shadow-card">
          <p className="text-xs font-medium text-[#77736D]">Live Delivery MAE</p>
          <p className="mt-1 text-2xl font-bold text-[#20201E] tabular-nums">
            {overview.live_mae_min ?? "—"} min
          </p>
        </div>
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-4 shadow-card">
          <p className="text-xs font-medium text-[#77736D]">Active Deliveries</p>
          <p className="mt-1 text-2xl font-bold text-[#E85D3F] tabular-nums">
            {overview.active_orders ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-4 shadow-card">
          <p className="text-xs font-medium text-[#77736D]">Completed Deliveries</p>
          <p className="mt-1 text-2xl font-bold text-[#20201E] tabular-nums">
            {overview.delivered_orders ?? 0}
          </p>
        </div>
      </div>

      {/* Active Deliveries Live Map + External Provider Health */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="inline-flex items-center gap-1.5 text-base font-bold text-[#20201E]">
              <Activity className="h-4 w-4 text-[#E85D3F]" />
              <span>Active Deliveries Map ({active_deliveries_map.length})</span>
            </h2>
            <span className="text-xs text-[#77736D]">Courier coordinates & live ETA</span>
          </div>
          <MapLibreView
            activeDeliveries={active_deliveries_map.map(
              (d: {
                order_id: number;
                order_code: string;
                restaurant_name: string;
                driver_lat: number;
                driver_lng: number;
                status: string;
                remaining_eta_min: number;
              }) => ({
                ...d,
                current_remaining_eta_min: d.remaining_eta_min,
              })
            )}
            heightClass="h-64"
          />
        </div>

        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card lg:col-span-5">
          <h2 className="inline-flex items-center gap-1.5 text-base font-bold text-[#20201E]">
            <Server className="h-4 w-4 text-[#26845B]" />
            <span>Geospatial & Weather Provider Health</span>
          </h2>
          {providersHealth?.providers ? (
            <div className="mt-3 space-y-2 text-xs">
              {Object.entries(providersHealth.providers).map(([key, info]) => {
                const entry = info as { mode?: string; configured?: boolean; enabled?: boolean };
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-2"
                  >
                    <span className="font-semibold capitalize text-[#20201E]">
                      {key.replace("_", " ")}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#77736D]">
                      {entry.mode || (entry.enabled ? "active" : "fallback")}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}

          {provider_logs.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-semibold text-[#77736D]">Recent Provider API Calls</p>
              <div className="mt-2 max-h-32 space-y-1 overflow-y-auto text-[11px]">
                {provider_logs.slice(0, 6).map(
                  (log: {
                    id: number;
                    provider: string;
                    endpoint: string;
                    success: boolean;
                    cache_hit: boolean;
                    latency_ms: number;
                  }) => (
                    <div key={log.id} className="flex items-center justify-between text-[#77736D]">
                      <span>
                        {log.provider} • {log.endpoint}
                      </span>
                      <span className="tabular-nums">
                        {log.cache_hit ? "cache" : `${log.latency_ms.toFixed(0)}ms`} •{" "}
                        <strong className={log.success ? "text-[#26845B]" : "text-[#E85D3F]"}>
                          {log.success ? "OK" : "ERR"}
                        </strong>
                      </span>
                    </div>
                  )
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Completed Delivery Reports Summary */}
      <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
        <h2 className="text-base font-bold text-[#20201E]">Recent Completed Delivery Accuracy</h2>
        {recent_reports.length === 0 ? (
          <p className="mt-2 text-sm text-[#77736D]">No completed deliveries yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#EAE7E2] text-[#77736D]">
                  <th className="py-2 pr-4 font-semibold">Order</th>
                  <th className="py-2 pr-4 font-semibold">Initial ETA</th>
                  <th className="py-2 pr-4 font-semibold">Final Projected</th>
                  <th className="py-2 pr-4 font-semibold">Actual Duration</th>
                  <th className="py-2 pr-4 font-semibold">Abs Error</th>
                  <th className="py-2 pr-4 font-semibold">P10–P90 Hit</th>
                  <th className="py-2 text-right font-semibold">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE7E2]">
                {recent_reports.map(
                  (r: {
                    order_id: number;
                    order_code: string;
                    initial_eta: number;
                    final_eta: number;
                    actual: number;
                    abs_error: number;
                    within_interval: boolean;
                  }) => (
                    <tr key={r.order_id}>
                      <td className="py-2.5 pr-4 font-bold text-[#20201E]">{r.order_code}</td>
                      <td className="py-2.5 pr-4 tabular-nums">{r.initial_eta.toFixed(1)} min</td>
                      <td className="py-2.5 pr-4 tabular-nums">{r.final_eta.toFixed(1)} min</td>
                      <td className="py-2.5 pr-4 font-semibold text-[#26845B] tabular-nums">
                        {r.actual.toFixed(1)} min
                      </td>
                      <td className="py-2.5 pr-4 tabular-nums">{r.abs_error.toFixed(1)} min</td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${
                            r.within_interval
                              ? "bg-[#EAF6F0] text-[#26845B]"
                              : "bg-[#FDF6E7] text-[#D99A31]"
                          }`}
                        >
                          {r.within_interval ? "Within window" : "Outside"}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <Link
                          to={`/orders/${r.order_id}/report`}
                          className="font-semibold text-[#E85D3F] hover:underline"
                        >
                          Open →
                        </Link>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Restaurants & Drivers */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
          <h2 className="text-base font-bold text-[#20201E]">Kitchen Workload & Prep Profiles</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#EAE7E2] text-[#77736D]">
                  <th className="py-2 pr-3 font-semibold">Restaurant</th>
                  <th className="py-2 pr-3 font-semibold">Cuisine</th>
                  <th className="py-2 pr-3 font-semibold">Base Prep</th>
                  <th className="py-2 font-semibold">Workload</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE7E2]">
                {restaurants.map(
                  (r: {
                    id: number;
                    name: string;
                    cuisine: string;
                    avg_prep_time_min: number;
                    kitchen_workload_pct: number;
                  }) => (
                    <tr key={r.id}>
                      <td className="py-2 pr-3 font-semibold text-[#20201E]">{r.name}</td>
                      <td className="py-2 pr-3 text-[#77736D]">{r.cuisine}</td>
                      <td className="py-2 pr-3 tabular-nums">{r.avg_prep_time_min} min</td>
                      <td className="py-2 tabular-nums font-semibold text-[#E85D3F]">
                        {r.kitchen_workload_pct}%
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
          <h2 className="text-base font-bold text-[#20201E]">Active Courier Fleet Profiles</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#EAE7E2] text-[#77736D]">
                  <th className="py-2 pr-3 font-semibold">Courier</th>
                  <th className="py-2 pr-3 font-semibold">Vehicle</th>
                  <th className="py-2 pr-3 font-semibold">Avg Speed</th>
                  <th className="py-2 font-semibold">On-Time Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE7E2]">
                {drivers.map(
                  (d: {
                    id: number;
                    name: string;
                    vehicle_type: string;
                    avg_speed_kmh: number;
                    on_time_rate_pct: number;
                  }) => (
                    <tr key={d.id}>
                      <td className="py-2 pr-3 font-semibold text-[#20201E]">{d.name}</td>
                      <td className="py-2 pr-3 text-[#77736D]">{d.vehicle_type}</td>
                      <td className="py-2 pr-3 tabular-nums">{d.avg_speed_kmh} km/h</td>
                      <td className="py-2 tabular-nums font-semibold text-[#26845B]">
                        {d.on_time_rate_pct}%
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </PageTransition>
  );
};
