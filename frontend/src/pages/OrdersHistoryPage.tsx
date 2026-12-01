import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Clock, FileBarChart, Receipt, ShoppingBag } from "lucide-react";
import { api } from "../api/client";
import { formatMoney } from "../hooks/useQuickBiteState";
import { PageTransition, SkeletonBlock } from "../components/MotionPrimitives";

function formatPaymentLabel(method?: string | null): string {
  switch (method) {
    case "apple_pay_demo":
      return "Apple Pay (demo)";
    case "upi_demo":
      return "UPI (demo)";
    case "pay_on_delivery_demo":
      return "Pay on delivery";
    case "card_demo":
    default:
      return "Card (demo)";
  }
}

export function OrdersHistoryPage() {
  const ordersQuery = useQuery({ queryKey: ["orders"], queryFn: api.listOrders });

  if (ordersQuery.isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-28 w-full" />
        <SkeletonBlock className="h-44 w-full" />
      </div>
    );
  }

  const orders = ordersQuery.data?.orders || [];

  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium tracking-tight text-ink">Your orders</h1>
            <p className="mt-1 text-sm text-secondary">
              Track active simulated partner deliveries, payment receipts, and post-journey DNN accuracy reports.
            </p>
          </div>
          <Link
            to="/nearby"
            className="inline-flex items-center gap-1.5 rounded-control bg-accent px-4 py-2 text-xs font-medium text-accent-on no-underline hover:bg-accent-hover"
          >
            <ShoppingBag className="h-3.5 w-3.5" strokeWidth={1.75} />
            Order food
          </Link>
        </div>

        {orders.length === 0 ? (
          <div className="rounded-card border border-border bg-surface p-10 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-card bg-accent-tint text-accent">
              <Receipt className="h-6 w-6" strokeWidth={1.5} />
            </div>
            <h2 className="text-base font-medium text-ink">No simulated orders yet</h2>
            <p className="mx-auto max-w-md text-xs text-secondary leading-relaxed">
              Search Soho, London or Mill Road, Cambridge to discover our demo partner restaurants, add dishes to your cart, and experience the full checkout & live tracking workflow.
            </p>
            <Link
              to="/"
              className="mt-2 inline-block rounded-control bg-accent px-4 py-2 text-xs font-medium text-accent-on no-underline"
            >
              Pick a location
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((o) => {
              const delivered = o.stage === "Delivered";
              return (
                <div
                  key={o.id}
                  className="rounded-card border border-border bg-surface p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-ink">{o.restaurant_name}</span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-control px-2 py-0.5 text-[11px] font-medium ${
                          delivered ? "bg-success-bg text-success" : "bg-accent-tint text-accent-text"
                        }`}
                      >
                        {delivered ? (
                          <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} />
                        ) : (
                          <Clock className="h-3 w-3" strokeWidth={1.75} />
                        )}
                        {o.stage}
                      </span>
                      <span className="text-xs text-muted tabular-nums">{o.id}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-secondary tabular-nums">
                      {o.customer_address_label && <span className="truncate max-w-xs">{o.customer_address_label}</span>}
                      <span>·</span>
                      <span>
                        {delivered && o.actual_delivery_min != null
                          ? `Delivered in ${o.actual_delivery_min.toFixed(1)} min (P50 ${o.initial_p50_min.toFixed(1)}m)`
                          : `${o.current_eta_min} min remaining (P50 ${o.initial_p50_min.toFixed(1)}m)`}
                      </span>
                      {o.total_amount != null && (
                        <>
                          <span>·</span>
                          <span className="font-medium text-ink">{formatMoney(o.total_amount, "GBP")}</span>
                          <span>({formatPaymentLabel(o.payment_method)})</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/orders/${encodeURIComponent(o.id)}/report`}
                      className="inline-flex items-center gap-1 rounded-control border border-border bg-bg px-3 py-1.5 text-xs font-medium text-ink no-underline hover:border-accent"
                    >
                      <FileBarChart className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                      Report
                    </Link>
                    <Link
                      to={`/orders/${encodeURIComponent(o.id)}/track`}
                      className="inline-flex items-center gap-1 rounded-control bg-accent px-3 py-1.5 text-xs font-medium text-accent-on no-underline hover:bg-accent-hover"
                    >
                      <span>{delivered ? "View Details" : "Track Live"}</span>
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PageTransition>
  );
}
