import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Banknote,
  Check,
  Clock,
  CreditCard,
  Lock,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
  Utensils,
  Wallet,
} from "lucide-react";
import { api } from "../api/client";
import { formatMoney, useQuickBiteState } from "../hooks/useQuickBiteState";
import { PageTransition } from "../components/MotionPrimitives";
import { ProvenanceChip } from "../components/ProvenanceBadges";

type PaymentMethodId = "card_demo" | "apple_pay_demo" | "upi_demo" | "pay_on_delivery_demo";

const INSTRUCTION_CHIPS = [
  "Leave at door",
  "Meet at lobby",
  "Ring doorbell",
  "Call on arrival",
];

export function CheckoutPaymentPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    location,
    lastSavedLocation,
    setLocation,
    scenarioRestaurantId,
    scenarioRestaurantName,
    scenarioRestaurantIsPartner,
    scenarioRestaurantImageUrl,
    scenarioRestaurantDistanceKm,
    scenarioItems,
    scenarioItemCount,
    scenarioSubtotal,
    scenarioCurrency,
    setScenarioItemQuantity,
    clearScenario,
    setActiveOrderId,
  } = useQuickBiteState();

  const [recipientName, setRecipientName] = useState("Alex Morgan");
  const [selectedInstruction, setSelectedInstruction] = useState("Leave at door");
  const [customNote, setCustomNote] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>("card_demo");
  const [cardNumber, setCardNumber] = useState("4242 •••• •••• 4242");
  const [cardExpiry, setCardExpiry] = useState("08/29");
  const [cardCvv, setCardCvv] = useState("424");
  const [upiId, setUpiId] = useState("alex.morgan@okaxis");
  const [tipAmount, setTipAmount] = useState<number>(2);
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);

  const etaQuery = useQuery({
    queryKey: ["checkout-eta", scenarioRestaurantId, location?.latitude, location?.longitude, scenarioItemCount],
    queryFn: () =>
      api.predictEta({
        restaurant_id: scenarioRestaurantId!,
        customer_lat: location!.latitude,
        customer_lon: location!.longitude,
        num_items: Math.max(1, scenarioItemCount),
      }),
    enabled: Boolean(scenarioRestaurantId && location && scenarioItems.length > 0),
  });

  const roadDistanceKm = etaQuery.data?.route.road_distance_km ?? scenarioRestaurantDistanceKm ?? 1.8;
  const deliveryFee = useMemo(
    () => Number(Math.min(4.99, Math.max(1.99, 1.49 + roadDistanceKm * 0.45)).toFixed(2)),
    [roadDistanceKm]
  );
  const serviceFee = useMemo(
    () => (scenarioSubtotal > 0 ? Number(Math.min(3.5, Math.max(0.99, scenarioSubtotal * 0.06)).toFixed(2)) : 0),
    [scenarioSubtotal]
  );

  const discountAmount = useMemo(() => {
    if (appliedPromo === "QUICKBITE10") return Number((scenarioSubtotal * 0.1).toFixed(2));
    if (appliedPromo === "FREEDEL") return deliveryFee;
    return 0;
  }, [appliedPromo, scenarioSubtotal, deliveryFee]);

  const totalAmount = useMemo(
    () => Number(Math.max(0, scenarioSubtotal + deliveryFee + serviceFee - discountAmount + tipAmount).toFixed(2)),
    [scenarioSubtotal, deliveryFee, serviceFee, discountAmount, tipAmount]
  );

  const handleApplyPromo = (codeRaw?: string) => {
    const code = (codeRaw ?? promoInput).trim().toUpperCase();
    setPromoError(null);
    if (!code) return;
    if (code === "QUICKBITE10" || code === "FREEDEL") {
      setAppliedPromo(code);
      setPromoInput(code);
    } else {
      setPromoError("Try QUICKBITE10 (10% off) or FREEDEL (free delivery).");
    }
  };

  const fullInstructions = [selectedInstruction, customNote.trim()].filter(Boolean).join(" · ");
  const cardDigits = cardNumber.replace(/\D/g, "");
  const last4 = paymentMethod === "card_demo" ? (cardDigits.slice(-4) || "4242") : undefined;

  const placeOrderMutation = useMutation({
    mutationFn: () =>
      api.createPartnerOrder({
        restaurant_id: scenarioRestaurantId!,
        customer_lat: location!.latitude,
        customer_lon: location!.longitude,
        customer_address_label: location!.label,
        items: scenarioItems.map((l) => ({ menu_item_id: l.item.id, quantity: l.quantity })),
        payment_method: paymentMethod,
        payment_last4: last4,
        delivery_fee: deliveryFee,
        service_fee: serviceFee,
        tip_amount: tipAmount,
        promo_code: appliedPromo || undefined,
        delivery_instructions: fullInstructions || undefined,
        recipient_name: recipientName.trim() || undefined,
      }),
    onSuccess: (order) => {
      setActiveOrderId(order.id);
      clearScenario();
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      navigate(`/orders/${encodeURIComponent(order.id)}/track`);
    },
  });

  if (!scenarioRestaurantId || scenarioItems.length === 0) {
    return (
      <PageTransition>
        <div className="mx-auto max-w-xl rounded-card border border-border bg-surface p-8 text-center space-y-3">
          <h1 className="text-xl font-medium text-ink">Your cart is empty</h1>
          <p className="text-sm text-secondary">
            Add dishes from a verified partner kitchen to review your cart, choose a payment method, and place a simulated order.
          </p>
          <div className="pt-2 flex justify-center gap-2">
            <Link
              to="/nearby"
              className="rounded-control bg-accent px-4 py-2 text-xs font-medium text-accent-on no-underline hover:bg-accent-hover"
            >
              Browse nearby places
            </Link>
            <Link
              to="/orders"
              className="rounded-control border border-border bg-bg px-4 py-2 text-xs font-medium text-ink no-underline hover:border-accent"
            >
              View past orders
            </Link>
          </div>
        </div>
      </PageTransition>
    );
  }

  if (!scenarioRestaurantIsPartner) {
    return (
      <PageTransition>
        <div className="mx-auto max-w-xl rounded-card border border-warning bg-warning-bg p-6 space-y-3 text-xs">
          <h1 className="text-lg font-medium text-ink">{scenarioRestaurantName}</h1>
          <p className="text-warning-text leading-relaxed">
            This OpenStreetMap venue is unverified and does not support online checkout or payment. You can still run a hypothetical Mode B neural ETA prediction with your {scenarioItemCount} selected scenario items.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link
              to={`/eta?restaurantId=${encodeURIComponent(scenarioRestaurantId)}&items=${scenarioItemCount}`}
              className="rounded-control bg-accent px-4 py-2 font-medium text-accent-on no-underline"
            >
              Estimate Hypothetical ETA
            </Link>
            <Link
              to={`/restaurants/${encodeURIComponent(scenarioRestaurantId)}`}
              className="rounded-control border border-border bg-surface px-4 py-2 font-medium text-ink no-underline"
            >
              Back to venue
            </Link>
          </div>
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={`/restaurants/${encodeURIComponent(scenarioRestaurantId)}`}
            className="inline-flex items-center gap-1.5 text-sm text-secondary hover:text-ink no-underline"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            Back to {scenarioRestaurantName}
          </Link>

          <span className="inline-flex items-center gap-1.5 rounded-control bg-success-bg px-2.5 py-1 text-xs font-medium text-success">
            <Lock className="h-3 w-3" strokeWidth={1.75} />
            Demo Checkout · Mode A Partner Workflow
          </span>
        </div>

        <div>
          <h1 className="text-2xl font-medium tracking-tight text-ink">Checkout & Payment</h1>
          <p className="mt-1 text-sm text-secondary">
            Review your delivery address, live neural ETA window, and simulated payment details.
          </p>
        </div>

        {!location && (
          <div className="rounded-card border border-warning bg-warning-bg p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="text-warning-text">
              <strong>Delivery location needed:</strong> Select coordinates before placing your order.
            </div>
            <div className="flex gap-2">
              {lastSavedLocation && (
                <button
                  type="button"
                  onClick={() => setLocation(lastSavedLocation)}
                  className="rounded-control bg-accent px-3 py-1.5 font-medium text-accent-on"
                >
                  Use {lastSavedLocation.short_label}
                </button>
              )}
              <Link to="/" className="rounded-control border border-border bg-surface px-3 py-1.5 font-medium text-ink no-underline">
                Pick on map
              </Link>
            </div>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Left column: Delivery, ETA, Payment, Tip */}
          <div className="lg:col-span-7 space-y-5">
            {/* 1. Delivery address & instructions */}
            <section className="rounded-card border border-border bg-surface p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-accent-tint text-accent">
                    <MapPin className="h-4 w-4" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h2 className="text-base font-medium text-ink">Delivery address</h2>
                    <p className="mt-0.5 text-sm text-ink">
                      {location ? location.label : "No location selected"}
                    </p>
                    {location && (
                      <p className="text-xs text-muted tabular-nums">
                        {location.latitude.toFixed(4)}, {location.longitude.toFixed(4)} · {roadDistanceKm.toFixed(2)} km road route
                      </p>
                    )}
                  </div>
                </div>
                <Link to="/" className="text-xs font-medium text-accent-text hover:underline shrink-0">
                  Change
                </Link>
              </div>

              <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2 text-xs">
                <div>
                  <label htmlFor="recipient-name" className="block font-medium text-secondary">
                    Recipient name
                  </label>
                  <input
                    id="recipient-name"
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    className="mt-1 w-full rounded-control border border-border bg-bg px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="delivery-note" className="block font-medium text-secondary">
                    Drop-off note (optional)
                  </label>
                  <input
                    id="delivery-note"
                    type="text"
                    value={customNote}
                    onChange={(e) => setCustomNote(e.target.value)}
                    placeholder="Gate code, floor, landmark..."
                    className="mt-1 w-full rounded-control border border-border bg-bg px-3 py-2 text-sm text-ink placeholder:text-muted"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {INSTRUCTION_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setSelectedInstruction(chip)}
                    className={`rounded-control border px-2.5 py-1 text-xs font-medium transition-colors ${
                      selectedInstruction === chip
                        ? "border-accent bg-accent-tint text-accent-text"
                        : "border-border bg-bg text-secondary hover:text-ink"
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </section>

            {/* 2. Live DNN Delivery Estimate */}
            <section className="rounded-card border border-accent bg-accent-tint p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-text">
                  <Clock className="h-4 w-4" strokeWidth={1.75} />
                  Neural ETA prediction (Keras Quantile DNN)
                </div>
                {etaQuery.data && (
                  <span className="rounded-control border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-ink">
                    {etaQuery.data.tier} · {etaQuery.data.confidence_label}
                  </span>
                )}
              </div>

              {etaQuery.isLoading ? (
                <div className="text-sm text-secondary">Computing road route, weather & DNN quantiles...</div>
              ) : etaQuery.data ? (
                <>
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-2xl font-medium text-ink tabular-nums">
                      {Math.round(etaQuery.data.p10)}–{Math.round(etaQuery.data.p90)} min
                    </span>
                    <span className="text-xs text-secondary tabular-nums">
                      (Median P50: {etaQuery.data.p50.toFixed(1)} min)
                    </span>
                  </div>
                  <p className="text-xs text-secondary leading-relaxed">{etaQuery.data.eta_story}</p>
                </>
              ) : (
                <div className="text-xs text-secondary">Select your location to compute a live delivery window.</div>
              )}
            </section>

            {/* 3. Payment Method Selection */}
            <section className="rounded-card border border-border bg-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-medium text-ink">Payment method</h2>
                <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                  <ShieldCheck className="h-3.5 w-3.5 text-success" strokeWidth={1.5} />
                  Simulated demo payment · No real charge
                </span>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {[
                  {
                    id: "card_demo" as const,
                    label: "Credit or Debit Card",
                    sub: "Visa / Mastercard (demo)",
                    icon: CreditCard,
                  },
                  {
                    id: "apple_pay_demo" as const,
                    label: "Apple Pay / Express",
                    sub: "One-tap digital wallet",
                    icon: Smartphone,
                  },
                  {
                    id: "upi_demo" as const,
                    label: "UPI / Instant Bank",
                    sub: "Fast bank transfer",
                    icon: Wallet,
                  },
                  {
                    id: "pay_on_delivery_demo" as const,
                    label: "Pay on Delivery",
                    sub: "Cash or card at door",
                    icon: Banknote,
                  },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = paymentMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`payment-method-${opt.id}`}
                      onClick={() => setPaymentMethod(opt.id)}
                      className={`flex items-start gap-3 rounded-control border p-3.5 text-left transition-colors ${
                        active
                          ? "border-accent bg-accent-tint"
                          : "border-border bg-bg hover:border-accent"
                      }`}
                    >
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? "text-accent" : "text-secondary"}`} strokeWidth={1.75} />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-ink">{opt.label}</div>
                        <div className="text-[11px] text-secondary">{opt.sub}</div>
                      </div>
                      {active && <Check className="h-4 w-4 shrink-0 text-accent" strokeWidth={2} />}
                    </button>
                  );
                })}
              </div>

              {paymentMethod === "card_demo" && (
                <div className="rounded-control border border-border bg-bg p-4 space-y-3 text-xs">
                  <div>
                    <label htmlFor="demo-card-num" className="block font-medium text-secondary">
                      Demo card number
                    </label>
                    <input
                      id="demo-card-num"
                      type="text"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                      className="mt-1 w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink tabular-nums"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="demo-card-exp" className="block font-medium text-secondary">
                        Expiry
                      </label>
                      <input
                        id="demo-card-exp"
                        type="text"
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(e.target.value)}
                        className="mt-1 w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor="demo-card-cvv" className="block font-medium text-secondary">
                        Security code
                      </label>
                      <input
                        id="demo-card-cvv"
                        type="password"
                        maxLength={4}
                        value={cardCvv}
                        onChange={(e) => setCardCvv(e.target.value)}
                        className="mt-1 w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              )}

              {paymentMethod === "upi_demo" && (
                <div className="rounded-control border border-border bg-bg p-4 text-xs">
                  <label htmlFor="demo-upi-id" className="block font-medium text-secondary">
                    UPI / Instant Pay ID
                  </label>
                  <input
                    id="demo-upi-id"
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    className="mt-1 w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink"
                  />
                </div>
              )}
            </section>

            {/* 4. Courier Tip */}
            <section className="rounded-card border border-border bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-medium text-ink">Courier tip</h2>
                <span className="text-xs text-secondary">100% goes to your simulated driver</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {[0, 1, 2, 3, 5].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setTipAmount(amt)}
                    className={`rounded-control border px-3.5 py-2 text-xs font-medium tabular-nums transition-colors ${
                      tipAmount === amt
                        ? "border-accent bg-accent text-accent-on"
                        : "border-border bg-bg text-ink hover:border-accent"
                    }`}
                  >
                    {amt === 0 ? "No tip" : formatMoney(amt, scenarioCurrency)}
                  </button>
                ))}
              </div>
            </section>
          </div>

          {/* Right column: Sticky Order Summary & Pay button */}
          <aside className="lg:col-span-5 lg:sticky lg:top-20 rounded-card border border-border bg-surface p-5 space-y-4">
            <div className="flex items-center gap-3 border-b border-border pb-4">
              {scenarioRestaurantImageUrl ? (
                <img
                  src={scenarioRestaurantImageUrl}
                  alt={scenarioRestaurantName}
                  className="h-12 w-12 shrink-0 rounded-control object-cover border border-border"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-control border border-border bg-panel text-secondary">
                  <Utensils className="h-5 w-5" strokeWidth={1.5} />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-ink">{scenarioRestaurantName}</div>
                <div className="mt-0.5 flex items-center gap-2">
                  <ProvenanceChip provenance="partner" />
                  <span className="text-xs text-secondary tabular-nums">{scenarioItemCount} items</span>
                </div>
              </div>
            </div>

            {/* Items list */}
            <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
              {scenarioItems.map(({ item, quantity }) => (
                <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <div className="inline-flex items-center rounded-control border border-border bg-bg shrink-0">
                      <button
                        type="button"
                        aria-label={`Decrease ${item.name}`}
                        onClick={() => setScenarioItemQuantity(item.id, quantity - 1)}
                        className="px-1.5 py-1 text-secondary hover:text-ink"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="min-w-[18px] text-center font-medium text-ink tabular-nums">{quantity}</span>
                      <button
                        type="button"
                        aria-label={`Increase ${item.name}`}
                        onClick={() => setScenarioItemQuantity(item.id, quantity + 1)}
                        className="px-1.5 py-1 text-secondary hover:text-ink"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="truncate text-ink font-medium">{item.name}</span>
                  </div>
                  <span className="shrink-0 font-medium text-ink tabular-nums">
                    {typeof item.price === "number" ? formatMoney(item.price * quantity, item.currency) : item.price_label}
                  </span>
                </div>
              ))}
            </div>

            {/* Promo code */}
            <div className="border-t border-border pt-4 space-y-2">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder="Promo code (QUICKBITE10)"
                    className="w-full rounded-control border border-border bg-bg py-1.5 pl-8 pr-2 text-xs text-ink placeholder:text-muted"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleApplyPromo()}
                  className="rounded-control border border-border bg-bg px-3 py-1.5 text-xs font-medium text-ink hover:border-accent"
                >
                  Apply
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-muted">Try:</span>
                {["QUICKBITE10", "FREEDEL"].map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handleApplyPromo(code)}
                    className="inline-flex items-center gap-1 rounded bg-panel px-2 py-0.5 font-medium text-accent-text hover:underline"
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    {code}
                  </button>
                ))}
              </div>
              {appliedPromo && (
                <div className="flex items-center justify-between text-xs text-success">
                  <span>Promo {appliedPromo} applied!</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedPromo(null);
                      setPromoInput("");
                    }}
                    className="underline"
                  >
                    Remove
                  </button>
                </div>
              )}
              {promoError && <div className="text-xs text-warning-text">{promoError}</div>}
            </div>

            {/* Breakdown */}
            <div className="border-t border-border pt-4 space-y-2 text-xs">
              <div className="flex justify-between text-secondary">
                <span>Subtotal</span>
                <span className="text-ink tabular-nums">{formatMoney(scenarioSubtotal, scenarioCurrency)}</span>
              </div>
              <div className="flex justify-between text-secondary">
                <span>Delivery fee ({roadDistanceKm.toFixed(1)} km)</span>
                <span className="text-ink tabular-nums">{formatMoney(deliveryFee, scenarioCurrency)}</span>
              </div>
              <div className="flex justify-between text-secondary">
                <span>Service & platform fee</span>
                <span className="text-ink tabular-nums">{formatMoney(serviceFee, scenarioCurrency)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-success font-medium">
                  <span>Promo discount ({appliedPromo})</span>
                  <span className="tabular-nums">-{formatMoney(discountAmount, scenarioCurrency)}</span>
                </div>
              )}
              {tipAmount > 0 && (
                <div className="flex justify-between text-secondary">
                  <span>Courier tip</span>
                  <span className="text-ink tabular-nums">{formatMoney(tipAmount, scenarioCurrency)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-3 text-base font-medium text-ink">
                <span>Total</span>
                <span className="tabular-nums">{formatMoney(totalAmount, scenarioCurrency)}</span>
              </div>
            </div>

            {placeOrderMutation.isError && (
              <div className="rounded-control border border-warning bg-warning-bg p-3 text-xs text-warning-text">
                {placeOrderMutation.error instanceof Error
                  ? placeOrderMutation.error.message
                  : "Could not place simulated order."}
              </div>
            )}

            <button
              type="button"
              data-testid="place-simulated-order-btn"
              disabled={!location || placeOrderMutation.isPending}
              onClick={() => placeOrderMutation.mutate()}
              className="w-full rounded-control bg-accent px-4 py-3 text-sm font-medium text-accent-on hover:bg-accent-hover disabled:opacity-50 transition-colors"
            >
              {placeOrderMutation.isPending
                ? "Processing payment & starting delivery..."
                : paymentMethod === "pay_on_delivery_demo"
                ? `Place Order · ${formatMoney(totalAmount, scenarioCurrency)} (Pay on delivery)`
                : `Pay ${formatMoney(totalAmount, scenarioCurrency)} & Place Order`}
            </button>

            <p className="text-center text-[11px] text-muted">
              Simulated checkout for Mode A partner demonstration. No real funds are charged.
            </p>
          </aside>
        </div>
      </div>
    </PageTransition>
  );
}
