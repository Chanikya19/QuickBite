import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Pause, Play, X } from "lucide-react";
import { api } from "../api/client";
import { useQuickBiteState } from "../hooks/useQuickBiteState";

interface DemoTourControllerProps {
  active: boolean;
  onStop: () => void;
  onTriggerReplay: () => void;
}

const TOUR_CAPTIONS = [
  "1/5 · Loading the Rush hour in rain scenario and live ETA badges from the trained neural network.",
  "2/5 · Selecting Hearth & Crust and adding two dishes with different prep complexities to the cart.",
  "3/5 · Placing a real order on the backend, triggering the 10-step Keras inference and SHAP trace.",
  "4/5 · Advancing delivery and injecting a 'Traffic worsens' event so the model re-estimates ETA.",
  "5/5 · Opening Behind the scenes and replaying the live 10-step neural pipeline for this order.",
];

export function DemoTourController({
  active,
  onStop,
  onTriggerReplay,
}: DemoTourControllerProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setConditions, addToCart, clearCart, setSelectedOrderId } = useQuickBiteState();

  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const demoOrderIdRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const executeStep = useCallback(
    async (targetStep: number) => {
      setBusy(true);
      try {
        if (targetStep === 0) {
          clearCart();
          setConditions((c) => ({
            ...c,
            zone: "Station Square",
            hour: 19,
            traffic_level: "High",
            weather_condition: "Rain",
            kitchen_load: 1.05,
            driver_id: 5,
          }));
          navigate("/");
        } else if (targetStep === 1) {
          const rest = await api.getRestaurantMenu(1, {
            zone: "Station Square",
            traffic_level: "High",
            weather_condition: "Rain",
            hour: 19,
            kitchen_load: 1.05,
            driver_id: 5,
          });
          clearCart();
          if (rest.menu[0]) addToCart(rest.id, rest.name, rest.menu[0]);
          if (rest.menu[4]) addToCart(rest.id, rest.name, rest.menu[4]);
          navigate(`/restaurant/${rest.id}`);
        } else if (targetStep === 2) {
          const order = await api.createOrder({
            restaurant_id: 1,
            zone: "Station Square",
            items: [
              { menu_item_id: "r1-m1", quantity: 1 },
              { menu_item_id: "r1-m5", quantity: 1 },
            ],
            driver_id: 5,
            hour: 19,
            day_of_week: 4,
            traffic_level: "High",
            weather_condition: "Rain",
            kitchen_load: 1.05,
            payment_method: "pay_on_delivery_demo",
          });
          demoOrderIdRef.current = order.id;
          setSelectedOrderId(order.id);
          clearCart();
          await queryClient.invalidateQueries({ queryKey: ["orders"] });
          navigate(`/order/${order.id}/confirmed`);
        } else if (targetStep === 3 && demoOrderIdRef.current) {
          const oid = demoOrderIdRef.current;
          await api.advanceOrder(oid, 4.0);
          await api.injectEvent(oid, "traffic_worsens", 2.0);
          await queryClient.invalidateQueries({ queryKey: ["order", oid] });
          await queryClient.invalidateQueries({ queryKey: ["order-trace", oid] });
          navigate(`/order/${oid}/track`);
        } else if (targetStep === 4 && demoOrderIdRef.current) {
          const oid = demoOrderIdRef.current;
          navigate(`/behind-the-scenes?orderId=${encodeURIComponent(oid)}`);
          window.setTimeout(() => onTriggerReplay(), 250);
        }
      } finally {
        setBusy(false);
      }
    },
    [addToCart, clearCart, navigate, onTriggerReplay, queryClient, setConditions, setSelectedOrderId]
  );

  useEffect(() => {
    if (!active) {
      setStep(0);
      setPaused(false);
      demoOrderIdRef.current = null;
      return;
    }
    executeStep(step);
  }, [active, step]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!active || paused || busy || step >= TOUR_CAPTIONS.length - 1) return;
    timerRef.current = window.setTimeout(() => {
      setStep((s) => Math.min(TOUR_CAPTIONS.length - 1, s + 1));
    }, 3400);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [active, paused, busy, step]);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onStop();
      } else if (e.key === "ArrowRight") {
        setStep((s) => Math.min(TOUR_CAPTIONS.length - 1, s + 1));
      } else if (e.key === "ArrowLeft") {
        setStep((s) => Math.max(0, s - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, onStop]);

  if (!active) return null;

  return (
    <div
      className="fixed bottom-4 left-1/2 z-50 w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 rounded-card border border-border bg-surface p-4"
      role="region"
      aria-label="Guided demo tour"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-accent">
            Guided demo {busy ? "· updating..." : ""}
          </div>
          <div className="mt-0.5 text-sm text-ink">{TOUR_CAPTIONS[step]}</div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={step === 0 || busy}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            aria-label="Previous demo step"
            className="rounded-control border border-border bg-bg p-1.5 text-ink disabled:opacity-40"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? "Resume demo" : "Pause demo"}
            className="rounded-control border border-border bg-bg p-1.5 text-ink"
          >
            {paused ? (
              <Play className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <Pause className="h-4 w-4" strokeWidth={1.5} />
            )}
          </button>
          <button
            type="button"
            disabled={step >= TOUR_CAPTIONS.length - 1 || busy}
            onClick={() => setStep((s) => Math.min(TOUR_CAPTIONS.length - 1, s + 1))}
            aria-label="Next demo step"
            className="rounded-control border border-border bg-bg p-1.5 text-ink disabled:opacity-40"
          >
            <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={onStop}
            aria-label="Exit demo tour"
            className="inline-flex items-center gap-1 rounded-control border border-border bg-bg px-2.5 py-1.5 text-xs font-medium text-secondary hover:text-ink"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
            Exit
          </button>
        </div>
      </div>
    </div>
  );
}
