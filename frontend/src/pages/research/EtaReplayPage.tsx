import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Play, Sparkles } from "lucide-react";
import { api } from "../../api/client";
import { useQuickBiteState } from "../../hooks/useQuickBiteState";
import { useTheme } from "../../hooks/useTheme";
import { PageTransition, SkeletonBlock } from "../../components/MotionPrimitives";
import { ResearchNav } from "../../components/ResearchNav";
import { NeuralNetworkSvg, type LayerActivationSummary } from "../../components/NeuralNetworkSvg";

export function EtaReplayPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeEtaRequestId, setActiveEtaRequestId, location } = useQuickBiteState();
  const { tokens } = useTheme();

  const historyQuery = useQuery({ queryKey: ["eta-history"], queryFn: api.getEtaHistory });
  const selectedId = searchParams.get("etaId") || activeEtaRequestId || historyQuery.data?.[0]?.eta_request_id || null;

  useEffect(() => {
    if (selectedId && selectedId !== activeEtaRequestId) {
      setActiveEtaRequestId(selectedId);
    }
  }, [selectedId, activeEtaRequestId, setActiveEtaRequestId]);

  const traceQuery = useQuery({
    queryKey: ["eta-trace", selectedId],
    queryFn: () => api.getEtaTrace(selectedId!),
    enabled: Boolean(selectedId),
  });

  const [stepIdx, setStepIdx] = useState(0);
  const [replaying, setReplaying] = useState(false);
  const [detailMode, setDetailMode] = useState<"simple" | "detailed">("detailed");
  const [simRatio, setSimRatio] = useState(1.65);
  const [simWeather, setSimWeather] = useState("Rain");

  const simMutation = useMutation({
    mutationFn: () =>
      api.predictEta({
        restaurant_id: traceQuery.data!.restaurant_id,
        customer_lat: location?.latitude ?? 51.52,
        customer_lon: location?.longitude ?? -0.13,
        num_items: Number(traceQuery.data?.features?.num_items || 2),
        sim_traffic_ratio: simRatio,
        sim_weather_group: simWeather,
      }),
    onSuccess: (res) => {
      setActiveEtaRequestId(res.eta_request_id);
      setSearchParams({ etaId: res.eta_request_id });
      setStepIdx(0);
      historyQuery.refetch();
    },
  });

  const steps = traceQuery.data?.steps || [];
  useEffect(() => {
    if (!replaying || steps.length === 0) return;
    if (stepIdx >= steps.length - 1) {
      setReplaying(false);
      return;
    }
    const id = window.setTimeout(() => setStepIdx((i) => Math.min(steps.length - 1, i + 1)), 480);
    return () => window.clearTimeout(id);
  }, [replaying, stepIdx, steps.length]);

  const curStep = steps[stepIdx];

  return (
    <PageTransition>
      <div className="space-y-6">
        <ResearchNav />

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium tracking-tight text-ink">ETA request replay</h1>
            <p className="mt-1 text-sm text-secondary">
              Step-by-step execution trace recorded by the route, traffic, weather, and Keras DNN pipeline.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select ETA request"
              value={selectedId || ""}
              onChange={(e) => {
                setSearchParams({ etaId: e.target.value });
                setStepIdx(0);
                setReplaying(false);
              }}
              className="rounded-control border border-border bg-surface px-3 py-2 text-xs font-medium text-ink"
            >
              {(historyQuery.data || []).map((h) => (
                <option key={h.eta_request_id} value={h.eta_request_id}>
                  {h.eta_request_id} · {h.restaurant_name} ({h.p50_min.toFixed(1)}m)
                </option>
              ))}
            </select>

            <div className="flex rounded-control border border-border bg-surface p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setDetailMode("simple")}
                className={`rounded-[6px] px-2.5 py-1.5 font-medium ${detailMode === "simple" ? "bg-accent-tint text-accent-text" : "text-secondary"}`}
              >
                Simple
              </button>
              <button
                type="button"
                onClick={() => setDetailMode("detailed")}
                className={`rounded-[6px] px-2.5 py-1.5 font-medium ${detailMode === "detailed" ? "bg-accent-tint text-accent-text" : "text-secondary"}`}
              >
                Detailed
              </button>
            </div>
          </div>
        </div>

        {traceQuery.isLoading ? (
          <SkeletonBlock className="h-64 w-full" />
        ) : !traceQuery.data ? (
          <div className="rounded-card border border-border bg-surface p-6 text-sm text-secondary">
            No ETA requests recorded yet. Estimate an ETA from any restaurant to inspect its replay trace.
          </div>
        ) : (
          <div className="space-y-5">
            {/* Summary + replay buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-4 text-xs">
              <div className="flex flex-wrap gap-4">
                <span>
                  Request: <strong className="text-ink">{traceQuery.data.eta_request_id}</strong>
                </span>
                <span>
                  P10 / P50 / P90:{" "}
                  <strong data-testid="replay-quantiles" className="text-ink tabular-nums">
                    {traceQuery.data.p10_min.toFixed(1)} / {traceQuery.data.p50_min.toFixed(1)} /{" "}
                    {traceQuery.data.p90_min.toFixed(1)} min
                  </strong>
                </span>
                <span className="text-muted">{traceQuery.data.confidence_label}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={stepIdx === 0}
                  onClick={() => { setReplaying(false); setStepIdx((i) => Math.max(0, i - 1)); }}
                  className="rounded-control border border-border bg-bg p-1.5 text-ink disabled:opacity-40"
                  aria-label="Previous step"
                >
                  <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  data-testid="replay-btn"
                  onClick={() => { setStepIdx(0); setReplaying(true); }}
                  className="inline-flex items-center gap-1 rounded-control bg-accent px-3 py-1.5 font-medium text-accent-on"
                >
                  <Play className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Replay
                </button>
                <button
                  type="button"
                  disabled={stepIdx >= steps.length - 1}
                  onClick={() => { setReplaying(false); setStepIdx((i) => Math.min(steps.length - 1, i + 1)); }}
                  className="rounded-control border border-border bg-bg p-1.5 text-ink disabled:opacity-40"
                  aria-label="Next step"
                >
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            </div>

            {/* Step rail */}
            <div className="overflow-x-auto pb-2">
              <div className="flex min-w-[900px] gap-2">
                {steps.map((s, idx) => (
                  <button
                    key={s.step_number}
                    type="button"
                    data-testid={`trace-step-${s.step_number}`}
                    onClick={() => { setReplaying(false); setStepIdx(idx); }}
                    className={`flex-1 rounded-control border p-2.5 text-left transition-colors ${
                      idx === stepIdx ? "border-accent bg-accent-tint" : "border-border bg-surface"
                    }`}
                  >
                    <div className="flex justify-between text-[11px] tabular-nums text-muted">
                      <span>#{s.step_number}</span>
                      <span>{s.duration_ms.toFixed(1)}ms</span>
                    </div>
                    <div className="mt-1 text-xs font-medium text-ink line-clamp-2">{s.name}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Active step card */}
            {curStep && (
              <div className="rounded-card border border-border bg-surface p-6 space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-control bg-accent-tint px-2.5 py-1 font-medium text-accent-text">
                    Step {curStep.step_number} of {steps.length}
                  </span>
                  <span className="rounded-control border border-border bg-bg px-2.5 py-1 text-secondary">
                    Algorithm: {curStep.algorithm}
                  </span>
                  <span className="text-muted tabular-nums">{curStep.duration_ms.toFixed(2)} ms</span>
                </div>
                <h2 className="text-xl font-medium text-ink">{curStep.name}</h2>
                <p className="text-sm text-secondary">
                  <strong className="font-medium text-ink">Why:</strong> {curStep.why_exists}
                </p>
                {detailMode === "detailed" && (
                  <p className="text-xs text-muted">{curStep.technical_note}</p>
                )}

                {/* Special visuals */}
                {curStep.name === "Neural network forward pass" && Array.isArray(curStep.outputs.layers) ? (
                  <NeuralNetworkSvg
                    layers={curStep.outputs.layers as LayerActivationSummary[]}
                    outputQuantiles={{
                      p10: traceQuery.data.p10_min,
                      p50: traceQuery.data.p50_min,
                      p90: traceQuery.data.p90_min,
                    }}
                    animateFlow={replaying}
                  />
                ) : curStep.name === "Preprocessing" && Array.isArray(curStep.outputs.before_after_table) ? (
                  <div className="overflow-x-auto rounded-control border border-border">
                    <table className="w-full text-left text-xs tabular-nums">
                      <thead className="border-b border-border bg-bg text-secondary">
                        <tr>
                          <th className="px-3 py-2 font-medium">Feature</th>
                          <th className="px-3 py-2 font-medium">Raw</th>
                          <th className="px-3 py-2 font-medium">Scaled / encoded</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {(curStep.outputs.before_after_table as Array<{ feature: string; raw_value: unknown; scaled_value: unknown }>)
                          .slice(0, detailMode === "simple" ? 6 : 25)
                          .map((r) => (
                            <tr key={r.feature}>
                              <td className="px-3 py-2 font-medium text-ink">{r.feature}</td>
                              <td className="px-3 py-2 text-secondary">{String(r.raw_value)}</td>
                              <td className="px-3 py-2 font-medium text-accent-text">{String(r.scaled_value)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                ) : curStep.name === "SHAP explanation" ? (
                  <div className="space-y-2">
                    {traceQuery.data.shap_contributions.slice(0, 8).map((c) => {
                      const adds = c.contribution_min >= 0;
                      return (
                        <div key={c.feature} className="flex items-center justify-between border-b border-border pb-1.5 text-xs">
                          <span className="text-ink">{c.label}</span>
                          <span className={`inline-flex items-center gap-1 font-medium tabular-nums ${adds ? "text-accent-text" : "text-success"}`}>
                            {adds ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
                            {adds ? "+" : ""}{c.contribution_min.toFixed(2)} min
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <pre className="overflow-x-auto rounded-control border border-border bg-bg p-3 text-xs text-ink tabular-nums">
                    {JSON.stringify(curStep.outputs, null, 2)}
                  </pre>
                )}
              </div>
            )}

            {/* Research-only Simulation Override */}
            <div className="rounded-card border border-warning bg-warning-bg p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-medium text-warning-text">Simulation override (research only)</div>
                <div className="text-secondary">
                  Re-run this restaurant through the DNN with simulated traffic & weather overrides.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Simulated traffic ratio"
                  value={simRatio}
                  onChange={(e) => setSimRatio(Number(e.target.value))}
                  className="rounded-control border border-border bg-surface px-2.5 py-1.5 text-ink"
                >
                  <option value={1.05}>Traffic: 1.05x (Free-flow)</option>
                  <option value={1.35}>Traffic: 1.35x (Moderate)</option>
                  <option value={1.75}>Traffic: 1.75x (Heavy)</option>
                  <option value={2.15}>Traffic: 2.15x (Severe)</option>
                </select>
                <select
                  aria-label="Simulated weather"
                  value={simWeather}
                  onChange={(e) => setSimWeather(e.target.value)}
                  className="rounded-control border border-border bg-surface px-2.5 py-1.5 text-ink"
                >
                  {["Clear", "Cloudy", "Fog", "Rain", "Snow", "Storm"].map((w) => (
                    <option key={w} value={w}>{w}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={simMutation.isPending}
                  onClick={() => simMutation.mutate()}
                  className="inline-flex items-center gap-1 rounded-control bg-accent px-3 py-1.5 font-medium text-accent-on"
                >
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Run simulation
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </PageTransition>
  );
}
