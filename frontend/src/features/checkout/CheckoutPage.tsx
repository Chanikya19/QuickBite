import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  MapPin,
  CreditCard,
  Banknote,
  ShieldCheck,
  Loader2,
  ArrowLeft,
  Sparkles,
} from "lucide-react";
import { api } from "../../services/api";
import { useAppState } from "../../hooks/useAppState";
import { LocationPicker } from "../../components/LocationSelectorModal";
import { PageTransition } from "../../components/MotionPrimitives";

export const CheckoutPage: React.FC = () => {
  const { cart, confirmedLocation, setConfirmedLocation, refreshCart } = useAppState();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [customerName, setCustomerName] = useState("Aarav Sharma");
  const [contactPhone, setContactPhone] = useState("+1 (415) 890-3412");
  const [orderNotes, setOrderNotes] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"Demo Online Payment" | "Cash on Delivery">(
    "Demo Online Payment"
  );
  const [formError, setFormError] = useState<string | null>(null);

  const placeOrderMutation = useMutation({
    mutationFn: () => {
      if (!confirmedLocation) {
        throw new Error("Please select or confirm a delivery location first.");
      }
      return api.createOrder({
        session_id: "default",
        customer_name: customerName.trim(),
        contact_phone: contactPhone.trim(),
        delivery_address: confirmedLocation.formatted_address,
        neighborhood: confirmedLocation.neighborhood || "Selected Area",
        order_notes: orderNotes.trim() || undefined,
        latitude: confirmedLocation.latitude,
        longitude: confirmedLocation.longitude,
        accuracy_m: confirmedLocation.accuracy_m ?? null,
        selection_method: confirmedLocation.selection_method,
        delivery_location_id: confirmedLocation.id,
        payment_method: paymentMethod,
      });
    },
    onSuccess: async (order) => {
      await refreshCart();
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      navigate(`/orders/${order.id}/confirmation`);
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!confirmedLocation || confirmedLocation.formatted_address.trim().length < 5) {
      setFormError("Please select or enter a valid delivery address.");
      return;
    }
    if (customerName.trim().length < 2) {
      setFormError("Please enter a valid recipient name.");
      return;
    }
    placeOrderMutation.mutate();
  };

  if (!cart || cart.items.length === 0) {
    return (
      <PageTransition className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-[#EAE7E2] bg-white p-10 shadow-card">
          <h1 className="text-2xl font-bold text-[#20201E]">Your cart is empty</h1>
          <p className="mt-2 text-sm text-[#77736D]">
            Add dishes from any kitchen before checking out.
          </p>
          <Link
            to="/restaurants"
            className="mt-6 inline-block rounded-full bg-[#E85D3F] px-6 py-3 text-sm font-semibold text-white"
          >
            Browse Restaurants
          </Link>
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to={`/restaurants/${cart.restaurant_id}`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#77736D] hover:text-[#20201E]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to {cart.restaurant_name}</span>
      </Link>

      <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#20201E]">
        Checkout
      </h1>
      <p className="mt-1 text-sm text-[#77736D]">
        Confirm your delivery location. Route distance, live traffic, and weather are automatically analyzed by QuickBite Intelligence when you place your order.
      </p>

      <form onSubmit={handleSubmit} className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Left Column: Address + Interactive Map, Contact, Payment */}
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-[#E85D3F]" />
                <h2 className="text-lg font-bold text-[#20201E]">1. Delivery Address & Pin</h2>
              </div>
              <span className="rounded-full bg-[#FAF9F6] px-2.5 py-0.5 text-[11px] font-medium text-[#77736D]">
                {confirmedLocation
                  ? confirmedLocation.selection_method === "gps"
                    ? "GPS Location"
                    : "Manual Pin"
                  : "Location Needed"}
              </span>
            </div>

            <div className="mt-4">
              <LocationPicker
                compact
                initialLocation={confirmedLocation}
                onConfirm={(loc) => setConfirmedLocation(loc)}
              />
            </div>

            <div className="mt-4 rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-4 py-3 text-xs">
              <span className="font-semibold text-[#77736D]">Confirmed dropoff: </span>
              <span className="font-medium text-[#20201E]">
                {confirmedLocation
                  ? confirmedLocation.formatted_address
                  : "No delivery location confirmed yet — search your address or use GPS above."}
              </span>
            </div>
          </section>

          <section className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
            <h2 className="text-lg font-bold text-[#20201E]">2. Contact Details & Order Notes</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#77736D]">Full Name</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-4 py-2.5 text-sm text-[#20201E] focus:border-[#E85D3F] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#77736D]">Phone Number</label>
                <input
                  type="tel"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-4 py-2.5 text-sm text-[#20201E] focus:border-[#E85D3F] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#77736D]">
                  Delivery Notes / Gate Instructions (Optional)
                </label>
                <textarea
                  rows={2}
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Apartment buzzer code, leave at reception, extra napkins..."
                  className="mt-1.5 w-full rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-4 py-2 text-sm text-[#20201E] focus:border-[#E85D3F] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
            <h2 className="text-lg font-bold text-[#20201E]">3. Payment Method</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPaymentMethod("Demo Online Payment")}
                className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition ${
                  paymentMethod === "Demo Online Payment"
                    ? "border-[#E85D3F] bg-[#FFF0EB]"
                    : "border-[#EAE7E2] bg-[#FAF9F6]"
                }`}
              >
                <CreditCard className="h-5 w-5 text-[#E85D3F]" />
                <div>
                  <p className="text-sm font-bold text-[#20201E]">Demo Online Payment</p>
                  <p className="text-xs text-[#77736D]">Instant simulated authorization</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod("Cash on Delivery")}
                className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition ${
                  paymentMethod === "Cash on Delivery"
                    ? "border-[#E85D3F] bg-[#FFF0EB]"
                    : "border-[#EAE7E2] bg-[#FAF9F6]"
                }`}
              >
                <Banknote className="h-5 w-5 text-[#26845B]" />
                <div>
                  <p className="text-sm font-bold text-[#20201E]">Cash on Delivery</p>
                  <p className="text-xs text-[#77736D]">Pay courier upon arrival</p>
                </div>
              </button>
            </div>
          </section>
        </div>

        {/* Right Column: Order Summary */}
        <aside className="lg:col-span-5">
          <div className="sticky top-24 rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
            <h2 className="text-lg font-bold text-[#20201E]">Order Summary</h2>
            <p className="mt-0.5 text-xs font-medium text-[#77736D]">{cart.restaurant_name}</p>

            <div className="mt-4 divide-y divide-[#EAE7E2] border-y border-[#EAE7E2]">
              {cart.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#20201E]">
                      {item.quantity} × {item.item_name}
                    </p>
                    <p className="text-xs text-[#77736D] tabular-nums">
                      ${item.unit_price.toFixed(2)} each
                    </p>
                  </div>
                  <span className="font-semibold text-[#20201E] tabular-nums">
                    ${item.line_total.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between text-[#77736D]">
                <span>Subtotal</span>
                <span className="tabular-nums">${cart.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-[#77736D]">
                <span>Delivery charges</span>
                <span className="tabular-nums">${cart.delivery_fee.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-[#77736D]">
                <span>Taxes (8.5%)</span>
                <span className="tabular-nums">${cart.taxes.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-t border-[#EAE7E2] pt-3 text-base font-bold text-[#20201E]">
                <span>Total Amount</span>
                <span className="tabular-nums">${cart.total.toFixed(2)}</span>
              </div>
            </div>

            <div className="mt-4 flex items-start gap-2 rounded-xl bg-[#FAF9F6] p-3 text-[11px] text-[#77736D]">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E85D3F]" />
              <span>
                Automatic route, traffic, and Open-Meteo weather intelligence will compute your P10–P90 arrival window at placement.
              </span>
            </div>

            {formError && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={placeOrderMutation.isPending}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#E85D3F] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-[#D44D30] disabled:opacity-60"
            >
              {placeOrderMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Calculating Route & DNN ETA...</span>
                </>
              ) : (
                <span>Place Order</span>
              )}
            </button>

            <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[11px] text-[#77736D]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#26845B]" />
              <span>Demo checkout — no real charges are made</span>
            </p>
          </div>
        </aside>
      </form>
    </PageTransition>
  );
};
