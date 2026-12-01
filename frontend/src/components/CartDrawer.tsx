import React from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Clock, Minus, Plus, ShieldCheck, ShoppingBag, Trash2, Utensils, X } from "lucide-react";
import { formatMoney, useQuickBiteState } from "../hooks/useQuickBiteState";
import { ProvenanceChip } from "./ProvenanceBadges";

export function CartDrawer() {
  const {
    cartOpen,
    setCartOpen,
    scenarioRestaurantId,
    scenarioRestaurantName,
    scenarioRestaurantIsPartner,
    scenarioRestaurantDistanceKm,
    scenarioItems,
    scenarioItemCount,
    scenarioSubtotal,
    scenarioCurrency,
    setScenarioItemQuantity,
    deleteScenarioItem,
    clearScenario,
  } = useQuickBiteState();
  const navigate = useNavigate();
  const reduced = useReducedMotion();

  const estimatedDeliveryFee =
    scenarioRestaurantDistanceKm !== null
      ? Number(Math.min(4.99, Math.max(1.99, 1.49 + scenarioRestaurantDistanceKm * 0.45)).toFixed(2))
      : 2.49;
  const estimatedServiceFee =
    scenarioSubtotal > 0 ? Number(Math.min(3.5, Math.max(0.99, scenarioSubtotal * 0.06)).toFixed(2)) : 0;
  const estimatedTotal = Number((scenarioSubtotal + estimatedDeliveryFee + estimatedServiceFee).toFixed(2));

  return (
    <AnimatePresence>
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.18 }}
            onClick={() => setCartOpen(false)}
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
          />

          <motion.aside
            initial={reduced ? { x: 0 } : { x: "100%" }}
            animate={{ x: 0 }}
            exit={reduced ? { x: 0 } : { x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 320 }}
            aria-label="Your Cart"
            data-testid="cart-drawer"
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-border bg-surface text-ink shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-medium tracking-tight text-ink">
                    {scenarioRestaurantIsPartner ? "Your Cart" : "ETA Scenario Basket"}
                  </h2>
                  {scenarioItemCount > 0 && (
                    <span className="rounded-full bg-accent-tint px-2 py-0.5 text-xs font-medium text-accent-text tabular-nums">
                      {scenarioItemCount}
                    </span>
                  )}
                </div>
                {scenarioRestaurantName && (
                  <div className="mt-1 flex items-center gap-2">
                    <span className="truncate text-xs text-secondary">{scenarioRestaurantName}</span>
                    <ProvenanceChip provenance={scenarioRestaurantIsPartner ? "partner" : "osm"} />
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Close cart"
                className="rounded-control border border-border bg-bg p-1.5 text-secondary hover:text-ink"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {scenarioItems.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center py-12">
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-card bg-accent-tint text-accent">
                    <ShoppingBag className="h-7 w-7" strokeWidth={1.5} />
                  </div>
                  <h3 className="text-base font-medium text-ink">Your cart is empty</h3>
                  <p className="mt-1 max-w-xs text-xs leading-relaxed text-secondary">
                    Discover nearby food places, add dishes from a partner kitchen to order & pay, or build an ETA scenario.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCartOpen(false);
                      navigate("/nearby");
                    }}
                    className="mt-5 rounded-control bg-accent px-4 py-2 text-xs font-medium text-accent-on hover:bg-accent-hover transition-colors"
                  >
                    Explore nearby places
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {scenarioItems.map(({ item, quantity }) => {
                    const lineTotal =
                      typeof item.price === "number" ? formatMoney(item.price * quantity, item.currency) : "Price N/A";
                    return (
                      <div
                        key={item.id}
                        className="flex items-start gap-3 rounded-card border border-border bg-bg p-3"
                      >
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            className="h-14 w-14 shrink-0 rounded-control object-cover border border-border"
                          />
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-control border border-border bg-panel text-secondary">
                            <Utensils className="h-4 w-4" strokeWidth={1.5} />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="truncate text-sm font-medium text-ink">{item.name}</div>
                            <div className="shrink-0 text-sm font-medium text-ink tabular-nums">{lineTotal}</div>
                          </div>
                          <div className="mt-0.5 text-xs text-secondary tabular-nums">{item.price_label}</div>

                          <div className="mt-2.5 flex items-center gap-2">
                            <div className="inline-flex items-center rounded-control border border-border bg-surface">
                              <button
                                type="button"
                                aria-label={`Decrease quantity of ${item.name}`}
                                onClick={() => setScenarioItemQuantity(item.id, quantity - 1)}
                                className="px-2 py-1 text-secondary hover:text-ink"
                              >
                                <Minus className="h-3 w-3" strokeWidth={1.75} />
                              </button>
                              <span className="min-w-[24px] text-center text-xs font-medium text-ink tabular-nums">
                                {quantity}
                              </span>
                              <button
                                type="button"
                                aria-label={`Increase quantity of ${item.name}`}
                                onClick={() => setScenarioItemQuantity(item.id, quantity + 1)}
                                className="px-2 py-1 text-secondary hover:text-ink"
                              >
                                <Plus className="h-3 w-3" strokeWidth={1.75} />
                              </button>
                            </div>

                            <button
                              type="button"
                              aria-label={`Remove ${item.name}`}
                              onClick={() => deleteScenarioItem(item.id)}
                              className="ml-auto rounded-control p-1.5 text-muted hover:bg-surface hover:text-accent-text"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <div className="flex items-center justify-between pt-1 text-xs">
                    {scenarioRestaurantId && (
                      <button
                        type="button"
                        onClick={() => {
                          setCartOpen(false);
                          navigate(`/restaurants/${encodeURIComponent(scenarioRestaurantId)}`);
                        }}
                        className="font-medium text-accent-text hover:underline"
                      >
                        + Add more items
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={clearScenario}
                      className="ml-auto text-muted hover:text-accent-text hover:underline"
                    >
                      Clear cart
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            {scenarioItems.length > 0 && (
              <div className="border-t border-border bg-panel p-5 space-y-4">
                {scenarioRestaurantIsPartner ? (
                  <>
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between text-secondary">
                        <span>Subtotal</span>
                        <span className="tabular-nums text-ink">{formatMoney(scenarioSubtotal, scenarioCurrency)}</span>
                      </div>
                      <div className="flex justify-between text-secondary">
                        <span>Est. delivery fee</span>
                        <span className="tabular-nums text-ink">{formatMoney(estimatedDeliveryFee, scenarioCurrency)}</span>
                      </div>
                      <div className="flex justify-between text-secondary">
                        <span>Service & platform fee</span>
                        <span className="tabular-nums text-ink">{formatMoney(estimatedServiceFee, scenarioCurrency)}</span>
                      </div>
                      <div className="flex justify-between border-t border-border pt-2 text-sm font-medium text-ink">
                        <span>Estimated total</span>
                        <span className="tabular-nums">{formatMoney(estimatedTotal, scenarioCurrency)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-secondary">
                      <ShieldCheck className="h-3.5 w-3.5 text-success shrink-0" strokeWidth={1.5} />
                      <span>Demo checkout — choose payment method, promo & tip on next step</span>
                    </div>

                    <button
                      type="button"
                      data-testid="drawer-checkout-btn"
                      onClick={() => {
                        setCartOpen(false);
                        navigate("/checkout");
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-control bg-accent px-4 py-3 text-sm font-medium text-accent-on hover:bg-accent-hover transition-colors"
                    >
                      <span>Proceed to Payment</span>
                      <span className="tabular-nums">· {formatMoney(estimatedTotal, scenarioCurrency)}</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </>
                ) : (
                  <>
                    <div className="rounded-control border border-warning bg-warning-bg p-3 text-[11px] text-warning-text">
                      Unverified OpenStreetMap venue — online ordering & payment are disabled. Use this basket to run a hypothetical DNN ETA estimate.
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCartOpen(false);
                        if (scenarioRestaurantId) {
                          navigate(`/eta?restaurantId=${encodeURIComponent(scenarioRestaurantId)}&items=${scenarioItemCount}`);
                        }
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-control bg-accent px-4 py-3 text-sm font-medium text-accent-on hover:bg-accent-hover transition-colors"
                    >
                      <Clock className="h-4 w-4" strokeWidth={1.5} />
                      <span>Estimate Hypothetical ETA ({scenarioItemCount} items)</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
