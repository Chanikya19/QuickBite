import React from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { api } from "../api/client";
import { PageTransition, SkeletonBlock } from "../components/MotionPrimitives";

export function JourneyReportPage() {
  const { id } = useParams();
  const orderId = id || "";

  const orderQuery = useQuery({
    queryKey: ["partner-order", orderId],
    queryFn: () => api.trackOrder(orderId),
    enabled: Boolean(orderId),
  });

  if (orderQuery.isLoading || !orderQuery.data) {
    return <SkeletonBlock className="h-56 w-full" />;
  }

  const order = orderQuery.data;
  const errMin =
    order.actual_delivery_min !== null && order.actual_delivery_min !== undefined
      ? (order.actual_delivery_min - order.initial_p50_min).toFixed(1)
      : null;

  return (
    <PageTransition>
      <div className="mx-auto max-w-3xl space-y-5">
        <Link
          to={`/orders/${encodeURIComponent(order.id)}/track`}
          className="inline-flex items-center gap-1.5 text-sm text-secondary hover:text-ink no-underline"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          Back to live tracking
        </Link>

        <div className="rounded-card border border-border bg-surface p-6 space-y-4">
          <div className="text-xs font-medium text-warning-text">{order.workflow_label}</div>
          <h1 className="text-2xl font-medium tracking-tight text-ink">
            Delivery journey report · {order.id}
          </h1>

          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-control border border-border bg-bg p-3">
              <div className="text-muted">Initial DNN P50</div>
              <div className="mt-1 text-xl font-medium text-ink tabular-nums">
                {order.initial_p50_min.toFixed(1)} min
              </div>
            </div>
            <div className="rounded-control border border-border bg-bg p-3">
              <div className="text-muted">Simulated actual time</div>
              <div className="mt-1 text-xl font-medium text-ink tabular-nums">
                {order.actual_delivery_min !== null && order.actual_delivery_min !== undefined
                  ? `${order.actual_delivery_min.toFixed(1)} min`
                  : "In progress"}
              </div>
            </div>
            <div className="rounded-control border border-border bg-bg p-3">
              <div className="text-muted">Prediction delta</div>
              <div className="mt-1 text-xl font-medium text-ink tabular-nums">
                {errMin !== null ? `${Number(errMin) > 0 ? "+" : ""}${errMin} min` : "—"}
              </div>
            </div>
          </div>

          <div className="text-xs text-secondary">
            Route distance: {order.road_distance_km ?? "—"} km · Route provider: {order.route_provider ?? "—"} ·{" "}
            {order.model_trust}
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
