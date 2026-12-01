import React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, RotateCcw, X, CloudRain, TrafficCone, Flame, Clock } from "lucide-react";
import { api } from "../api/client";
import { useQuickBiteState } from "../hooks/useQuickBiteState";
import type { EventType, TrafficLevel, WeatherCondition } from "../types";

interface DemoControlsDrawerProps {
  open: boolean;
  onClose: () => void;
  onStartDemoTour: () => void;
}

const TRAFFIC_OPTIONS: TrafficLevel[] = ["Low", "Medium", "High", "Jam"];
const WEATHER_OPTIONS: WeatherCondition[] = [
  "Clear",
  "Cloudy",
  "Rain",
  "Heavy rain",
  "Fog",
  "Storm",
];

export function DemoControlsDrawer({
  open,
  onClose,
  onStartDemoTour,
}: DemoControlsDrawerProps) {
  const {
    conditions,
    setConditions,
    applyScenario,
    resetConditions,
    selectedOrderId,
  } = useQuickBiteState();
  const queryClient = useQueryClient();

  const scenariosQuery = useQuery({
    queryKey: ["demo-scenarios"],
    queryFn: api.getDemoScenarios,
    enabled: open,
  });

  const driversQuery = useQuery({
    queryKey: ["drivers"],
    queryFn: api.getDrivers,
    enabled: open,
  });

  const activeOrderQuery = useQuery({
    queryKey: ["order", selectedOrderId],
    queryFn: () => api.getOrder(selectedOrderId!),
    enabled: open && Boolean(selectedOrderId),
  });

  if (!open) return null;

  const handleInject = async (ev: EventType) => {
    if (!selectedOrderId) return;
    await api.injectEvent(selectedOrderId, ev, 0.0);
    await queryClient.invalidateQueries({ queryKey: ["order", selectedOrderId] });
    await queryClient.invalidateQueries({ queryKey: ["order-trace", selectedOrderId] });
    await queryClient.invalidateQueries({ queryKey: ["orders"] });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/30"
      role="dialog"
      aria-modal="true"
      aria-label="Demo controls (simulated)"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-border bg-surface">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-medium text-ink">Demo controls (simulated)</h2>
            <p className="text-xs text-muted">
              Conditions feed directly into the trained Keras model.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close demo controls"
            className="rounded-control border border-border p-1.5 text-secondary hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Guided presentation run */}
          <div className="rounded-card border border-border bg-accent-tint p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-accent-tint-text">
                  Guided presentation tour
                </div>
                <p className="mt-0.5 text-xs text-secondary">
                  Auto-plays browse, order, live tracking event, and 10-step trace replay.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartDemoTour();
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-control bg-accent px-3 py-2 text-xs font-medium text-accent-on hover:bg-accent-hover transition-colors"
              >
                <Play className="h-3.5 w-3.5" strokeWidth={1.5} />
                Run demo
              </button>
            </div>
          </div>

          {/* Scenario presets */}
          <div>
            <div className="text-xs font-medium text-secondary">Scenario presets</div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(scenariosQuery.data || []).map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => applyScenario(sc)}
                  className="rounded-control border border-border bg-bg p-2.5 text-left hover:border-accent transition-colors"
                >
                  <div className="text-xs font-medium text-ink">{sc.name}</div>
                  <div className="mt-0.5 text-xs text-muted line-clamp-2">{sc.description}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Traffic & Weather */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="demo-traffic" className="block text-xs font-medium text-secondary">
                Traffic level
              </label>
              <select
                id="demo-traffic"
                value={conditions.traffic_level}
                onChange={(e) =>
                  setConditions((c) => ({ ...c, traffic_level: e.target.value as TrafficLevel }))
                }
                className="mt-1.5 w-full rounded-control border border-border bg-bg px-2.5 py-2 text-sm text-ink"
              >
                {TRAFFIC_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="demo-weather" className="block text-xs font-medium text-secondary">
                Weather condition
              </label>
              <select
                id="demo-weather"
                value={conditions.weather_condition}
                onChange={(e) =>
                  setConditions((c) => ({
                    ...c,
                    weather_condition: e.target.value as WeatherCondition,
                  }))
                }
                className="mt-1.5 w-full rounded-control border border-border bg-bg px-2.5 py-2 text-sm text-ink"
              >
                {WEATHER_OPTIONS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Hour & Kitchen Load */}
          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs">
                <label htmlFor="demo-hour" className="font-medium text-secondary">
                  Time of day
                </label>
                <span className="tabular-nums text-ink">{conditions.hour}:00</span>
              </div>
              <input
                id="demo-hour"
                type="range"
                min={0}
                max={23}
                value={conditions.hour}
                onChange={(e) =>
                  setConditions((c) => ({ ...c, hour: Number(e.target.value) }))
                }
                className="mt-1.5 w-full accent-accent"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <label htmlFor="demo-load" className="font-medium text-secondary">
                  Kitchen load
                </label>
                <span className="tabular-nums text-ink">{conditions.kitchen_load.toFixed(2)}x</span>
              </div>
              <input
                id="demo-load"
                type="range"
                min={0.25}
                max={1.45}
                step={0.05}
                value={conditions.kitchen_load}
                onChange={(e) =>
                  setConditions((c) => ({ ...c, kitchen_load: Number(e.target.value) }))
                }
                className="mt-1.5 w-full accent-accent"
              />
            </div>
          </div>

          {/* Driver & Simulation speed */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="demo-driver" className="block text-xs font-medium text-secondary">
                Assigned driver
              </label>
              <select
                id="demo-driver"
                value={conditions.driver_id}
                onChange={(e) =>
                  setConditions((c) => ({ ...c, driver_id: Number(e.target.value) }))
                }
                className="mt-1.5 w-full rounded-control border border-border bg-bg px-2.5 py-2 text-sm text-ink"
              >
                {(driversQuery.data || []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.vehicle_type}, {d.experience_months}m)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className="block text-xs font-medium text-secondary">Simulation speed</span>
              <div className="mt-1.5 flex gap-1.5">
                {([1, 2, 4] as const).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setConditions((c) => ({ ...c, simSpeed: spd }))}
                    className={`flex-1 rounded-control border px-2 py-2 text-xs font-medium tabular-nums ${
                      conditions.simSpeed === spd
                        ? "border-accent bg-accent-tint text-accent-tint-text"
                        : "border-border bg-bg text-secondary"
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Inject events on current active order */}
          {selectedOrderId &&
            activeOrderQuery.data &&
            activeOrderQuery.data.stage !== "Delivered" && (
              <div className="rounded-card border border-border bg-bg p-3.5">
                <div className="text-xs font-medium text-secondary">
                  Inject event on order {selectedOrderId}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleInject("traffic_worsens")}
                    className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-2 text-xs text-ink hover:border-accent"
                  >
                    <TrafficCone className="h-3.5 w-3.5 text-warning-text" strokeWidth={1.5} />
                    Traffic worsens
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInject("rain_starts")}
                    className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-2 text-xs text-ink hover:border-accent"
                  >
                    <CloudRain className="h-3.5 w-3.5 text-warning-text" strokeWidth={1.5} />
                    Rain starts
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInject("prep_delay")}
                    className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-2 text-xs text-ink hover:border-accent"
                  >
                    <Flame className="h-3.5 w-3.5 text-danger-text" strokeWidth={1.5} />
                    Prep delay
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInject("driver_delay")}
                    className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-2 text-xs text-ink hover:border-accent"
                  >
                    <Clock className="h-3.5 w-3.5 text-danger-text" strokeWidth={1.5} />
                    Driver delay
                  </button>
                </div>
              </div>
            )}
        </div>

        <div className="flex items-center justify-between border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={resetConditions}
            className="inline-flex items-center gap-1.5 rounded-control border border-border bg-bg px-3 py-2 text-xs font-medium text-secondary hover:text-ink"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
            Reset defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-control bg-accent px-4 py-2 text-xs font-medium text-accent-on hover:bg-accent-hover"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
