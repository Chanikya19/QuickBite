import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Play,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { api } from "../../api/client";
import { useQuickBiteState } from "../../hooks/useQuickBiteState";
import { useTheme } from "../../hooks/useTheme";
import { AnimatedNumber, PageTransition, SkeletonBlock } from "../../components/MotionPrimitives";
import { BehindTheScenesNav } from "../../components/BehindTheScenesNav";
import { NeuralNetworkSvg, type LayerActivationSummary } from "../../components/NeuralNetworkSvg";
import type { TraceStep, TrafficLevel, WeatherCondition } from "../../types";
import { MOTION_TOKENS } from "../../tokens";

interface OrderReplayPageProps {
  externalReplaySignal: number;
}

export function OrderReplayPage({ externalReplaySignal }: OrderReplayPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { selectedOrderId, setSelectedOrderId } = useQuickBiteState();
  const { tokens } = useTheme();
  const reduced = useReducedMotion();

  const ordersQuery = useQuery({
    queryKey: ["orders"],
    queryFn: api.listOrders,
  });

  const urlOrderId = searchParams.get("orderId");
  const activeOrderId =
    urlOrderId || selectedOrderId || ordersQuery.data?.[0]?.id || null;

  useEffect(() => {
    if (activeOrderId && activeOrderId !== selectedOrderId) {
      setSelectedOrderId(activeOrderId);
    }
  }, [activeOrderId, selectedOrderId, setSelectedOrderId]);

  const traceQuery = useQuery({
    queryKey: ["order-trace", activeOrderId],
    queryFn: () => api.getOrderTrace(activeOrderId!),
    enabled: Boolean(activeOrderId),
  });

  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [isReplaying, setIsReplaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<0.5 | 1 | 2>(1);
  const [detailMode, setDetailMode] = useState<"simple" | "detailed">("detailed");

  // What-if controls
  const [whatIfTraffic, setWhatIfTraffic] = useState<TrafficLevel>("Jam");
  const [whatIfWeather, setWhatIfWeather] = useState<WeatherCondition>("Heavy rain");
  const whatIfMutation = useMutation({
    mutationFn: () =>
      api.runWhatIf(activeOrderId!, {
        traffic_level: whatIfTraffic,
        weather_condition: whatIfWeather,
      }),
  });

  // Trigger replay when "Run demo" finishes on this page
  useEffect(() => {
    if (externalReplaySignal > 0) {
      setActiveStepIdx(0);
      setIsReplaying(true);
    }
  }, [externalReplaySignal]);

  // Replay timer (<600ms per step at 1x -> 520ms)
  useEffect(() => {
    if (!isReplaying || !traceQuery.data) return;
    const totalSteps = traceQuery.data.steps.length;
    if (activeStepIdx >= totalSteps - 1) {
      setIsReplaying(false);
      return;
    }
    const delayMs = reduced ? 10 : Math.round(520 / replaySpeed);
    const id = window.setTimeout(() => {
      setActiveStepIdx((i) => Math.min(totalSteps - 1, i + 1));
    }, delayMs);
    return () => window.clearTimeout(id);
  }, [isReplaying, activeStepIdx, replaySpeed, traceQuery.data, reduced]);

  // Keyboard arrow navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") {
        setIsReplaying(false);
        setActiveStepIdx((i) => Math.min(9, i + 1));
      } else if (e.key === "ArrowLeft") {
        setIsReplaying(false);
        setActiveStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const steps = traceQuery.data?.steps || [];
  const currentStep: TraceStep | undefined = steps[activeStepIdx];

  const step7Outputs = useMemo(() => {
    const s7 = steps[6]?.outputs;
    if (!s7) return undefined;
    return {
      p10: Number(s7.raw_p10_min || 0),
      p50: Number(s7.raw_p50_min || 0),
      p90: Number(s7.raw_p90_min || 0),
    };
  }, [steps]);

  const startReplay = () => {
    setActiveStepIdx(0);
    setIsReplaying(true);
  };

  return (
    <PageTransition>
      <div>
        <BehindTheScenesNav orderId={activeOrderId} />

        {/* Header bar */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-medium tracking-tight text-ink">
              Pipeline trace replay
            </h1>
            <p className="mt-1 text-sm text-secondary">
              Inspect every real tensor, activation, quantile output, and SHAP value recorded when this order ran.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Order selector */}
            <label htmlFor="trace-order-select" className="sr-only">
              Choose order
            </label>
            <select
              id="trace-order-select"
              value={activeOrderId || ""}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedOrderId(nextId);
                setSearchParams({ orderId: nextId });
                setActiveStepIdx(0);
                setIsReplaying(false);
                whatIfMutation.reset();
              }}
              className="rounded-control border border-border bg-surface px-3 py-2 text-xs font-medium text-ink"
            >
              {(ordersQuery.data || []).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.id} · {o.restaurant_name} ({o.current_eta_min}m · {o.stage})
                </option>
              ))}
            </select>

            {/* Simple / Detailed toggle */}
            <div className="flex rounded-control border border-border bg-surface p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setDetailMode("simple")}
                className={`rounded-[6px] px-2.5 py-1.5 font-medium ${
                  detailMode === "simple" ? "bg-accent-tint text-accent-tint-text" : "text-secondary"
                }`}
              >
                Simple
              </button>
              <button
                type="button"
                onClick={() => setDetailMode("detailed")}
                className={`rounded-[6px] px-2.5 py-1.5 font-medium ${
                  detailMode === "detailed" ? "bg-accent-tint text-accent-tint-text" : "text-secondary"
                }`}
              >
                Detailed
              </button>
            </div>
          </div>
        </div>

        {traceQuery.isLoading ? (
          <div className="mt-6 space-y-4">
            <SkeletonBlock className="h-20 w-full" />
            <SkeletonBlock className="h-72 w-full" />
          </div>
        ) : !traceQuery.data || steps.length === 0 ? (
          <div className="mt-6 rounded-card border border-border bg-surface p-6 text-sm text-secondary">
            No traced orders available yet. Place an order in Customer app first.
          </div>
        ) : (
          <div className="mt-6 space-y-5">
            {/* Summary strip + Replay controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div>
                  <span className="text-muted">Order:</span>{" "}
                  <span className="font-medium text-ink tabular-nums">{traceQuery.data.order_id}</span>
                </div>
                <div>
                  <span className="text-muted">Predicted ETA:</span>{" "}
                  <span
                    data-testid="trace-p50-summary"
                    className="font-medium text-ink tabular-nums"
                  >
                    {traceQuery.data.current_eta_min} min
                  </span>{" "}
                  <span className="text-muted tabular-nums">
                    (P10 {traceQuery.data.p10_min.toFixed(1)} · P50 {traceQuery.data.p50_min.toFixed(1)} · P90{" "}
                    {traceQuery.data.p90_min.toFixed(1)})
                  </span>
                </div>
                <div>
                  <span className="text-muted">Total trace time:</span>{" "}
                  <span className="font-medium text-ink tabular-nums">
                    {traceQuery.data.total_duration_ms.toFixed(1)} ms
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded-control border border-border bg-bg p-0.5 text-xs">
                  {([0.5, 1, 2] as const).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setReplaySpeed(spd)}
                      className={`rounded-[6px] px-2 py-1 tabular-nums ${
                        replaySpeed === spd ? "bg-surface font-medium text-ink" : "text-secondary"
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsReplaying(false);
                    setActiveStepIdx((i) => Math.max(0, i - 1));
                  }}
                  disabled={activeStepIdx === 0}
                  aria-label="Previous step"
                  className="rounded-control border border-border bg-bg p-2 text-ink disabled:opacity-40"
                >
                  <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  onClick={startReplay}
                  data-testid="replay-pipeline-btn"
                  className="inline-flex items-center gap-1.5 rounded-control bg-accent px-3 py-2 text-xs font-medium text-accent-on hover:bg-accent-hover"
                >
                  <Play className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Replay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsReplaying(false);
                    setActiveStepIdx((i) => Math.min(steps.length - 1, i + 1));
                  }}
                  disabled={activeStepIdx >= steps.length - 1}
                  aria-label="Next step"
                  className="rounded-control border border-border bg-bg p-2 text-ink disabled:opacity-40"
                >
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            </div>

            {/* Horizontal 10-step rail */}
            <div className="relative overflow-x-auto pb-2">
              <div className="grid min-w-[780px] grid-cols-10 gap-2">
                {steps.map((step, idx) => {
                  const isActive = idx === activeStepIdx;
                  const isPast = idx < activeStepIdx;
                  return (
                    <button
                      key={step.step_number}
                      type="button"
                      onClick={() => {
                        setIsReplaying(false);
                        setActiveStepIdx(idx);
                      }}
                      data-testid={`rail-step-${step.step_number}`}
                      className={`relative rounded-control border p-2.5 text-left transition-colors ${
                        isActive
                          ? "border-accent bg-accent-tint"
                          : isPast
                          ? "border-border bg-surface"
                          : "border-border bg-bg"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                        <span
                          className={`rounded px-1 py-0.5 ${
                            isActive
                              ? "bg-surface font-medium text-accent-tint-text"
                              : "text-muted"
                          }`}
                        >
                          #{step.step_number}
                        </span>
                        <span className="text-muted">{step.duration_ms.toFixed(0)}ms</span>
                      </div>
                      <div className="mt-1.5 text-xs font-medium text-ink line-clamp-2">
                        {step.name}
                      </div>
                      {isActive && (
                        <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-accent" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active step detail card */}
            {currentStep && (
              <div
                data-testid={`active-step-card-${currentStep.step_number}`}
                className="rounded-card border border-border bg-surface p-6 space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-control bg-accent-tint px-2.5 py-1 text-xs font-medium text-accent-tint-text tabular-nums">
                        Step {currentStep.step_number} of {steps.length}
                      </span>
                      <span className="rounded-control border border-border bg-bg px-2.5 py-1 text-xs font-medium text-secondary">
                        Algorithm: {currentStep.algorithm}
                      </span>
                      <span className="text-xs text-muted tabular-nums">
                        {currentStep.duration_ms.toFixed(2)} ms
                      </span>
                    </div>
                    <h2 className="mt-2 text-xl font-medium text-ink">{currentStep.name}</h2>
                    <p className="mt-1 text-sm text-secondary">
                      <span className="font-medium text-ink">Why this step exists:</span>{" "}
                      {currentStep.why_exists}
                    </p>
                    {detailMode === "detailed" && (
                      <p className="mt-1 text-xs text-muted">{currentStep.technical_note}</p>
                    )}
                  </div>
                </div>

                {/* Step-specific special visual */}
                <StepVisual
                  step={currentStep}
                  detailMode={detailMode}
                  step7Outputs={step7Outputs}
                  animateFlow={isReplaying}
                  tokens={tokens}
                />
              </div>
            )}

            {/* Same order, different conditions (What-If) */}
            <div className="rounded-card border border-border bg-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-medium text-ink">
                    Same order, different conditions
                  </h2>
                  <p className="text-xs text-secondary">
                    Re-runs the actual trained model on this exact order under different traffic or weather.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="What-if traffic level"
                    value={whatIfTraffic}
                    onChange={(e) => setWhatIfTraffic(e.target.value as TrafficLevel)}
                    className="rounded-control border border-border bg-bg px-2.5 py-1.5 text-xs text-ink"
                  >
                    {(["Low", "Medium", "High", "Jam"] as TrafficLevel[]).map((t) => (
                      <option key={t} value={t}>
                        Traffic: {t}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="What-if weather condition"
                    value={whatIfWeather}
                    onChange={(e) => setWhatIfWeather(e.target.value as WeatherCondition)}
                    className="rounded-control border border-border bg-bg px-2.5 py-1.5 text-xs text-ink"
                  >
                    {(["Clear", "Cloudy", "Rain", "Heavy rain", "Fog", "Storm"] as WeatherCondition[]).map((w) => (
                      <option key={w} value={w}>
                        Weather: {w}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={whatIfMutation.isPending}
                    onClick={() => whatIfMutation.mutate()}
                    data-testid="run-whatif-btn"
                    className="inline-flex items-center gap-1.5 rounded-control bg-accent px-3 py-1.5 text-xs font-medium text-accent-on hover:bg-accent-hover"
                  >
                    <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
                    {whatIfMutation.isPending ? "Running model..." : "Run what-if"}
                  </button>
                </div>
              </div>

              {whatIfMutation.data && (
                <div className="space-y-3 border-t border-border pt-4">
                  <div className="flex flex-wrap items-center gap-4 text-sm">
                    <span className="text-secondary tabular-nums">
                      Original ETA: <strong className="font-medium text-ink">{whatIfMutation.data.baseline_eta_min} min</strong>
                    </span>
                    <span className="text-secondary tabular-nums">
                      What-if ETA: <strong className="font-medium text-ink">{whatIfMutation.data.what_if_eta_min} min</strong>
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-control px-2.5 py-1 text-xs font-medium tabular-nums ${
                        whatIfMutation.data.eta_delta_min > 0
                          ? "bg-danger-bg text-danger-text"
                          : "bg-accent-tint text-accent-tint-text"
                      }`}
                    >
                      {whatIfMutation.data.eta_delta_min > 0 ? "+" : ""}
                      {whatIfMutation.data.eta_delta_min} min change
                    </span>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    {whatIfMutation.data.step_diffs.map((d) => (
                      <div
                        key={d.step_number}
                        className={`rounded-control border p-2.5 text-xs ${
                          d.changed ? "border-accent bg-accent-tint" : "border-border bg-bg"
                        }`}
                      >
                        <div className="flex items-center justify-between font-medium text-ink">
                          <span>
                            {d.step_number}. {d.name}
                          </span>
                          <span className="text-[11px] text-secondary">
                            {d.changed ? "Changed" : "Unchanged"}
                          </span>
                        </div>
                        <div className="mt-1 text-secondary">
                          {d.baseline_summary} → <span className="font-medium text-ink">{d.what_if_summary}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </PageTransition>
  );
}

function StepVisual({
  step,
  detailMode,
  step7Outputs,
  animateFlow,
  tokens,
}: {
  step: TraceStep;
  detailMode: "simple" | "detailed";
  step7Outputs?: { p10: number; p50: number; p90: number };
  animateFlow: boolean;
  tokens: ReturnType<typeof useTheme>["tokens"];
}) {
  const n = step.step_number;
  const out = step.outputs;

  // Step 3: Preprocessing before/after table with arrows
  if (n === 3) {
    const rows = (
      (out.before_after_table as Array<{
        feature: string;
        kind: string;
        raw_value: unknown;
        encoded_or_filled: unknown;
        scaled_value: number;
      }>) || []
    ).slice(0, detailMode === "simple" ? 6 : 24);
    return (
      <div className="overflow-x-auto rounded-control border border-border">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-bg text-secondary">
            <tr>
              <th className="px-3 py-2 font-medium">Feature</th>
              <th className="px-3 py-2 font-medium">Raw</th>
              <th className="px-2 py-2" aria-hidden="true" />
              <th className="px-3 py-2 font-medium">Filled / encoded</th>
              <th className="px-2 py-2" aria-hidden="true" />
              <th className="px-3 py-2 font-medium">Scaled z-score</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border tabular-nums">
            {rows.map((r) => (
              <tr key={r.feature} className="bg-surface">
                <td className="px-3 py-2 font-medium text-ink">{r.feature}</td>
                <td className="px-3 py-2 text-secondary">{String(r.raw_value ?? "null")}</td>
                <td className="px-2 py-2 text-muted">→</td>
                <td className="px-3 py-2 text-ink">{String(r.encoded_or_filled)}</td>
                <td className="px-2 py-2 text-muted">→</td>
                <td className="px-3 py-2 font-medium text-accent">{r.scaled_value.toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Step 5: Two compact embedding vector strips
  if (n === 5) {
    const restVec = (out.restaurant_vector as number[]) || [];
    const drvVec = (out.driver_vector as number[]) || [];
    return (
      <div className="space-y-4">
        <EmbeddingStrip
          title={`Restaurant embedding (vocab #${out.restaurant_vocab_index}, dim=${out.embedding_dim})`}
          values={restVec}
        />
        <EmbeddingStrip
          title={`Driver embedding (vocab #${out.driver_vocab_index}, dim=${out.embedding_dim})`}
          values={drvVec}
        />
      </div>
    );
  }

  // Step 6: Live Neural Network SVG
  if (n === 6) {
    const layers = (out.layers as LayerActivationSummary[]) || [];
    return (
      <div className="space-y-3">
        <NeuralNetworkSvg
          layers={layers}
          outputQuantiles={step7Outputs}
          animateFlow={animateFlow}
        />
        {detailMode === "detailed" && (
          <div className="grid gap-2 sm:grid-cols-4">
            {layers.map((l) => (
              <div key={l.layer} className="rounded-control border border-border bg-bg p-3 text-xs tabular-nums">
                <div className="font-medium text-ink">{l.layer}</div>
                <div className="mt-1 text-secondary">Shape: [{l.shape.join(", ")}]</div>
                <div className="text-secondary">Mean |act|: {l.mean_abs_activation.toFixed(3)}</div>
                <div className="text-accent">Active ReLUs: {Math.round(l.active_relu_share * 100)}%</div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Step 7: Three markers on a time axis (P10, P50, P90)
  if (n === 7) {
    const p10 = Number(out.raw_p10_min || 0);
    const p50 = Number(out.raw_p50_min || 0);
    const p90 = Number(out.raw_p90_min || 0);
    const minAxis = Math.max(0, Math.floor(p10 - 6));
    const maxAxis = Math.ceil(p90 + 6);
    const pos = (v: number) => ((v - minAxis) / Math.max(1, maxAxis - minAxis)) * 440 + 40;
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-control border border-border bg-bg p-3">
            <div className="text-xs text-muted">P10 (optimistic)</div>
            <div className="mt-1 text-xl font-medium text-ink tabular-nums">
              <AnimatedNumber value={p10} decimals={1} durationMs={380} /> min
            </div>
          </div>
          <div className="rounded-control border border-accent bg-accent-tint p-3">
            <div className="text-xs font-medium text-accent-tint-text">P50 (predicted ETA)</div>
            <div className="mt-1 text-xl font-medium text-ink tabular-nums">
              <AnimatedNumber value={p50} decimals={1} durationMs={380} /> min
            </div>
          </div>
          <div className="rounded-control border border-border bg-bg p-3">
            <div className="text-xs text-muted">P90 (cautious)</div>
            <div className="mt-1 text-xl font-medium text-ink tabular-nums">
              <AnimatedNumber value={p90} decimals={1} durationMs={380} /> min
            </div>
          </div>
        </div>

        <svg viewBox="0 0 520 74" className="w-full h-auto" role="img" aria-label="P10 P50 P90 quantile markers on time axis">
          <line x1="40" y1="36" x2="480" y2="36" stroke={tokens.border} strokeWidth="2" />
          <line x1={pos(p10)} y1="36" x2={pos(p90)} y2="36" stroke={tokens.accent} strokeWidth="4" strokeOpacity={0.35} />
          {[
            { label: "P10", val: p10, main: false },
            { label: "P50 ETA", val: p50, main: true },
            { label: "P90", val: p90, main: false },
          ].map((m) => (
            <g key={m.label}>
              <circle
                cx={pos(m.val)}
                cy="36"
                r={m.main ? 7 : 5}
                fill={m.main ? tokens.accent : tokens.surface}
                stroke={tokens.accent}
                strokeWidth="2"
              />
              <text x={pos(m.val)} y="18" textAnchor="middle" fill={tokens.text} fontSize="11" fontWeight="500">
                {m.label}
              </text>
              <text x={pos(m.val)} y="60" textAnchor="middle" fill={tokens.secondary} fontSize="11">
                {m.val.toFixed(1)}m
              </text>
            </g>
          ))}
        </svg>
      </div>
    );
  }

  // Step 9: SHAP bars with arrows + model-computed suggestions
  if (n === 9) {
    const contribs = (
      (out.contributions as Array<{
        feature: string;
        label: string;
        contribution_min: number;
        raw_value: unknown;
      }>) || []
    ).slice(0, detailMode === "simple" ? 5 : 10);
    const maxAbs = Math.max(1, ...contribs.map((c) => Math.abs(c.contribution_min)));
    const suggestions = (
      (out.suggestions as Array<{
        title: string;
        detail: string;
        predicted_eta_min: number;
        saves_min: number;
      }>) || []
    );

    return (
      <div className="space-y-4">
        <div className="text-xs text-secondary tabular-nums">
          Method: {String(out.method)} · Baseline ETA {Number(out.baseline_eta_min).toFixed(1)} min → Predicted{" "}
          {Number(out.predicted_p50_min).toFixed(1)} min
        </div>
        <div className="space-y-2">
          {contribs.map((c) => {
            const adds = c.contribution_min >= 0;
            const pct = Math.min(100, (Math.abs(c.contribution_min) / maxAbs) * 100);
            return (
              <div key={c.feature} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-ink">
                    {c.label}{" "}
                    {detailMode === "detailed" && (
                      <span className="text-muted">({String(c.raw_value)})</span>
                    )}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 font-medium tabular-nums ${
                      adds ? "text-danger-text" : "text-accent"
                    }`}
                  >
                    {adds ? (
                      <ArrowUp className="h-3 w-3" strokeWidth={1.5} />
                    ) : (
                      <ArrowDown className="h-3 w-3" strokeWidth={1.5} />
                    )}
                    {adds ? "+" : ""}
                    {c.contribution_min.toFixed(2)} min
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-bg">
                  <div
                    className="h-2 rounded-full"
                    style={{
                      width: `${Math.max(4, pct)}%`,
                      backgroundColor: adds ? tokens.dangerText : tokens.accent,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {suggestions.length > 0 && (
          <div className="border-t border-border pt-4">
            <div className="text-xs font-medium text-secondary">
              What would reduce this ETA (re-run through ETA-DNN)
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {suggestions.map((s) => (
                <div key={s.title} className="rounded-control border border-border bg-bg p-3 text-xs">
                  <div className="font-medium text-ink">{s.title}</div>
                  <div className="mt-0.5 text-secondary">{s.detail}</div>
                  <div className="mt-1.5 inline-flex items-center gap-1 font-medium text-accent tabular-nums">
                    <ArrowDown className="h-3 w-3" strokeWidth={1.5} />
                    Saves {s.saves_min} min (→ {s.predicted_eta_min} min)
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Generic tidy key-value / table view for Steps 1, 2, 4, 8, 10
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-control border border-border bg-bg p-3.5">
        <div className="text-xs font-medium text-secondary">Step inputs</div>
        <dl className="mt-2 space-y-1.5 text-xs">
          {Object.entries(step.inputs).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2">
              <dt className="text-muted">{k}</dt>
              <dd className="font-medium text-ink tabular-nums text-right">
                {typeof v === "object" ? JSON.stringify(v) : String(v)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="rounded-control border border-border bg-bg p-3.5">
        <div className="text-xs font-medium text-secondary">Step outputs</div>
        {n === 4 && Array.isArray(out.derived_features) ? (
          <dl className="mt-2 space-y-1.5 text-xs">
            {(out.derived_features as Array<{ name: string; label: string; value: number }>).map(
              (f) => (
                <div key={f.name} className="flex justify-between gap-2">
                  <dt className="text-muted">{f.label}</dt>
                  <dd className="font-medium text-ink tabular-nums">{f.value}</dd>
                </div>
              )
            )}
          </dl>
        ) : n === 2 && Array.isArray(out.checks) ? (
          <div className="mt-2 space-y-1.5 text-xs">
            {(out.checks as Array<{ check: string; passed: boolean; value: unknown }>).map(
              (c) => (
                <div key={c.check} className="flex justify-between gap-2">
                  <span className="text-muted">{c.check} ({String(c.value)})</span>
                  <span className={c.passed ? "font-medium text-accent" : "font-medium text-danger-text"}>
                    {c.passed ? "PASS" : "FAIL"}
                  </span>
                </div>
              )
            )}
          </div>
        ) : (
          <dl className="mt-2 space-y-1.5 text-xs">
            {Object.entries(out).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2">
                <dt className="text-muted">{k}</dt>
                <dd className="font-medium text-ink tabular-nums text-right">
                  {typeof v === "object" ? JSON.stringify(v) : String(v)}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}

function EmbeddingStrip({ title, values }: { title: string; values: number[] }) {
  return (
    <div>
      <div className="text-xs font-medium text-secondary">{title}</div>
      <div className="mt-1.5 grid grid-cols-4 gap-1.5 sm:grid-cols-8">
        {values.map((v, idx) => (
          <div
            key={idx}
            className={`rounded-control border px-2 py-2 text-center text-xs tabular-nums ${
              v >= 0
                ? "border-accent bg-accent-tint text-accent-tint-text"
                : "border-border bg-bg text-secondary"
            }`}
          >
            <div className="text-[10px] text-muted">d{idx}</div>
            <div className="font-medium">{v.toFixed(3)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
