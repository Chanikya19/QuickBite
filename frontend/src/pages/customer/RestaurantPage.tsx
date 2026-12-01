import React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, Clock, Minus, Plus, ShoppingBag, Star } from "lucide-react";
import { api } from "../../api/client";
import { useQuickBiteState } from "../../hooks/useQuickBiteState";
import { PageTransition, SkeletonBlock } from "../../components/MotionPrimitives";
import { RestaurantInitialBadge } from "../../components/CuisineBadge";
import { MOTION_TOKENS } from "../../tokens";

export function RestaurantPage() {
  const { id } = useParams();
  const restaurantId = Number(id || "1");
  const navigate = useNavigate();
  const reduced = useReducedMotion();

  const {
    conditions,
    cartRestaurantId,
    cartLines,
    addToCart,
    removeFromCart,
    cartTotalCount,
    cartSubtotal,
  } = useQuickBiteState();

  const restQuery = useQuery({
    queryKey: [
      "restaurant-menu",
      restaurantId,
      conditions.zone,
      conditions.traffic_level,
      conditions.weather_condition,
      conditions.hour,
      conditions.kitchen_load,
      conditions.driver_id,
    ],
    queryFn: () =>
      api.getRestaurantMenu(restaurantId, {
        zone: conditions.zone,
        traffic_level: conditions.traffic_level,
        weather_condition: conditions.weather_condition,
        hour: conditions.hour,
        kitchen_load: conditions.kitchen_load,
        driver_id: conditions.driver_id,
      }),
  });

  const getQty = (menuItemId: string) => {
    if (cartRestaurantId !== restaurantId) return 0;
    return cartLines.find((l) => l.menuItem.id === menuItemId)?.quantity || 0;
  };

  if (restQuery.isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-28 w-full" />
        <SkeletonBlock className="h-20 w-full" />
        <SkeletonBlock className="h-20 w-full" />
      </div>
    );
  }

  if (restQuery.isError || !restQuery.data) {
    return (
      <div className="rounded-card border border-border bg-danger-bg p-4 text-sm text-danger-text">
        Restaurant not found.{" "}
        <Link to="/" className="underline">
          Back to restaurants
        </Link>
      </div>
    );
  }

  const rest = restQuery.data;

  return (
    <PageTransition>
      <div className="space-y-5 pb-24">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-secondary hover:text-ink no-underline"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          Back to restaurants
        </Link>

        {/* Restaurant header card */}
        <div className="rounded-card border border-border bg-surface p-5">
          <div className="flex items-start gap-3.5">
            <RestaurantInitialBadge name={rest.name} cuisine={rest.cuisine} />
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-medium tracking-tight text-ink">{rest.name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-secondary">
                <span className="capitalize">{rest.cuisine}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 tabular-nums">
                  <Star className="h-3 w-3 text-accent" strokeWidth={1.5} />
                  {rest.rating.toFixed(1)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{rest.route_distance_km.toFixed(1)} km to {conditions.zone}</span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-control bg-accent-tint px-2.5 py-1 font-medium text-accent-tint-text tabular-nums">
              <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
              Estimated {rest.eta_label}
            </span>
            <span className="text-muted tabular-nums">
              Base prep {rest.base_prep_time_min.toFixed(0)} min · queue {Math.round(rest.queue_length)}
            </span>
          </div>
        </div>

        {/* Menu list */}
        <div>
          <h2 className="text-sm font-medium text-secondary">Menu</h2>
          <div className="mt-2.5 space-y-2.5">
            {rest.menu.map((item) => {
              const qty = getQty(item.id);
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-ink">{item.name}</span>
                      <span className="rounded-control border border-border bg-bg px-1.5 py-0.5 text-[11px] text-muted tabular-nums">
                        prep {item.prep_complexity.toFixed(1)}x
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-secondary">{item.description}</p>
                    <div className="mt-1.5 text-sm font-medium text-ink tabular-nums">
                      ${item.price.toFixed(2)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {qty > 0 ? (
                      <div className="flex items-center rounded-control border border-border bg-bg">
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="p-2 text-ink hover:text-accent"
                        >
                          <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                        <span className="min-w-[24px] text-center text-xs font-medium text-ink tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => addToCart(rest.id, rest.name, item)}
                          aria-label={`Add one more ${item.name}`}
                          className="p-2 text-ink hover:text-accent"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addToCart(rest.id, rest.name, item)}
                        data-testid={`add-item-${item.id}`}
                        className="inline-flex items-center gap-1 rounded-control border border-border bg-bg px-3 py-1.5 text-xs font-medium text-ink hover:border-accent transition-colors"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                        Add
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Sticky cart bar */}
        <AnimatePresence>
          {cartRestaurantId === restaurantId && cartTotalCount > 0 && (
            <motion.div
              initial={reduced ? { opacity: 1 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 1 } : { opacity: 0, y: 16 }}
              transition={{
                duration: reduced ? 0 : MOTION_TOKENS.durationBaseSec,
                ease: MOTION_TOKENS.ease,
              }}
              className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-2rem)] max-w-[480px] -translate-x-1/2"
            >
              <button
                type="button"
                onClick={() => navigate("/checkout")}
                data-testid="review-checkout-btn"
                className="flex w-full items-center justify-between rounded-card bg-accent px-4 py-3.5 text-accent-on hover:bg-accent-hover transition-colors"
              >
                <div className="flex items-center gap-2.5 text-left">
                  <ShoppingBag className="h-4 w-4" strokeWidth={1.5} />
                  <div>
                    <div className="text-sm font-medium tabular-nums">
                      {cartTotalCount} {cartTotalCount === 1 ? "item" : "items"} · ${cartSubtotal.toFixed(2)}
                    </div>
                    <div className="text-xs opacity-90 tabular-nums">
                      Preview ETA {rest.eta_label}
                    </div>
                  </div>
                </div>
                <span className="text-sm font-medium">Checkout →</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </PageTransition>
  );
}
