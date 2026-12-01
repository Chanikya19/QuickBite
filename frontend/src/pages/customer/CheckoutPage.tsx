import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Clock, MapPin, ShieldCheck } from "lucide-react";
import { api } from "../../api/client";
import { useQuickBiteState } from "../../hooks/useQuickBiteState";
import { PageTransition } from "../../components/MotionPrimitives";

export function CheckoutPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    conditions,
    cartRestaurantId,
    cartRestaurantName,
    cartLines,
    cartSubtotal,
    clearCart,
    setSelectedOrderId,
  } = useQuickBiteState();

  const previewQuery = useQuery({
    queryKey: [
      "restaurant-menu",
      cartRestaurantId,
      conditions.zone,
      conditions.traffic_level,
      conditions.weather_condition,
      conditions.hour,
      conditions.kitchen_load,
      conditions.driver_id,
    ],
    queryFn: () =>
      api.getRestaurantMenu(cartRestaurantId!, {
        zone: conditions.zone,
        traffic_level: conditions.traffic_level,
        weather_condition: conditions.weather_condition,
        hour: conditions.hour,
        kitchen_load: conditions.kitchen_load,
        driver_id: conditions.driver_id,
      }),
    enabled: Boolean(cartRestaurantId),
  });

  const placeOrderMutation = useMutation({
    mutationFn: () =>
      api.createOrder({
        restaurant_id: cartRestaurantId!,
        zone: conditions.zone,
        items: cartLines.map((l) => ({
          menu_item_id: l.menuItem.id,
          quantity: l.quantity,
        })),
        driver_id: conditions.driver_id,
        hour: conditions.hour,
        day_of_week: conditions.day_of_week,
        traffic_level: conditions.traffic_level,
        weather_condition: conditions.weather_condition,
        kitchen_load: conditions.kitchen_load,
        payment_method: "pay_on_delivery_demo",
      }),
    onSuccess: (order) => {
      setSelectedOrderId(order.id);
      clearCart();
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      navigate(`/order/${order.id}/confirmed`);
    },
  });

  if (!cartRestaurantId || cartLines.length === 0) {
    return (
      <PageTransition>
        <div className="rounded-card border border-border bg-surface p-6 text-center">
          <h1 className="text-xl font-medium text-ink">Your cart is empty</h1>
          <p className="mt-1 text-sm text-secondary">
            Pick a restaurant and add an item to see its neural ETA prediction.
          </p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-control bg-accent px-4 py-2 text-sm font-medium text-accent-on no-underline"
          >
            Browse restaurants
          </Link>
        </div>
      </PageTransition>
    );
  }

  const preview = previewQuery.data;
  const conditionHint =
    conditions.weather_condition !== "Clear"
      ? `${conditions.weather_condition} and ${conditions.traffic_level.toLowerCase()} traffic factored in`
      : `${conditions.traffic_level} traffic and live kitchen load factored in`;

  return (
    <PageTransition>
      <div className="space-y-5">
        <Link
          to={`/restaurant/${cartRestaurantId}`}
          className="inline-flex items-center gap-1.5 text-sm text-secondary hover:text-ink no-underline"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          Back to {cartRestaurantName}
        </Link>

        <h1 className="text-2xl font-medium tracking-tight text-ink">Checkout</h1>

        {/* Delivery zone */}
        <div className="rounded-card border border-border bg-surface p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-secondary">
            <MapPin className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
            Delivery address
          </div>
          <div className="mt-1 text-sm font-medium text-ink">{conditions.zone}</div>
          {preview && (
            <div className="mt-0.5 text-xs text-muted tabular-nums">
              Route distance {preview.route_distance_km.toFixed(1)} km from {cartRestaurantName}
            </div>
          )}
        </div>

        {/* Estimated delivery */}
        <div className="rounded-card border border-accent bg-accent-tint p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-accent-tint-text">
              <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
              Estimated delivery
            </div>
            {preview && (
              <span className="rounded-control border border-border bg-surface px-2 py-0.5 text-xs font-medium text-ink">
                {preview.tier}
              </span>
            )}
          </div>
          <div className="mt-1.5 text-2xl font-medium text-ink tabular-nums">
            {preview ? preview.eta_label : "Calculating..."}
          </div>
          <p className="mt-1 text-xs text-secondary">{conditionHint}</p>
        </div>

        {/* Items */}
        <div className="rounded-card border border-border bg-surface p-4">
          <div className="text-xs font-medium text-secondary">Items from {cartRestaurantName}</div>
          <div className="mt-3 space-y-2.5">
            {cartLines.map((line) => (
              <div
                key={line.menuItem.id}
                className="flex items-center justify-between text-sm"
              >
                <span className="text-ink tabular-nums">
                  {line.quantity} × {line.menuItem.name}
                </span>
                <span className="font-medium text-ink tabular-nums">
                  ${(line.menuItem.price * line.quantity).toFixed(2)}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-sm font-medium text-ink">
            <span>Total</span>
            <span className="tabular-nums">${cartSubtotal.toFixed(2)}</span>
          </div>
        </div>

        {/* Payment option */}
        <div className="rounded-card border border-border bg-surface p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-accent" strokeWidth={1.5} />
              <span className="text-sm font-medium text-ink">Pay on delivery (demo)</span>
            </div>
            <span className="text-xs text-muted">No real payment</span>
          </div>
        </div>

        {placeOrderMutation.isError && (
          <div className="rounded-card border border-border bg-danger-bg p-3 text-xs text-danger-text">
            {placeOrderMutation.error instanceof Error
              ? placeOrderMutation.error.message
              : "Could not place order."}
          </div>
        )}

        <button
          type="button"
          disabled={placeOrderMutation.isPending}
          onClick={() => placeOrderMutation.mutate()}
          data-testid="place-order-btn"
          className="w-full rounded-control bg-accent px-4 py-3.5 text-sm font-medium text-accent-on hover:bg-accent-hover disabled:opacity-60 transition-colors"
        >
          {placeOrderMutation.isPending ? "Running neural ETA & placing order..." : "Place order"}
        </button>
      </div>
    </PageTransition>
  );
}
