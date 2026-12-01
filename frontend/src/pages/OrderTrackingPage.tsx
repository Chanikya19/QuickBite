import React from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bike,
  CheckCircle2,
  CloudRain,
  Cpu,
  CreditCard,
  FastForward,
  FileBarChart,
  Info,
  MapPin,
  Receipt,
  Star,
  TrafficCone,
} from "lucide-react";
import { api } from "../api/client";
import { formatMoney } from "../hooks/useQuickBiteState";
import { useTheme } from "../hooks/useTheme";
import { AnimatedNumber, PageTransition, SkeletonBlock } from "../components/MotionPrimitives";
import { MapLibreMap } from "../components/MapLibreMap";

const STAGES = ["Placed", "Preparing", "Picked up", "On the way", "Arriving", "Delivered"];

function formatPayBadge(method?: string | null, last4?: string | null): string {
  switch (method) {
    case "apple_pay_demo":
      return "Apple Pay (demo)";
    case "upi_demo":
      return "UPI (demo)";
    case "pay_on_delivery_demo":
      return "Pay on delivery";
    case "card_demo":
    default:
      return last4 ? `Card •••• ${last4} (demo)` : "Card (demo)";
  }
}

export function OrderTrackingPage() {
  const { id } = useParams();
  const orderId = id || "";
  const queryClient = useQueryClient();
  const { tokens } = useTheme();

  const metaQuery = useQuery({ queryKey: ["meta"], queryFn: api.getMeta });
  const orderQuery = useQuery({
    queryKey: ["partner-order", orderId],
    queryFn: () => api.trackOrder(orderId),
    enabled: Boolean(orderId),
  });

  const o = orderQuery.data;
  const routeQuery = useQuery({
    queryKey: ["order-route", o?.restaurant_lat, o?.restaurant_lon, o?.customer_lat, o?.customer_lon],
    queryFn: () =>
      api.getRoute(o!.restaurant_lat!, o!.restaurant_lon!, o!.customer_lat, o!.customer_lon),
    enabled: Boolean(o?.restaurant_lat != null && o?.restaurant_lon != null),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["partner-order", orderId] });
    queryClient.invalidateQueries({ queryKey: ["orders"] });
  };

  const advMutation = useMutation({
    mutationFn: () => api.advanceOrder(orderId),
    onSuccess: invalidate,
  });

  const evMutation = useMutation({
    mutationFn: (ev: string) => api.injectOrderEvent(orderId, ev),
    onSuccess: invalidate,
  });

  if (orderQuery.isLoading || !orderQuery.data) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-44 w-full" />
        <SkeletonBlock className="h-72 w-full" />
      </div>
    );
  }

  const order = orderQuery.data;
  const stageIdx = Math.max(0, STAGES.indexOf(order.stage));
  const progress = stageIdx / (STAGES.length - 1);
  const styleUrl = metaQuery.data?.openfreemap_style_url || "https://tiles.openfreemap.org/styles/liberty";

  const markers =
    order.restaurant_lat != null && order.restaurant_lon != null
      ? [
          {
            id: order.restaurant_id,
            name: order.restaurant_name,
            latitude: order.restaurant_lat,
            longitude: order.restaurant_lon,
            isPartner: true,
            subtitle: "Pickup kitchen",
          },
        ]
      : [];

  return (
    <PageTransition>
      <div className="space-y-5">
        <div className="rounded-card border border-warning bg-warning-bg px-4 py-3 text-xs text-warning-text flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">{order.workflow_label}</span>
          <span>{order.reestimate_note}</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-secondary">
              <span className="font-medium text-ink">{order.id}</span>
              <span>·</span>
              <span>{order.restaurant_name}</span>
              {order.payment_status && (
                <span className="inline-flex items-center gap-1 rounded-control bg-success-bg px-2 py-0.5 text-[11px] font-medium text-success">
                  <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} />
                  {order.payment_status === "pay_on_delivery_demo" ? "Pay on delivery" : "Payment confirmed (demo)"}
                </span>
              )}
            </div>
            <h1 className="mt-1 text-2xl font-medium tracking-tight text-ink">
              {order.stage === "Delivered" ? "Simulated delivery complete" : `Stage: ${order.stage}`}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/research/replay?etaId=${encodeURIComponent(order.eta_request_id)}`}
              className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink no-underline hover:border-accent"
            >
              <Cpu className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
              ETA Replay
            </Link>
            <Link
              to={`/orders/${encodeURIComponent(order.id)}/report`}
              className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink no-underline hover:border-accent"
            >
              <FileBarChart className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
              Journey report
            </Link>
          </div>
        </div>

        {/* Main 2-col layout: Live Tracking + Map */}
        <div className="grid gap-5 lg:grid-cols-12 items-start">
          <div className="lg:col-span-7 space-y-5">
            {/* ETA & Stage Stepper */}
            <div className="rounded-card border border-border bg-surface p-6 space-y-4">
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-medium text-ink tabular-nums">
                  <AnimatedNumber
                    value={order.stage === "Delivered" ? order.actual_delivery_min || order.elapsed_min : order.current_eta_min}
                    decimals={order.stage === "Delivered" ? 1 : 0}
                    durationMs={500}
                  />
                </span>
                <span className="text-base text-secondary">
                  min {order.stage === "Delivered" ? "total simulated" : "remaining"}
                </span>
              </div>
              <div className="text-xs text-secondary tabular-nums">
                Initial DNN P10–P90: {order.initial_p10_min.toFixed(1)}–{order.initial_p90_min.toFixed(1)} min ·{" "}
                {order.model_trust}
              </div>

              {/* Stepper */}
              <div className="relative pt-2">
                <div className="h-2 w-full rounded-full bg-panel overflow-hidden">
                  <div
                    className="h-full transition-all duration-300"
                    style={{ width: `${Math.max(5, progress * 100)}%`, backgroundColor: tokens.accent }}
                  />
                </div>
                <div className="mt-2.5 grid grid-cols-6 gap-1 text-[11px] text-secondary">
                  {STAGES.map((st, idx) => (
                    <span
                      key={st}
                      className={`truncate ${idx <= stageIdx ? "font-medium text-ink" : "text-muted"}`}
                    >
                      {st}
                    </span>
                  ))}
                </div>
              </div>

              {order.stage !== "Delivered" && (
                <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                  <button
                    type="button"
                    data-testid="advance-partner-order-btn"
                    disabled={advMutation.isPending}
                    onClick={() => advMutation.mutate()}
                    className="inline-flex items-center gap-1.5 rounded-control bg-accent px-3.5 py-2 text-xs font-medium text-accent-on hover:bg-accent-hover disabled:opacity-60"
                  >
                    <FastForward className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Advance stage
                  </button>
                  <button
                    type="button"
                    disabled={evMutation.isPending}
                    onClick={() => evMutation.mutate("traffic_worsens")}
                    className="inline-flex items-center gap-1.5 rounded-control border border-border bg-bg px-3 py-2 text-xs text-ink hover:border-accent"
                  >
                    <TrafficCone className="h-3.5 w-3.5 text-warning" strokeWidth={1.5} />
                    Simulate traffic surge
                  </button>
                  <button
                    type="button"
                    disabled={evMutation.isPending}
                    onClick={() => evMutation.mutate("rain_starts")}
                    className="inline-flex items-center gap-1.5 rounded-control border border-border bg-bg px-3 py-2 text-xs text-ink hover:border-accent"
                  >
                    <CloudRain className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                    Simulate rain
                  </button>
                </div>
              )}
            </div>

            {/* Courier & Dropoff info */}
            <div className="grid gap-4 sm:grid-cols-2">
              {order.driver && (
                <div className="rounded-card border border-border bg-surface p-4 space-y-2">
                  <div className="text-xs font-medium text-secondary">Assigned courier (simulated fleet)</div>
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-tint text-accent font-medium text-sm">
                      <Bike className="h-5 w-5" strokeWidth={1.5} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-ink">{order.driver.name}</div>
                      <div className="flex items-center gap-2 text-xs text-secondary tabular-nums">
                        <span className="inline-flex items-center gap-0.5 text-ink font-medium">
                          <Star className="h-3 w-3 fill-warning text-warning" />
                          {order.driver.rating.toFixed(2)}
                        </span>
                        <span>·</span>
                        <span className="capitalize">{order.driver.vehicle_type}</span>
                        <span>·</span>
                        <span>{Math.round(order.driver.on_time_rate * 100)}% on-time</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="rounded-card border border-border bg-surface p-4 space-y-2">
                <div className="text-xs font-medium text-secondary">Delivery destination</div>
                <div className="flex items-start gap-2">
                  <MapPin className="h-4 w-4 text-accent shrink-0 mt-0.5" strokeWidth={1.5} />
                  <div className="min-w-0 text-xs">
                    <div className="font-medium text-ink">{order.customer_address_label}</div>
                    {order.recipient_name && <div className="text-secondary mt-0.5">Recipient: {order.recipient_name}</div>}
                    {order.delivery_instructions && (
                      <div className="text-muted mt-0.5">Note: {order.delivery_instructions}</div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Event Log */}
            <div className="rounded-card border border-border bg-surface p-5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-secondary">
                <Info className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                Event & re-estimation log
              </div>
              <div className="mt-3 space-y-2 text-xs">
                {order.events.map((ev) => (
                  <div key={ev.id} className="flex justify-between gap-3 border-b border-border pb-2 last:border-b-0">
                    <span>
                      <strong className="text-ink">{ev.stage}</strong>{" "}
                      <span className="text-secondary">{ev.reason}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-muted">{ev.new_eta_min} min</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right column: Route Map & Payment Receipt */}
          <div className="lg:col-span-5 space-y-5">
            <div className="space-y-1.5">
              <MapLibreMap
                styleUrl={styleUrl}
                center={[order.customer_lon, order.customer_lat]}
                zoom={13}
                markers={markers}
                routeCoordinates={routeQuery.data?.geometry}
                heightClass="h-[300px]"
                ariaLabel="Order delivery route map"
              />
              <div className="flex items-center justify-between text-[11px] text-muted">
                <span>Green = Partner kitchen · Dark dot = Your drop-off</span>
                {order.road_distance_km != null && <span>{order.road_distance_km.toFixed(2)} km</span>}
              </div>
            </div>

            {/* Receipt & Payment Summary */}
            <div className="rounded-card border border-border bg-surface p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <span className="inline-flex items-center gap-1.5 font-medium text-ink text-sm">
                  <Receipt className="h-4 w-4 text-accent" strokeWidth={1.5} />
                  Order receipt
                </span>
                <span className="inline-flex items-center gap-1 text-secondary">
                  <CreditCard className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {formatPayBadge(order.payment_method, order.payment_last4)}
                </span>
              </div>

              <div className="space-y-1.5">
                {order.items.map((it, idx) => (
                  <div key={`${it.name}-${idx}`} className="flex justify-between gap-2">
                    <span className="text-ink">
                      <strong className="tabular-nums">{it.quantity}×</strong> {it.name}
                    </span>
                    <span className="tabular-nums text-secondary">
                      {it.unit_price != null ? formatMoney(it.unit_price * it.quantity, "GBP") : "—"}
                    </span>
                  </div>
                ))}
              </div>

              <div className="border-t border-border pt-2.5 space-y-1">
                {order.subtotal != null && (
                  <div className="flex justify-between text-secondary">
                    <span>Subtotal</span>
                    <span className="tabular-nums text-ink">{formatMoney(order.subtotal, "GBP")}</span>
                  </div>
                )}
                {order.delivery_fee != null && (
                  <div className="flex justify-between text-secondary">
                    <span>Delivery fee</span>
                    <span className="tabular-nums text-ink">{formatMoney(order.delivery_fee, "GBP")}</span>
                  </div>
                )}
                {order.service_fee != null && (
                  <div className="flex justify-between text-secondary">
                    <span>Service fee</span>
                    <span className="tabular-nums text-ink">{formatMoney(order.service_fee, "GBP")}</span>
                  </div>
                )}
                {order.discount_amount != null && order.discount_amount > 0 && (
                  <div className="flex justify-between text-success font-medium">
                    <span>Promo ({order.promo_code})</span>
                    <span className="tabular-nums">-{formatMoney(order.discount_amount, "GBP")}</span>
                  </div>
                )}
                {order.tip_amount != null && order.tip_amount > 0 && (
                  <div className="flex justify-between text-secondary">
                    <span>Courier tip</span>
                    <span className="tabular-nums text-ink">{formatMoney(order.tip_amount, "GBP")}</span>
                  </div>
                )}
                {order.total_amount != null && (
                  <div className="flex justify-between border-t border-border pt-2 text-sm font-medium text-ink">
                    <span>Total {order.payment_status === "pay_on_delivery_demo" ? "(due on arrival)" : "paid"}</span>
                    <span className="tabular-nums">{formatMoney(order.total_amount, "GBP")}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
