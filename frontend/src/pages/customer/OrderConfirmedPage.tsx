import React, { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Cpu } from "lucide-react";
import { api } from "../../api/client";
import { useQuickBiteState } from "../../hooks/useQuickBiteState";
import { AnimatedNumber, PageTransition, SkeletonBlock } from "../../components/MotionPrimitives";
import { DriverCard } from "../../components/DriverCard";

export function OrderConfirmedPage() {
  const { id } = useParams();
  const orderId = id || "";
  const { setSelectedOrderId } = useQuickBiteState();

  useEffect(() => {
    if (orderId) setSelectedOrderId(orderId);
  }, [orderId, setSelectedOrderId]);

  const orderQuery = useQuery({
    queryKey: ["order", orderId],
    queryFn: () => api.getOrder(orderId),
    enabled: Boolean(orderId),
  });

  if (orderQuery.isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-44 w-full" />
        <SkeletonBlock className="h-24 w-full" />
      </div>
    );
  }

  if (orderQuery.isError || !orderQuery.data) {
    return (
      <div className="rounded-card border border-border bg-danger-bg p-4 text-sm text-danger-text">
        Could not load order {orderId}.
      </div>
    );
  }

  const order = orderQuery.data;

  return (
    <PageTransition>
      <div className="space-y-5">
        <div className="rounded-card border border-border bg-surface p-6 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-accent-tint text-accent-tint-text">
            <CheckCircle2 className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <div className="mt-3 text-xs font-medium text-secondary">
            Order {order.id} confirmed · {order.restaurant_name}
          </div>

          <div className="mt-3 flex items-baseline justify-center gap-1.5">
            <span
              data-testid="confirmed-eta-value"
              className="text-4xl font-medium tracking-tight text-ink tabular-nums"
            >
              <AnimatedNumber value={order.current_eta_min} durationMs={600} />
            </span>
            <span className="text-xl font-medium text-secondary">min</span>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
            <span className="rounded-control border border-border bg-bg px-2.5 py-1 font-medium text-ink tabular-nums">
              Window: {order.eta_label}
            </span>
            <span className="rounded-control border border-border bg-accent-tint px-2.5 py-1 font-medium text-accent-tint-text">
              {order.confidence}
            </span>
            <span className="rounded-control border border-border bg-bg px-2.5 py-1 text-secondary">
              {order.tier}
            </span>
          </div>

          <p className="mt-3 text-xs text-secondary">{order.reason}</p>
        </div>

        <div>
          <div className="mb-2 text-xs font-medium text-secondary">Assigned driver</div>
          <DriverCard driver={order.driver} />
        </div>

        <div className="space-y-2.5">
          <Link
            to={`/order/${order.id}/track`}
            data-testid="track-delivery-link"
            className="block w-full rounded-control bg-accent px-4 py-3 text-center text-sm font-medium text-accent-on no-underline hover:bg-accent-hover transition-colors"
          >
            Track delivery
          </Link>
          <Link
            to={`/behind-the-scenes?orderId=${encodeURIComponent(order.id)}`}
            data-testid="see-how-calculated-link"
            className="flex w-full items-center justify-center gap-1.5 rounded-control border border-border bg-surface px-4 py-3 text-sm font-medium text-ink no-underline hover:border-accent transition-colors"
          >
            <Cpu className="h-4 w-4 text-accent" strokeWidth={1.5} />
            See how this ETA was calculated
          </Link>
        </div>
      </div>
    </PageTransition>
  );
}
