import React, { useEffect, useId, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Activity,
  ArrowRight,
  Cpu,
  Gauge,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Zap,
} from "lucide-react";
import { useTheme } from "../hooks/useTheme";
import type { EtaPredictResponse, TraceStep } from "../types";
import type { LayerActivationSummary } from "./NeuralNetworkSvg";

interface EtaPipelineVisualizerProps {
  eta: EtaPredictResponse;
  onReplayAll?: () => void;
}

interface StageMeta {
  id: string;
  shortLabel: string;
  title: string;
  subtitle: string;
}

const PIPELINE_STAGES: StageMeta[] = [
  {
    id: "signals",
    shortLabel: "1. Live Signals",
    title: "Real-world signal ingestion",
    subtitle: "Location pin, OSRM road route, traffic ratio, and Open-Meteo weather",
  },
  {
    id: "preprocessing",
    shortLabel: "2. Feature & Scale",
    title: "Canonical feature spec & Z-score scaling",
    subtitle: "Locks 22 raw features into feature_spec.json order & standardizes floats",
  },
  {
    id: "embeddings",
    shortLabel: "3. Embeddings",
    title: "Learned entity embedding lookup",
    subtitle: "Maps cuisine, weather group, and courier ID into dense vectors & fuses tensor",
  },
  {
    id: "dnn",
    shortLabel: "4. Neural Pass",
    title: "ETA-DNN forward propagation (256 → 128 → 64 → 32)",
    subtitle: "Non-linear BatchNorm + ReLU layers extract delivery time interactions",
  },
  {
    id: "quantiles",
    shortLabel: "5. Quantiles",
    title: "Pinball quantile head & confidence bounds",
    subtitle: "Generates sorted P10 optimistic, P50 median, and P90 cautious estimates",
  },
  {
    id: "shap",
    shortLabel: "6. SHAP Result",
    title: "SHAP minute attribution & final ETA",
    subtitle: "Explains exact minute shifts from background baseline to final P50",
  },
];

function findStep(steps: TraceStep[], name: string): TraceStep | undefined {
  return steps.find((s) => s.name === name);
}

function truncateText(value: string, maxLen: number): string {
  return value.length > maxLen ? `${value.slice(0, maxLen - 1)}…` : value;
}

export function EtaPipelineVisualizer({ eta, onReplayAll }: EtaPipelineVisualizerProps) {
  const { tokens } = useTheme();
  const reduced = useReducedMotion();
  const uid = useId().replace(/:/g, "");

  const [activeStage, setActiveStage] = useState<number>(reduced ? 5 : 0);
  const [isPlaying, setIsPlaying] = useState<boolean>(!reduced);
  const [speed, setSpeed] = useState<1 | 0.5>(1);
  const [dnnSubCol, setDnnSubCol] = useState<number>(reduced ? 5 : 0);

  // Reset & autoplay whenever a new eta_request_id arrives
  useEffect(() => {
    if (reduced) {
      setActiveStage(5);
      setDnnSubCol(5);
      setIsPlaying(false);
      return;
    }
    setActiveStage(0);
    setDnnSubCol(0);
    setIsPlaying(true);
  }, [eta.eta_request_id, reduced]);

  // Stage progression timer
  useEffect(() => {
    if (!isPlaying || reduced) return;
    if (activeStage >= PIPELINE_STAGES.length - 1) {
      setIsPlaying(false);
      return;
    }
    const stepMs = speed === 1 ? 650 : 1250;
    const timer = window.setTimeout(() => {
      setActiveStage((prev) => Math.min(PIPELINE_STAGES.length - 1, prev + 1));
    }, stepMs);
    return () => window.clearTimeout(timer);
  }, [isPlaying, activeStage, speed, reduced]);

  // Sub-animation inside the 4-layer Neural Net when Stage 3 (dnn) becomes active
  useEffect(() => {
    if (reduced || activeStage > 3) {
      setDnnSubCol(5);
      return;
    }
    if (activeStage < 3) {
      setDnnSubCol(0);
      return;
    }
    setDnnSubCol(1);
    const intervalMs = speed === 1 ? 115 : 220;
    const id = window.setInterval(() => {
      setDnnSubCol((c) => {
        if (c >= 5) {
          window.clearInterval(id);
          return 5;
        }
        return c + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [activeStage, speed, reduced]);

  const parsed = useMemo(() => {
    const steps = eta.trace_steps || [];
    const locStep = findStep(steps, "Location & discovery");
    const routeStep = findStep(steps, "Road routing");
    const trafficStep = findStep(steps, "Traffic intelligence");
    const weatherStep = findStep(steps, "Weather conditions");
    const featStep = findStep(steps, "Feature vector (feature_spec.json)");
    const prepStep = findStep(steps, "Preprocessing");
    const embStep = findStep(steps, "Embeddings");
    const nnStep = findStep(steps, "Neural network forward pass");
    const quantStep = findStep(steps, "Quantile outputs (P10, P50, P90)");
    const postStep = findStep(steps, "Post-processing");
    const shapStep = findStep(steps, "SHAP explanation");

    const straightKm = Number(
      locStep?.outputs?.straight_line_km ?? eta.route.straight_line_km ?? eta.route.road_distance_km
    );
    const prepMin = Number(eta.features?.prep_time_estimate_min ?? 13);
    const numItems = Number(eta.features?.num_items ?? 2);
    const cuisineGroup = String(eta.features?.cuisine_group ?? locStep?.outputs?.cuisine_group ?? "food");
    const courierExp = Number(eta.features?.courier_experience_months ?? 18);

    const beforeAfter = (prepStep?.outputs?.before_after_table as Array<{
      feature: string;
      raw_value: unknown;
      scaled_value: unknown;
    }>) || [];
    const tabularVec = (prepStep?.outputs?.tabular_vector as number[]) || [];

    const cuisineVec = (embStep?.outputs?.cuisine_vector as number[]) || [];
    const weatherVec = (embStep?.outputs?.weather_vector as number[]) || [];
    const courierVec = (embStep?.outputs?.courier_vector as number[]) || [];
    const fusionDim = Number(nnStep?.inputs?.fusion_dim ?? tabularVec.length + cuisineVec.length + weatherVec.length + courierVec.length);

    const layers: LayerActivationSummary[] = Array.isArray(nnStep?.outputs?.layers)
      ? (nnStep.outputs.layers as LayerActivationSummary[])
      : [
          { layer: "dense_1", units: 256, mean_abs_activation: 0.35, max_activation: 1.2, active_relu_share: 0.58, sample_activations: [0.4, 0.8, 0.2, 0.9, 0.1, 0.6, 0.7, 0.3] },
          { layer: "dense_2", units: 128, mean_abs_activation: 0.3, max_activation: 1.1, active_relu_share: 0.54, sample_activations: [0.3, 0.7, 0.5, 0.2, 0.8, 0.4] },
          { layer: "dense_3", units: 64, mean_abs_activation: 0.25, max_activation: 0.95, active_relu_share: 0.5, sample_activations: [0.5, 0.2, 0.8, 0.3, 0.6] },
          { layer: "dense_4", units: 32, mean_abs_activation: 0.2, max_activation: 0.8, active_relu_share: 0.48, sample_activations: [0.6, 0.3, 0.7, 0.4] },
        ];

    const baselineEta = Number(
      shapStep?.outputs?.baseline_eta_min ??
        (eta.p50 - eta.feature_contributions.reduce((acc, c) => acc + c.contribution_min, 0))
    );

    const detourRatio = straightKm > 0.01 ? eta.route.road_distance_km / straightKm : 1.0;

    return {
      locStep,
      routeStep,
      trafficStep,
      weatherStep,
      featStep,
      prepStep,
      embStep,
      nnStep,
      quantStep,
      postStep,
      shapStep,
      straightKm,
      detourRatio,
      prepMin,
      numItems,
      cuisineGroup,
      courierExp,
      beforeAfter,
      tabularVec,
      cuisineVec,
      weatherVec,
      courierVec,
      fusionDim,
      layers,
      baselineEta,
    };
  }, [eta]);

  const handleReplay = () => {
    if (reduced) {
      setActiveStage(5);
      setDnnSubCol(5);
      onReplayAll?.();
      return;
    }
    setActiveStage(0);
    setDnnSubCol(0);
    setIsPlaying(true);
    onReplayAll?.();
  };

  const handleSelectStage = (idx: number) => {
    setIsPlaying(false);
    setActiveStage(idx);
    if (idx >= 3) setDnnSubCol(5);
    else setDnnSubCol(0);
  };

  // Layout constants for the unified connect-the-dots SVG
  const signalNodes = [
    {
      y: 61,
      title: "Pin & Kitchen Prep",
      metric: `${parsed.prepMin.toFixed(0)}m prep · ${parsed.numItems} items`,
      sub: `${parsed.straightKm.toFixed(2)} km straight · ${parsed.cuisineGroup.replace(/_/g, " ")}`,
      color: tokens.accent,
      durMs: parsed.locStep?.duration_ms ?? 0.2,
    },
    {
      y: 151,
      title: "Road Routing",
      metric: `${eta.route.road_distance_km.toFixed(2)} km · ${eta.route.route_duration_free_flow_min.toFixed(1)}m`,
      sub: `${truncateText(eta.provenance.route_provider, 16)} (${parsed.detourRatio.toFixed(2)}x detour)`,
      color: tokens.accent,
      durMs: parsed.routeStep?.duration_ms ?? 1.0,
    },
    {
      y: 241,
      title: "Traffic Intelligence",
      metric: `${eta.traffic.traffic_delay_ratio.toFixed(2)}x ratio`,
      sub: `${eta.traffic.traffic_source === "live" ? "Live flow" : "Modelled prior"} · ${eta.traffic.congestion_label}`,
      color: tokens.warning,
      durMs: parsed.trafficStep?.duration_ms ?? 0.5,
    },
    {
      y: 331,
      title: "Weather & Courier",
      metric: `${eta.weather.weather_code_group} · ${eta.weather.temperature_c}°C`,
      sub: `${eta.weather.precipitation_mm}mm rain · ${parsed.courierExp}mo courier`,
      color: tokens.success,
      durMs: parsed.weatherStep?.duration_ms ?? 0.5,
    },
  ];

  const nnColXs = [586, 646, 704, 762];
  const nnOutX = 824;
  const nnSampleCounts = [12, 10, 7, 5];
  const nnOutYs = [132, 196, 260];

  const netShapSum = eta.p50 - parsed.baselineEta;

  return (
    <section
      aria-label="Interactive ETA calculation pipeline"
      className="rounded-card border border-border bg-surface p-5 sm:p-6 space-y-5"
    >
      {/* Studio Header & Playback Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-text">
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
            Live Prediction Synthesis · Connect the Dots
          </div>
          <h2 className="mt-0.5 text-lg font-medium tracking-tight text-ink">
            How QuickBite generated {eta.p50.toFixed(1)} min for {eta.restaurant_name}
          </h2>
          <p className="text-xs text-secondary">
            Watch real route, traffic, weather, and kitchen signals flow through preprocessing, embeddings, and the{" "}
            <span className="font-medium text-ink">{eta.model_version}</span> neural network — click any node to inspect.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-control border border-border bg-bg px-2.5 py-1.5 text-[11px] font-medium text-secondary tabular-nums">
            <Zap className="mr-1 inline h-3 w-3 text-accent" strokeWidth={1.75} />
            Pipeline {eta.total_duration_ms.toFixed(1)} ms
          </span>

          <div className="flex rounded-control border border-border bg-bg p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setSpeed(1)}
              className={`rounded-[6px] px-2 py-1 font-medium transition-colors ${
                speed === 1 ? "bg-surface text-ink shadow-sm" : "text-secondary hover:text-ink"
              }`}
            >
              1×
            </button>
            <button
              type="button"
              onClick={() => setSpeed(0.5)}
              className={`rounded-[6px] px-2 py-1 font-medium transition-colors ${
                speed === 0.5 ? "bg-surface text-ink shadow-sm" : "text-secondary hover:text-ink"
              }`}
            >
              0.5× Slow
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (activeStage >= PIPELINE_STAGES.length - 1 && !isPlaying) {
                handleReplay();
              } else {
                setIsPlaying((p) => !p);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-control border border-border bg-bg px-3 py-1.5 text-xs font-medium text-ink hover:border-accent"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" strokeWidth={1.75} /> : <Play className="h-3.5 w-3.5" strokeWidth={1.75} />}
            {isPlaying ? "Pause" : activeStage >= PIPELINE_STAGES.length - 1 ? "Play again" : "Resume"}
          </button>

          <button
            type="button"
            onClick={handleReplay}
            data-testid="replay-pipeline-btn"
            className="inline-flex items-center gap-1.5 rounded-control bg-accent px-3 py-1.5 text-xs font-medium text-accent-on hover:bg-accent-hover transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Replay process
          </button>
        </div>
      </div>

      {/* Stage Stepper Rail */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {PIPELINE_STAGES.map((st, idx) => {
          const isCurrent = idx === activeStage;
          const isReached = idx <= activeStage;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => handleSelectStage(idx)}
              className={`group relative rounded-control border px-3 py-2 text-left transition-all ${
                isCurrent
                  ? "border-accent bg-accent-tint shadow-sm"
                  : isReached
                    ? "border-border bg-bg hover:border-accent/60"
                    : "border-border/60 bg-panel/40 opacity-65 hover:opacity-100"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`text-[11px] font-medium ${
                    isCurrent ? "text-accent-text" : isReached ? "text-ink" : "text-muted"
                  }`}
                >
                  {st.shortLabel}
                </span>
                <span
                  className={`h-2 w-2 rounded-full transition-colors ${
                    isCurrent
                      ? "bg-accent"
                      : isReached
                        ? "bg-success"
                        : "bg-border"
                  }`}
                />
              </div>
              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-border/60">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: isReached ? "100%" : "0%",
                    backgroundColor: isCurrent ? tokens.accent : tokens.success,
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Unified Connect-the-Dots SVG Pipeline Graph */}
      <div className="overflow-x-auto rounded-card border border-border bg-bg p-3 sm:p-4">
        <div className="min-w-[820px]">
          <svg
            viewBox="0 0 1120 392"
            style={{ aspectRatio: "1120 / 392" }}
            className="w-full h-auto select-none"
            role="img"
            aria-label="Connected pipeline diagram showing how signals pass through preprocessing, embeddings, ETA-DNN layers, and quantile outputs"
          >
            <defs>
              <radialGradient id={`dot-glow-${uid}`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={tokens.accent} stopOpacity="0.55" />
                <stop offset="100%" stopColor={tokens.accent} stopOpacity="0" />
              </radialGradient>
              <linearGradient id={`bus-grad-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={tokens.accent} stopOpacity="0.45" />
                <stop offset="50%" stopColor={tokens.accent} stopOpacity="0.95" />
                <stop offset="100%" stopColor={tokens.accent} stopOpacity="0.55" />
              </linearGradient>
            </defs>

            {/* Column Headers */}
            <text x="122" y="16" textAnchor="middle" fill={tokens.muted} fontSize="10" fontWeight="600" letterSpacing="0.06em">
              1. LIVE SIGNALS
            </text>
            <text x="415" y="16" textAnchor="middle" fill={tokens.muted} fontSize="10" fontWeight="600" letterSpacing="0.06em">
              2–3. TENSOR & EMBEDDINGS
            </text>
            <text x="705" y="16" textAnchor="middle" fill={tokens.muted} fontSize="10" fontWeight="600" letterSpacing="0.06em">
              4. ETA-DNN FORWARD PASS
            </text>
            <text x="1008" y="16" textAnchor="middle" fill={tokens.muted} fontSize="10" fontWeight="600" letterSpacing="0.06em">
              5–6. QUANTILES & SHAP
            </text>

            {/* CONDUITS A: 4 Signal Nodes -> Feature Assembly Hub */}
            {signalNodes.map((node, idx) => {
              const pathD = `M 224 ${node.y} C 276 ${node.y}, 276 196, 330 196`;
              const conduitActive = activeStage >= 1;
              const conduitFiring = !reduced && activeStage === 1;
              return (
                <g key={`cond-a-${idx}`}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke={tokens.border}
                    strokeWidth={2}
                    strokeDasharray="4 4"
                  />
                  {conduitActive && (
                    <motion.path
                      d={pathD}
                      fill="none"
                      stroke={node.color}
                      strokeWidth={2.2}
                      strokeOpacity={activeStage === 1 ? 0.9 : 0.48}
                      pathLength={1}
                      strokeDasharray="1 1"
                      initial={reduced ? { strokeDashoffset: 0 } : { strokeDashoffset: 1 }}
                      animate={{ strokeDashoffset: 0 }}
                      transition={{ duration: reduced ? 0 : 0.45, delay: reduced ? 0 : idx * 0.06, ease: "easeOut" }}
                    />
                  )}
                  {conduitFiring && (
                    <circle r={4} fill={node.color}>
                      <animateMotion
                        dur={`${0.75 / speed}s`}
                        repeatCount="indefinite"
                        begin={`${idx * 0.14}s`}
                        path={pathD}
                      />
                    </circle>
                  )}
                </g>
              );
            })}

            {/* CONDUIT B: Feature/Embedding Hub -> DNN Input Layer */}
            {(() => {
              const busPath = "M 500 196 C 534 196, 540 196, 574 196";
              const busActive = activeStage >= 3;
              return (
                <g>
                  <path d={busPath} fill="none" stroke={tokens.border} strokeWidth={3} strokeDasharray="4 4" />
                  {busActive && (
                    <motion.path
                      d={busPath}
                      fill="none"
                      stroke={`url(#bus-grad-${uid})`}
                      strokeWidth={3.5}
                      pathLength={1}
                      strokeDasharray="1 1"
                      initial={reduced ? { strokeDashoffset: 0 } : { strokeDashoffset: 1 }}
                      animate={{ strokeDashoffset: 0 }}
                      transition={{ duration: reduced ? 0 : 0.35, ease: "easeOut" }}
                    />
                  )}
                  {!reduced && activeStage === 3 && (
                    <circle r={4.5} fill={tokens.accent}>
                      <animateMotion dur={`${0.55 / speed}s`} repeatCount="indefinite" path={busPath} />
                    </circle>
                  )}
                </g>
              );
            })()}

            {/* CONDUITS C: Output Quantile Neurons (P10, P50, P90) -> Result Synthesizer */}
            {[
              { y1: nnOutYs[0], y2: 120, color: tokens.success, width: 2 },
              { y1: nnOutYs[1], y2: 196, color: tokens.accent, width: 3 },
              { y1: nnOutYs[2], y2: 272, color: tokens.warning, width: 2 },
            ].map((q, idx) => {
              const qPath = `M ${nnOutX + 7} ${q.y1} C ${nnOutX + 46} ${q.y1}, ${916 - 46} ${q.y2}, 916 ${q.y2}`;
              const active = activeStage >= 4;
              return (
                <g key={`cond-c-${idx}`}>
                  <path d={qPath} fill="none" stroke={tokens.border} strokeWidth={1.75} strokeDasharray="3 4" />
                  {active && (
                    <motion.path
                      d={qPath}
                      fill="none"
                      stroke={q.color}
                      strokeWidth={q.width}
                      strokeOpacity={activeStage >= 4 ? 0.85 : 0.3}
                      pathLength={1}
                      strokeDasharray="1 1"
                      initial={reduced ? { strokeDashoffset: 0 } : { strokeDashoffset: 1 }}
                      animate={{ strokeDashoffset: 0 }}
                      transition={{ duration: reduced ? 0 : 0.4, delay: reduced ? 0 : idx * 0.08 }}
                    />
                  )}
                  {!reduced && activeStage === 4 && (
                    <circle r={3.5} fill={q.color}>
                      <animateMotion
                        dur={`${0.65 / speed}s`}
                        repeatCount="indefinite"
                        begin={`${idx * 0.12}s`}
                        path={qPath}
                      />
                    </circle>
                  )}
                </g>
              );
            })}

            {/* COLUMN 1: 4 Real-World Signal Dots */}
            {signalNodes.map((node, idx) => {
              const selected = activeStage === 0;
              const topY = node.y - 34;
              return (
                <g
                  key={`sig-${idx}`}
                  onClick={() => handleSelectStage(0)}
                  className="cursor-pointer"
                >
                  <rect
                    x={20}
                    y={topY}
                    width={204}
                    height={68}
                    rx={10}
                    fill={tokens.surface}
                    stroke={selected ? node.color : tokens.border}
                    strokeWidth={selected ? 1.8 : 1.1}
                  />
                  {/* Left color accent pill */}
                  <rect x={20} y={topY + 12} width={4} height={44} rx={2} fill={node.color} />
                  <text x={34} y={topY + 21} fill={tokens.secondary} fontSize="10.5" fontWeight="500">
                    {node.title}
                  </text>
                  <text x={34} y={topY + 40} fill={tokens.text} fontSize="12.5" fontWeight="600">
                    {node.metric}
                  </text>
                  <text x={34} y={topY + 56} fill={tokens.muted} fontSize="10">
                    {node.sub}
                  </text>
                  {/* Output Connector Dot */}
                  {selected && !reduced && (
                    <circle cx={224} cy={node.y} r={10} fill={`url(#dot-glow-${uid})`} />
                  )}
                  <circle
                    cx={224}
                    cy={node.y}
                    r={5}
                    fill={activeStage >= 0 ? node.color : tokens.surface}
                    stroke={tokens.surface}
                    strokeWidth={1.75}
                  />
                </g>
              );
            })}

            {/* COLUMN 2: Preprocessing + Entity Embeddings Hub */}
            <g>
              {/* Input connector dot */}
              <circle
                cx={330}
                cy={196}
                r={5.5}
                fill={activeStage >= 1 ? tokens.accent : tokens.surface}
                stroke={tokens.surface}
                strokeWidth={1.75}
              />

              {/* Top Box: Feature Spec & Z-Score Scaling */}
              <g onClick={() => handleSelectStage(1)} className="cursor-pointer">
                <rect
                  x={330}
                  y={44}
                  width={170}
                  height={136}
                  rx={11}
                  fill={activeStage === 1 ? tokens.accentTint : tokens.surface}
                  stroke={activeStage === 1 ? tokens.accent : tokens.border}
                  strokeWidth={activeStage === 1 ? 1.9 : 1.1}
                />
                <text x={344} y={66} fill={tokens.accentText} fontSize="10.5" fontWeight="600">
                  feature_spec.json
                </text>
                <text x={344} y={84} fill={tokens.text} fontSize="12.5" fontWeight="600">
                  {parsed.tabularVec.length || 22} scaled floats
                </text>
                <text x={344} y={99} fill={tokens.muted} fontSize="10">
                  Median impute · Z-score
                </text>

                {/* Live Mini Vector Barcode of real scaled tabular floats */}
                {(parsed.tabularVec.length > 0 ? parsed.tabularVec.slice(0, 14) : Array(14).fill(0.4)).map((v, bIdx) => {
                  const mag = Math.min(1, Math.abs(v) / 2.2);
                  const barH = Math.max(4, Math.round(mag * 36));
                  const bx = 345 + bIdx * 10;
                  const by = 148 - barH / 2;
                  const lit = activeStage >= 1;
                  return (
                    <rect
                      key={`z-bar-${bIdx}`}
                      x={bx}
                      y={by}
                      width={6.5}
                      height={barH}
                      rx={2}
                      fill={lit ? (v >= 0 ? tokens.accent : tokens.success) : tokens.border}
                      fillOpacity={lit ? 0.35 + 0.65 * mag : 0.45}
                    />
                  );
                })}
                <text x={344} y={170} fill={tokens.muted} fontSize="9.5">
                  +Z adds time · −Z speeds up
                </text>
              </g>

              {/* Vertical Fusion Bridge */}
              <line
                x1={415}
                y1={180}
                x2={415}
                y2={212}
                stroke={activeStage >= 2 ? tokens.accent : tokens.border}
                strokeWidth={2}
                strokeDasharray={activeStage >= 2 ? undefined : "3 3"}
              />
              <circle
                cx={415}
                cy={196}
                r={4}
                fill={activeStage >= 2 ? tokens.accent : tokens.border}
              />

              {/* Bottom Box: Learned Entity Embeddings */}
              <g onClick={() => handleSelectStage(2)} className="cursor-pointer">
                <rect
                  x={330}
                  y={212}
                  width={170}
                  height={136}
                  rx={11}
                  fill={activeStage === 2 ? tokens.accentTint : tokens.surface}
                  stroke={activeStage === 2 ? tokens.accent : tokens.border}
                  strokeWidth={activeStage === 2 ? 1.9 : 1.1}
                />
                <text x={344} y={234} fill={tokens.accentText} fontSize="10.5" fontWeight="600">
                  Entity Embeddings
                </text>
                <text x={344} y={252} fill={tokens.text} fontSize="12" fontWeight="600">
                  Fusion dim: {parsed.fusionDim}
                </text>

                {[
                  { label: "Cuisine", vec: parsed.cuisineVec },
                  { label: "Weather", vec: parsed.weatherVec },
                  { label: "Courier", vec: parsed.courierVec },
                ].map((emb, eIdx) => {
                  const rowY = 264 + eIdx * 23;
                  return (
                    <g key={emb.label}>
                      <text x={344} y={rowY + 11} fill={tokens.secondary} fontSize="9.5">
                        {emb.label}
                      </text>
                      {(emb.vec.length > 0 ? emb.vec.slice(0, 6) : [0.2, -0.3, 0.4, -0.1]).map((val, cIdx) => {
                        const intensity = Math.min(1, Math.abs(val) * 2.2);
                        const lit = activeStage >= 2;
                        return (
                          <rect
                            key={`${emb.label}-${cIdx}`}
                            x={398 + cIdx * 14}
                            y={rowY + 2}
                            width={11}
                            height={11}
                            rx={2.5}
                            fill={lit ? (val >= 0 ? tokens.accent : tokens.success) : tokens.border}
                            fillOpacity={lit ? 0.25 + 0.75 * intensity : 0.35}
                          />
                        );
                      })}
                    </g>
                  );
                })}
                <text x={344} y={338} fill={tokens.muted} fontSize="9.5">
                  Concatenated into DNN input
                </text>
              </g>

              {/* Output connector dot */}
              <circle
                cx={500}
                cy={196}
                r={5.5}
                fill={activeStage >= 2 ? tokens.accent : tokens.surface}
                stroke={tokens.surface}
                strokeWidth={1.75}
              />
            </g>

            {/* COLUMN 3: Live ETA-DNN Neural Network Box */}
            <g onClick={() => handleSelectStage(3)} className="cursor-pointer">
              <rect
                x={566}
                y={44}
                width={284}
                height={304}
                rx={12}
                fill={tokens.surface}
                stroke={activeStage === 3 ? tokens.accent : tokens.border}
                strokeWidth={activeStage === 3 ? 1.9 : 1.1}
              />
              <text x={582} y={66} fill={tokens.text} fontSize="11.5" fontWeight="600">
                ETA-DNN (Keras Sub-model)
              </text>
              <text x={582} y={81} fill={tokens.muted} fontSize="9.5">
                Real ReLU activations · 256→128→64→32→3
              </text>

              {/* Synapses */}
              {parsed.layers.map((layer, lIdx) => {
                const x1 = nnColXs[lIdx];
                const vals1 = layer.sample_activations.slice(0, nnSampleCounts[lIdx] || 6);
                const max1 = Math.max(0.5, layer.max_activation);
                const isLastHidden = lIdx === parsed.layers.length - 1;
                const x2 = isLastHidden ? nnOutX : nnColXs[lIdx + 1];
                const vals2 = isLastHidden
                  ? [0.6, 1.0, 0.6]
                  : parsed.layers[lIdx + 1].sample_activations.slice(0, nnSampleCounts[lIdx + 1] || 6);
                const max2 = isLastHidden ? 1.0 : Math.max(0.5, parsed.layers[lIdx + 1].max_activation);
                const edgeLit = activeStage >= 4 || (activeStage === 3 && lIdx < dnnSubCol);

                return vals1.map((v1, i) => {
                  const y1 = 102 + ((i + 0.5) / Math.max(1, vals1.length)) * 188;
                  const n1 = Math.min(1, Math.max(0, v1 / max1));
                  return vals2.map((v2, j) => {
                    if (!isLastHidden && (i + j) % 2 !== 0 && vals1.length > 5) return null;
                    const y2 = isLastHidden
                      ? nnOutYs[j]
                      : 102 + ((j + 0.5) / Math.max(1, vals2.length)) * 188;
                    const n2 = Math.min(1, Math.max(0, v2 / max2));
                    const strength = (n1 + n2) / 2;
                    const edgeColor = isLastHidden
                      ? j === 0
                        ? tokens.success
                        : j === 1
                          ? tokens.accent
                          : tokens.warning
                      : tokens.accent;
                    return (
                      <line
                        key={`nn-e-${lIdx}-${i}-${j}`}
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={edgeLit ? edgeColor : tokens.border}
                        strokeOpacity={edgeLit ? 0.14 + 0.34 * strength : 0.3}
                        strokeWidth={edgeLit && strength > 0.45 ? 1.3 : 0.8}
                      />
                    );
                  });
                });
              })}

              {/* Hidden Layer Neurons */}
              {parsed.layers.map((layer, lIdx) => {
                const cx = nnColXs[lIdx];
                const vals = layer.sample_activations.slice(0, nnSampleCounts[lIdx] || 6);
                const maxV = Math.max(0.5, layer.max_activation);
                const colLit = activeStage >= 4 || (activeStage === 3 && lIdx <= dnnSubCol);
                return (
                  <g key={`nn-col-${lIdx}`}>
                    {vals.map((val, i) => {
                      const cy = 102 + ((i + 0.5) / Math.max(1, vals.length)) * 188;
                      const norm = Math.min(1, Math.max(0, val / maxV));
                      const activeNode = colLit && norm > 0.16;
                      return (
                        <g key={`nn-n-${lIdx}-${i}`}>
                          {activeNode && norm > 0.5 && (
                            <circle cx={cx} cy={cy} r={8} fill={`url(#dot-glow-${uid})`} opacity={0.8} />
                          )}
                          <circle
                            cx={cx}
                            cy={cy}
                            r={activeNode ? 4.4 : 3.7}
                            fill={activeNode ? tokens.accent : tokens.background}
                            fillOpacity={activeNode ? 0.35 + 0.65 * norm : 1}
                            stroke={activeNode ? tokens.accent : tokens.border}
                            strokeWidth={1.15}
                          />
                        </g>
                      );
                    })}
                    <text x={cx} y={313} textAnchor="middle" fill={colLit ? tokens.text : tokens.muted} fontSize="10" fontWeight="600">
                      {layer.units}
                    </text>
                    <text x={cx} y={326} textAnchor="middle" fill={tokens.muted} fontSize="8.8">
                      {Math.round(layer.active_relu_share * 100)}%
                    </text>
                  </g>
                );
              })}

              {/* 3 Quantile Output Neurons */}
              {[
                { y: nnOutYs[0], label: "P10", val: eta.p10, color: tokens.success },
                { y: nnOutYs[1], label: "P50", val: eta.p50, color: tokens.accent },
                { y: nnOutYs[2], label: "P90", val: eta.p90, color: tokens.warning },
              ].map((out, oIdx) => {
                const lit = activeStage >= 4 || (activeStage === 3 && dnnSubCol >= 4);
                return (
                  <g key={out.label}>
                    {lit && oIdx === 1 && (
                      <circle cx={nnOutX} cy={out.y} r={14} fill={`url(#dot-glow-${uid})`} />
                    )}
                    <circle
                      cx={nnOutX}
                      cy={out.y}
                      r={oIdx === 1 ? 8 : 6.5}
                      fill={lit ? out.color : tokens.background}
                      stroke={lit ? out.color : tokens.border}
                      strokeWidth={1.75}
                    />
                    <text x={nnOutX} y={out.y - 12} textAnchor="middle" fill={tokens.muted} fontSize="8.8" fontWeight="600">
                      {out.label}
                    </text>
                  </g>
                );
              })}
              <text x={nnOutX} y={313} textAnchor="middle" fill={tokens.text} fontSize="10" fontWeight="600">
                Out
              </text>
              <text x={nnOutX} y={326} textAnchor="middle" fill={tokens.muted} fontSize="8.8">
                q10/50/90
              </text>
            </g>

            {/* COLUMN 4: Result & SHAP Synthesis Card */}
            <g>
              {/* Top Card: Quantiles & Final ETA */}
              <g onClick={() => handleSelectStage(4)} className="cursor-pointer">
                <rect
                  x={916}
                  y={44}
                  width={186}
                  height={176}
                  rx={12}
                  fill={activeStage === 4 ? tokens.accentTint : tokens.surface}
                  stroke={activeStage >= 4 ? tokens.accent : tokens.border}
                  strokeWidth={activeStage === 4 ? 2 : 1.2}
                />
                <text x={932} y={67} fill={tokens.secondary} fontSize="10.5" fontWeight="600">
                  Generated ETA (P50)
                </text>
                <text x={932} y={108} fill={tokens.text} fontSize="30" fontWeight="700">
                  {activeStage >= 4 ? `${eta.p50.toFixed(1)}m` : "…"}
                </text>
                <text x={932} y={128} fill={tokens.secondary} fontSize="10.5">
                  P10 {eta.p10.toFixed(1)}m · P90 {eta.p90.toFixed(1)}m
                </text>

                {/* Mini Quantile Range Slider Visual */}
                <rect x={932} y={144} width={154} height={6} rx={3} fill={tokens.panel} />
                {activeStage >= 4 && (
                  <>
                    <rect
                      x={932 + 24}
                      y={144}
                      width={104}
                      height={6}
                      rx={3}
                      fill={tokens.accent}
                      fillOpacity={0.35}
                    />
                    <circle cx={932 + 24} cy={147} r={4} fill={tokens.success} />
                    <circle cx={932 + 76} cy={147} r={5.5} fill={tokens.accent} stroke={tokens.surface} strokeWidth={1.5} />
                    <circle cx={932 + 128} cy={147} r={4} fill={tokens.warning} />
                  </>
                )}

                <rect x={932} y={168} width={154} height={36} rx={7} fill={tokens.background} stroke={tokens.border} />
                <text x={942} y={184} fill={tokens.text} fontSize="10" fontWeight="600">
                  {eta.confidence_label}
                </text>
                <text x={942} y={197} fill={tokens.muted} fontSize="9.5">
                  {eta.tier} tier · ±{(eta.uncertainty / 2).toFixed(1)}m spread
                </text>
              </g>

              {/* Bottom Card: SHAP Derivation Equation */}
              <g onClick={() => handleSelectStage(5)} className="cursor-pointer">
                <rect
                  x={916}
                  y={232}
                  width={186}
                  height={116}
                  rx={12}
                  fill={activeStage === 5 ? tokens.accentTint : tokens.surface}
                  stroke={activeStage === 5 ? tokens.accent : tokens.border}
                  strokeWidth={activeStage === 5 ? 1.9 : 1.1}
                />
                <text x={932} y={254} fill={tokens.accentText} fontSize="10.5" fontWeight="600">
                  SHAP Derivation
                </text>
                <text x={932} y={276} fill={tokens.text} fontSize="12" fontWeight="600">
                  {parsed.baselineEta.toFixed(1)}m {netShapSum >= 0 ? "+" : "−"} {Math.abs(netShapSum).toFixed(1)}m ={" "}
                  {eta.p50.toFixed(1)}m
                </text>
                <text x={932} y={293} fill={tokens.muted} fontSize="9.5">
                  Baseline + feature shifts
                </text>
                {eta.feature_contributions.slice(0, 2).map((c, cIdx) => (
                  <text
                    key={c.feature}
                    x={932}
                    y={313 + cIdx * 15}
                    fill={c.contribution_min >= 0 ? tokens.accentText : tokens.success}
                    fontSize="10"
                    fontWeight="500"
                  >
                    {truncateText(c.label, 18)}: {c.contribution_min >= 0 ? "+" : ""}
                    {c.contribution_min.toFixed(1)}m
                  </text>
                ))}
              </g>
            </g>
          </svg>
        </div>
      </div>

      {/* Live Stage Spotlight Inspector (Synced with Active Node; fixed min-height prevents CLS during autoplay) */}
      <div className="min-h-[224px] rounded-card border border-border bg-bg p-4 sm:p-5 flex flex-col justify-between gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-control bg-accent-tint px-2.5 py-1 text-xs font-medium text-accent-text">
              <Activity className="h-3.5 w-3.5" strokeWidth={1.75} />
              {PIPELINE_STAGES[activeStage].shortLabel}
            </span>
            <h3 className="text-sm font-medium text-ink">{PIPELINE_STAGES[activeStage].title}</h3>
          </div>
          <span className="text-xs text-muted">{PIPELINE_STAGES[activeStage].subtitle}</span>
        </div>

        {/* Stage-specific live data breakdown */}
        {activeStage === 0 && (
          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-control border border-border bg-surface p-3 space-y-1">
              <div className="text-muted">Kitchen & Order</div>
              <div className="font-medium text-ink tabular-nums">
                {parsed.prepMin.toFixed(0)} min prep · {parsed.numItems} items
              </div>
              <div className="text-[11px] text-secondary">{eta.provenance.prep_time_label}</div>
            </div>
            <div className="rounded-control border border-border bg-surface p-3 space-y-1">
              <div className="text-muted">Straight-line → Road</div>
              <div className="font-medium text-ink tabular-nums">
                {parsed.straightKm.toFixed(2)} km → {eta.route.road_distance_km.toFixed(2)} km
              </div>
              <div className="text-[11px] text-secondary">
                {parsed.detourRatio.toFixed(2)}× street detour ({eta.route.route_duration_free_flow_min.toFixed(1)}m free-flow)
              </div>
            </div>
            <div className="rounded-control border border-border bg-surface p-3 space-y-1">
              <div className="text-muted">Traffic Multiplier</div>
              <div className="font-medium text-ink tabular-nums">
                {eta.traffic.traffic_delay_ratio.toFixed(2)}× ({eta.traffic.congestion_label})
              </div>
              <div className="text-[11px] text-secondary">{eta.provenance.traffic_status_label}</div>
            </div>
            <div className="rounded-control border border-border bg-surface p-3 space-y-1">
              <div className="text-muted">Weather & Courier</div>
              <div className="font-medium text-ink tabular-nums">
                {eta.weather.weather_code_group}, {eta.weather.temperature_c}°C
              </div>
              <div className="text-[11px] text-secondary">
                Precip {eta.weather.precipitation_mm}mm · Courier {parsed.courierExp}mo
              </div>
            </div>
          </div>
        )}

        {activeStage === 1 && (
          <div className="space-y-2">
            <div className="text-xs text-secondary">
              Every raw input is locked to <code className="text-ink">feature_spec.json</code> order and standardized via{" "}
              <span className="font-medium text-ink">z = (x − μ_train) / σ_train</span>:
            </div>
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4 text-xs">
              {parsed.beforeAfter.slice(0, 8).map((row) => (
                <div
                  key={row.feature}
                  className="flex items-center justify-between gap-2 rounded-control border border-border bg-surface px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-ink">{row.feature.replace(/_/g, " ")}</div>
                    <div className="text-[11px] text-muted tabular-nums">raw: {String(row.raw_value)}</div>
                  </div>
                  <div className="inline-flex shrink-0 items-center gap-1 rounded-control bg-accent-tint px-2 py-0.5 text-[11px] font-medium text-accent-text tabular-nums">
                    <ArrowRight className="h-2.5 w-2.5" strokeWidth={1.75} />
                    {typeof row.scaled_value === "number" ? `${row.scaled_value >= 0 ? "+" : ""}${row.scaled_value.toFixed(2)}σ` : String(row.scaled_value)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeStage === 2 && (
          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            {[
              { name: "Cuisine embedding", keyVal: String(eta.features?.cuisine_group ?? "—"), vec: parsed.cuisineVec },
              { name: "Weather embedding", keyVal: String(eta.features?.weather_code_group ?? "—"), vec: parsed.weatherVec },
              { name: "Courier embedding", keyVal: `#${String(eta.features?.courier_id ?? 0)}`, vec: parsed.courierVec },
            ].map((item) => (
              <div key={item.name} className="rounded-control border border-border bg-surface p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-ink">{item.name}</span>
                  <span className="rounded-control border border-border bg-bg px-2 py-0.5 text-[11px] text-secondary">
                    {item.keyVal}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {item.vec.length > 0 ? (
                    item.vec.map((v, i) => (
                      <span
                        key={i}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
                          v >= 0 ? "bg-accent-tint text-accent-text" : "bg-success-bg text-success"
                        }`}
                      >
                        {v >= 0 ? "+" : ""}
                        {v.toFixed(2)}
                      </span>
                    ))
                  ) : (
                    <span className="text-[11px] text-muted">Fallback arithmetic mode active</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {activeStage === 3 && (
          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            {parsed.layers.map((layer, idx) => (
              <div key={layer.layer} className="rounded-control border border-border bg-surface p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 font-medium text-ink">
                    <Layers className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                    Layer {idx + 1} · {layer.units}u
                  </span>
                  <span className="text-[11px] text-secondary tabular-nums">
                    {Math.round(layer.active_relu_share * 100)}% active
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-panel">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-300"
                    style={{ width: `${Math.round(layer.active_relu_share * 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-muted tabular-nums">
                  <span>mean |a|: {layer.mean_abs_activation.toFixed(2)}</span>
                  <span>max: {layer.max_activation.toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeStage === 4 && (
          <div className="rounded-control border border-border bg-surface p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 font-medium text-ink">
                <Gauge className="h-4 w-4 text-accent" strokeWidth={1.5} />
                Pinball quantile distribution (optimistic → median → cautious)
              </div>
              <span className="font-medium text-accent-text tabular-nums">
                Spread: {eta.uncertainty.toFixed(1)} min ({eta.confidence_label})
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-control border border-border bg-bg p-3">
                <div className="text-[11px] text-muted">P10 Optimistic (10th pct)</div>
                <div className="mt-0.5 text-lg font-medium text-success tabular-nums">{eta.p10.toFixed(1)} min</div>
              </div>
              <div className="rounded-control border border-accent bg-accent-tint p-3">
                <div className="text-[11px] text-accent-text">P50 Expected ETA (Median)</div>
                <div className="mt-0.5 text-lg font-medium text-ink tabular-nums">{eta.p50.toFixed(1)} min</div>
              </div>
              <div className="rounded-control border border-border bg-bg p-3">
                <div className="text-[11px] text-muted">P90 Cautious (90th pct)</div>
                <div className="mt-0.5 text-lg font-medium text-warning-text tabular-nums">{eta.p90.toFixed(1)} min</div>
              </div>
            </div>
          </div>
        )}

        {activeStage === 5 && (
          <div className="rounded-control border border-border bg-surface p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 font-medium text-ink">
                <Cpu className="h-4 w-4 text-accent" strokeWidth={1.5} />
                Final SHAP Attribution Check
              </div>
              <div className="text-secondary">
                Starting from background expectation{" "}
                <strong className="text-ink tabular-nums">{parsed.baselineEta.toFixed(1)} min</strong>, real route,
                traffic, weather & prep factors shift the prediction by{" "}
                <strong className={netShapSum >= 0 ? "text-accent-text tabular-nums" : "text-success tabular-nums"}>
                  {netShapSum >= 0 ? "+" : ""}
                  {netShapSum.toFixed(1)} min
                </strong>{" "}
                to arrive at <strong className="text-ink tabular-nums">{eta.p50.toFixed(1)} min</strong>.
              </div>
            </div>
            <div className="text-[11px] text-muted">See full step-by-step waterfall below ↓</div>
          </div>
        )}
      </div>
    </section>
  );
}
