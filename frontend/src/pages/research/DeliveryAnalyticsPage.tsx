import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
import { PageTransition, SkeletonBlock } from "../../components/MotionPrimitives";
import { ResearchNav } from "../../components/ResearchNav";

export function DeliveryAnalyticsPage() {
  const q = useQuery({ queryKey: ["analytics-deliveries"], queryFn: api.getDeliveryAnalytics });

  if (q.isLoading || !q.data) {
    return (
      <div>
        <ResearchNav />
        <SkeletonBlock className="h-64 w-full" />
      </div>
    );
  }

  const d = q.data;
  return (
    <PageTransition>
      <div className="space-y-6">
        <ResearchNav />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-medium tracking-tight text-ink">Delivery & route analytics</h1>
            <p className="mt-1 text-sm text-secondary">{d.label}</p>
          </div>
          <span className="rounded-control bg-warning-bg px-3 py-1.5 text-xs font-medium text-warning-text">
            Simulated partner deliveries only
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-4 text-xs">
          <div className="rounded-card border border-border bg-surface p-4">
            <div className="text-muted">Simulated orders</div>
            <div className="mt-1 text-2xl font-medium text-ink tabular-nums">{d.total_simulated_orders}</div>
          </div>
          <div className="rounded-card border border-border bg-surface p-4">
            <div className="text-muted">Delivered</div>
            <div className="mt-1 text-2xl font-medium text-ink tabular-nums">{d.delivered_count}</div>
          </div>
          <div className="rounded-card border border-border bg-surface p-4">
            <div className="text-muted">Avg predicted P50</div>
            <div className="mt-1 text-2xl font-medium text-ink tabular-nums">
              {d.avg_predicted_p50_min ? `${d.avg_predicted_p50_min} min` : "—"}
            </div>
          </div>
          <div className="rounded-card border border-border bg-surface p-4">
            <div className="text-muted">Within P90 on-time</div>
            <div className="mt-1 text-2xl font-medium text-ink tabular-nums">
              {d.within_p90_on_time_pct !== null ? `${d.within_p90_on_time_pct}%` : "—"}
            </div>
          </div>
        </div>

        <div className="rounded-card border border-border bg-surface p-5">
          <h2 className="text-base font-medium text-ink">Simulated partner order log</h2>
          {d.orders.length === 0 ? (
            <p className="mt-2 text-xs text-secondary">
              No simulated partner deliveries yet. Search Soho London or Cambridge UK and place a Mode A partner order.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-control border border-border">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="border-b border-border bg-bg text-secondary">
                  <tr>
                    <th className="px-3 py-2 font-medium">Order</th>
                    <th className="px-3 py-2 font-medium">Partner</th>
                    <th className="px-3 py-2 font-medium">Stage</th>
                    <th className="px-3 py-2 font-medium">Predicted P50</th>
                    <th className="px-3 py-2 font-medium">Simulated actual</th>
                    <th className="px-3 py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {d.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="px-3 py-2 font-medium text-ink">{o.id}</td>
                      <td className="px-3 py-2 text-secondary">{o.restaurant_name}</td>
                      <td className="px-3 py-2 text-ink">{o.stage}</td>
                      <td className="px-3 py-2 text-ink">{o.initial_p50_min.toFixed(1)} min</td>
                      <td className="px-3 py-2 text-ink">{o.actual_delivery_min ? `${o.actual_delivery_min.toFixed(1)} min` : "In progress"}</td>
                      <td className="px-3 py-2">
                        <Link to={`/orders/${encodeURIComponent(o.id)}/track`} className="text-accent-text underline">
                          Track / Report
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
}
