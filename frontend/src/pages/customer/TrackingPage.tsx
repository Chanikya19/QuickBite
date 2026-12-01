import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowDown,
  ArrowUp,
  CloudRain,
  Clock,
  Cpu,
  FastForward,
  Flame,
  Info,
  Pause,
  Play,
  TrafficCone,
} from "lucide-react";
import { api } from "../../api/client";
import { useQuickBiteState } from "../../hooks/useQuickBiteState";
import { useTheme } from "../../hooks/useTheme";
import { AnimatedNumber, PageTransition, SkeletonBlock } from "../../components/MotionPrimitives";
import { DriverCard } from "../../components/DriverCard";
import type { EventType } from "../../types";
import { MOTION_TOKENS } from "../../tokens";

const STAGES = ["Placed", "Preparing", "Picked up", "On the way", "Arriving", "Delivered"];

export function TrackingPage() {
  const { id } = useParams();
  const orderId = id || "";
  const queryClient = useQueryClient();
  const { conditions, setSelectedOrderId } = useQuickBiteState();
  const { tokens } = useTheme();
  const reduced = useReducedMotion();

  const [autoPlay, setAutoPlay] = useState(false);

  useEffect(() => {
    if (orderId) setSelectedOrderId(orderId);
  }, [orderId, setSelectedOrderId]);

  const orderQuery = useQuery({
    queryKey: ["order", orderId],
    queryFn: () => api.getOrder(orderId),
    enabled: Boolean(orderId),
  });

  const invalidateOrder = async () => {
    await queryClient.invalidateQueries({ queryKey: ["order", orderId] });
    await queryClient.invalidateQueries({ queryKey: ["order-trace", orderId] });
    await queryClient.invalidateQueries({ queryKey: ["orders"] });
  };

  const advanceMutation = useMutation({
    mutationFn: () => api.advanceOrder(orderId),
    onSuccess: invalidateOrder,
  });

  const eventMutation = useMutation({
    mutationFn: (ev: EventType) => api.injectEvent(orderId, ev, 0.0),
    onSuccess: invalidateOrder,
  });

  useEffect(() => {
    if (!autoPlay || !orderQuery.data || orderQuery.data.stage === "Delivered") {
      if (orderQuery.data?.stage === "Delivered") setAutoPlay(false);
      return;
    }
    const intervalMs = Math.round(3200 / conditions.simSpeed);
    const idTimer = window.setInterval(() => {
      if (!advanceMutation.isPending) {
        advanceMutation.mutate();
      }
    }, intervalMs);
    return () => window.clearInterval(idTimer);
  }, [autoPlay, orderQuery.data, conditions.simSpeed, advanceMutation]);

  if (orderQuery.isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-36 w-full" />
        <SkeletonBlock className="h-24 w-full" />
      </div>
    );
  }

  if (orderQuery.isError || !orderQuery.data) {
    return (
      <div className="rounded-card border border-border bg-danger-bg p-4 text-sm text-danger-text">
        Order {orderId} not found.
      </div>
    );
  }

  const order = orderQuery.data;
  const stageIdx = Math.max(0, STAGES.indexOf(order.stage));
  const progressRatio = stageIdx / (STAGES.length - 1);
  const latestEvent = order.events[order.events.length - 1];

  return (
    <PageTransition>
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs text-secondary">
              Order {order.id} · {order.restaurant_name}
            </div>
            <h1 className="text-2xl font-medium tracking-tight text-ink">
              {order.stage === "Delivered" ? "Delivered" : `Stage: ${order.stage}`}
            </h1>
          </div>
          <Link
            to={`/behind-the-scenes?orderId=${encodeURIComponent(order.id)}`}
            data-testid="tracking-explain-link"
            className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink no-underline hover:border-accent"
          >
            <Cpu className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
            Pipeline trace
          </Link>
        </div>

        {/* Live ETA card */}
        <div className="rounded-card border border-border bg-surface p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-secondary">
                {order.stage === "Delivered" ? "Simulated delivery time" : "Remaining ETA"}
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span
                  data-testid="tracking-eta-value"
                  className="text-4xl font-medium tracking-tight text-ink tabular-nums"
                >
                  <AnimatedNumber
                    value={
                      order.stage === "Delivered"
                        ? Math.round(order.actual_delivery_min || order.elapsed_min)
                        : order.current_eta_min
                    }
                    durationMs={500}
                  />
                </span>
                <span className="text-base text-secondary">min</span>
              </div>
              <div className="mt-1 text-xs text-secondary tabular-nums">
                {order.stage === "Delivered"
                  ? `Predicted initially: ${order.initial_eta_min} min`
                  : `Window: ${order.eta_label} · ${order.confidence}`}
              </div>
            </div>

            {latestEvent && latestEvent.delta_min !== 0 && (
              <span
                className={`inline-flex items-center gap-1 rounded-control px-2.5 py-1 text-xs font-medium tabular-nums ${
                  latestEvent.delta_min > 0
                    ? "bg-danger-bg text-danger-text"
                    : "bg-accent-tint text-accent-tint-text"
                }`}
              >
                {latestEvent.delta_min > 0 ? (
                  <ArrowUp className="h-3 w-3" strokeWidth={1.5} />
                ) : (
                  <ArrowDown className="h-3 w-3" strokeWidth={1.5} />
                )}
                {latestEvent.reason}
              </span>
            )}
          </div>

          {/* Transparent disclaimer */}
          <div className="mt-3 flex items-center gap-1.5 rounded-control border border-border bg-bg px-3 py-2 text-xs text-secondary">
            <Info className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.5} />
            <span>{order.reestimate_note}</span>
          </div>
        </div>

        {/* Clean lifecycle stepper */}
        <div className="rounded-card border border-border bg-surface p-4">
          <div className="relative flex items-center justify-between">
            <div
              className="absolute left-2 right-2 top-2.5 h-[2px]"
              style={{ backgroundColor: tokens.border }}
            />
            <motion.div
              className="absolute left-2 top-2.5 h-[2px] origin-left"
              style={{ backgroundColor: tokens.accent }}
              initial={false}
              animate={{ scaleX: progressRatio }}
              transition={{
                duration: reduced ? 0 : MOTION_TOKENS.durationSlowSec,
                ease: MOTION_TOKENS.ease,
              }}
            />
            {STAGES.map((st, idx) => {
              const done = idx <= stageIdx;
              return (
                <div key={st} className="relative z-10 flex flex-col items-center">
                  <div
                    className="h-5 w-5 rounded-full border transition-colors"
                    style={{
                      backgroundColor: done ? tokens.accent : tokens.surface,
                      borderColor: done ? tokens.accent : tokens.border,
                    }}
                  />
                  <span
                    className={`mt-1.5 text-[11px] ${
                      idx === stageIdx ? "font-medium text-ink" : "text-muted"
                    }`}
                  >
                    {st}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Simple SVG route strip (no map tiles) */}
          <div className="mt-5 border-t border-border pt-4">
            <div className="flex items-center justify-between text-xs text-secondary">
              <span>{order.restaurant_name}</span>
              <span className="tabular-nums">{order.route_distance_km.toFixed(1)} km</span>
              <span>{order.zone}</span>
            </div>
            <svg
              viewBox="0 0 400 36"
              className="mt-2 h-9 w-full"
              role="img"
              aria-label={`Simulated delivery progress from ${order.restaurant_name} to ${order.zone}`}
            >
              <line
                x1="20"
                y1="18"
                x2="380"
                y2="18"
                stroke={tokens.border}
                strokeWidth="2"
                strokeDasharray="4 4"
              />
              <line
                x1="20"
                y1="18"
                x2={20 + 360 * progressRatio}
                y2="18"
                stroke={tokens.accent}
                strokeWidth="2.5"
              />
              <circle cx="20" cy="18" r="5" fill={tokens.surface} stroke={tokens.accent} strokeWidth="2" />
              <circle cx="380" cy="18" r="5" fill={tokens.surface} stroke={tokens.border} strokeWidth="2" />
              <circle
                cx={20 + 360 * progressRatio}
                cy="18"
                r="6.5"
                fill={tokens.accent}
              />
            </svg>
          </div>
        </div>

        {/* Simulation & event controls */}
        {order.stage !== "Delivered" && (
          <div className="rounded-card border border-border bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-secondary">
                Delivery simulator controls
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAutoPlay((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-control border border-border bg-bg px-2.5 py-1.5 text-xs font-medium text-ink"
                >
                  {autoPlay ? (
                    <>
                      <Pause className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Auto-play
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={advanceMutation.isPending}
                  onClick={() => advanceMutation.mutate()}
                  data-testid="advance-stage-btn"
                  className="inline-flex items-center gap-1 rounded-control bg-accent px-3 py-1.5 text-xs font-medium text-accent-on hover:bg-accent-hover disabled:opacity-60"
                >
                  <FastForward className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Advance stage
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={eventMutation.isPending}
                onClick={() => eventMutation.mutate("traffic_worsens")}
                data-testid="inject-traffic-btn"
                className="inline-flex items-center gap-1.5 rounded-control border border-border bg-bg px-3 py-2 text-xs text-ink hover:border-accent"
              >
                <TrafficCone className="h-3.5 w-3.5 text-warning-text" strokeWidth={1.5} />
                Traffic worsens
              </button>
              <button
                type="button"
                disabled={eventMutation.isPending}
                onClick={() => eventMutation.mutate("rain_starts")}
                data-testid="inject-rain-btn"
                className="inline-flex items-center gap-1.5 rounded-control border border-border bg-bg px-3 py-2 text-xs text-ink hover:border-accent"
              >
                <CloudRain className="h-3.5 w-3.5 text-warning-text" strokeWidth={1.5} />
                Rain starts
              </button>
              <button
                type="button"
                disabled={eventMutation.isPending}
                onClick={() => eventMutation.mutate("prep_delay")}
                className="inline-flex items-center gap-1.5 rounded-control border border-border bg-bg px-3 py-2 text-xs text-ink hover:border-accent"
              >
                <Flame className="h-3.5 w-3.5 text-danger-text" strokeWidth={1.5} />
                Prep delay
              </button>
              <button
                type="button"
                disabled={eventMutation.isPending}
                onClick={() => eventMutation.mutate("driver_delay")}
                className="inline-flex items-center gap-1.5 rounded-control border border-border bg-bg px-3 py-2 text-xs text-ink hover:border-accent"
              >
                <Clock className="h-3.5 w-3.5 text-danger-text" strokeWidth={1.5} />
                Driver delay
              </button>
            </div>
          </div>
        )}

        <DriverCard driver={order.driver} />

        {/* Event timeline */}
        <div className="rounded-card border border-border bg-surface p-4">
          <div className="text-xs font-medium text-secondary">ETA update history</div>
          <div className="mt-3 space-y-2">
            {order.events.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between border-b border-border pb-2 last:border-b-0 last:pb-0 text-xs"
              >
                <div>
                  <span className="font-medium text-ink">{ev.stage}</span>
                  <span className="ml-2 text-secondary">{ev.reason}</span>
                </div>
                <span className="tabular-nums text-muted">{ev.new_eta_min} min</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
