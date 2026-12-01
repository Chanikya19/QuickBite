import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Cpu } from "lucide-react";
import { api } from "../../api/client";
import { useQuickBiteState } from "../../hooks/useQuickBiteState";
import { PageTransition, SkeletonBlock, StaggerItem } from "../../components/MotionPrimitives";

export function MyOrdersPage() {
  const { setSelectedOrderId } = useQuickBiteState();
  const ordersQuery = useQuery({
    queryKey: ["orders"],
    queryFn: api.listOrders,
  });

  return (
    <PageTransition>
      <div className="space-y-5">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-secondary hover:text-ink no-underline"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          Back to restaurants
        </Link>

        <div>
          <h1 className="text-2xl font-medium tracking-tight text-ink">My orders</h1>
          <p className="mt-1 text-sm text-secondary">
            Compare model-predicted ETA against simulated delivery completion time.
          </p>
        </div>

        <div className="space-y-3">
          {ordersQuery.isLoading ? (
            <>
              <SkeletonBlock className="h-24 w-full" />
              <SkeletonBlock className="h-24 w-full" />
            </>
          ) : (ordersQuery.data || []).length === 0 ? (
            <div className="rounded-card border border-border bg-surface p-6 text-center text-sm text-secondary">
              No orders placed yet.
            </div>
          ) : (
            (ordersQuery.data || []).map((order, idx) => (
              <StaggerItem key={order.id} index={idx}>
                <div className="rounded-card border border-border bg-surface p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-muted tabular-nums">
                        {order.id} · {order.zone}
                      </div>
                      <div className="mt-0.5 text-base font-medium text-ink">
                        {order.restaurant_name}
                      </div>
                      <div className="mt-1 text-xs text-secondary tabular-nums">
                        Predicted: {order.initial_eta_min} min ·{" "}
                        {order.actual_delivery_min !== null
                          ? `Actual (simulated): ${order.actual_delivery_min} min`
                          : `Live ETA: ${order.current_eta_min} min`}
                      </div>
                    </div>
                    <span
                      className={`rounded-control px-2.5 py-1 text-xs font-medium ${
                        order.stage === "Delivered"
                          ? "bg-accent-tint text-accent-tint-text"
                          : "border border-border bg-bg text-ink"
                      }`}
                    >
                      {order.stage}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                    <Link
                      to={`/order/${order.id}/track`}
                      onClick={() => setSelectedOrderId(order.id)}
                      className="rounded-control border border-border bg-bg px-3 py-1.5 text-xs font-medium text-ink no-underline hover:border-accent"
                    >
                      {order.stage === "Delivered" ? "View summary" : "Track"}
                    </Link>
                    <Link
                      to={`/behind-the-scenes?orderId=${encodeURIComponent(order.id)}`}
                      onClick={() => setSelectedOrderId(order.id)}
                      className="inline-flex items-center gap-1 rounded-control border border-border bg-bg px-3 py-1.5 text-xs font-medium text-ink no-underline hover:border-accent"
                    >
                      <Cpu className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                      How was this calculated?
                    </Link>
                  </div>
                </div>
              </StaggerItem>
            ))
          )}
        </div>
      </div>
    </PageTransition>
  );
}
