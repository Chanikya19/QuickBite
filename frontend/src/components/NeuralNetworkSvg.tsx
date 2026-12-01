import React, { useEffect, useId, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useTheme } from "../hooks/useTheme";

export interface LayerActivationSummary {
  layer: string;
  units: number;
  shape?: number[];
  mean_abs_activation: number;
  max_activation: number;
  active_relu_share: number;
  sample_activations: number[];
}

interface NeuralNetworkSvgProps {
  layers: LayerActivationSummary[];
  outputQuantiles?: { p10: number; p50: number; p90: number };
  animateFlow?: boolean;
  /** Optional externally driven active column index (0..layers.length) */
  activeColumn?: number;
  compact?: boolean;
}

export function NeuralNetworkSvg({
  layers,
  outputQuantiles,
  animateFlow = false,
  activeColumn,
  compact = false,
}: NeuralNetworkSvgProps) {
  const { tokens } = useTheme();
  const reduced = useReducedMotion();
  const uid = useId().replace(/:/g, "");
  const [internalFlowCol, setInternalFlowCol] = useState<number>(layers.length + 1);

  useEffect(() => {
    if (typeof activeColumn === "number") return;
    if (!animateFlow || reduced) {
      setInternalFlowCol(layers.length + 1);
      return;
    }
    setInternalFlowCol(0);
    let col = 0;
    const id = window.setInterval(() => {
      col += 1;
      setInternalFlowCol(col);
      if (col > layers.length + 1) {
        window.clearInterval(id);
      }
    }, 180);
    return () => window.clearInterval(id);
  }, [animateFlow, activeColumn, layers.length, reduced]);

  const flowCol = typeof activeColumn === "number" ? activeColumn : internalFlowCol;

  // Show compact columns proportional to layer width (256, 128, 64, 32, 3)
  const sampleCounts = [14, 11, 8, 6];
  const columns = [
    ...layers.map((l, idx) => ({
      title: `${l.units} units`,
      subtitle: `ReLU ${Math.round(l.active_relu_share * 100)}%`,
      values: l.sample_activations.slice(0, sampleCounts[idx] || 6),
      maxVal: Math.max(0.5, l.max_activation),
      meanAbs: l.mean_abs_activation,
    })),
    {
      title: "3 outputs",
      subtitle: outputQuantiles
        ? `${outputQuantiles.p10.toFixed(0)} / ${outputQuantiles.p50.toFixed(0)} / ${outputQuantiles.p90.toFixed(0)}m`
        : "P10 / P50 / P90",
      values: [0.58, 1.0, 0.58],
      maxVal: 1.0,
      meanAbs: 1.0,
    },
  ];

  const width = 560;
  const height = compact ? 198 : 226;
  const topPad = 24;
  const spanY = compact ? 128 : 148;
  const colSpacing = (width - 88) / Math.max(1, columns.length - 1);

  return (
    <div className={compact ? "" : "rounded-card border border-border bg-bg p-3"}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto"
        role="img"
        aria-label="ETA-DNN neural network activation diagram"
      >
        <defs>
          <radialGradient id={`nn-glow-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={tokens.accent} stopOpacity="0.45" />
            <stop offset="100%" stopColor={tokens.accent} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Synaptic connections between adjacent columns */}
        {columns.slice(0, -1).map((col, cIdx) => {
          const x1 = 44 + cIdx * colSpacing;
          const x2 = 44 + (cIdx + 1) * colSpacing;
          const nextCol = columns[cIdx + 1];
          const active = cIdx < flowCol;
          const currentlyFiring = !reduced && cIdx === flowCol - 1 && animateFlow;

          return col.values.map((v1, i) => {
            const y1 = topPad + ((i + 0.5) / Math.max(1, col.values.length)) * spanY;
            const n1 = Math.min(1, Math.max(0, v1 / col.maxVal));
            return nextCol.values.map((v2, j) => {
              if ((i + j) % 2 !== 0 && col.values.length > 6) return null;
              const y2 = topPad + ((j + 0.5) / Math.max(1, nextCol.values.length)) * spanY;
              const n2 = Math.min(1, Math.max(0, v2 / nextCol.maxVal));
              const weightStrength = (n1 + n2) / 2;
              const isHighPath = active && weightStrength > 0.42;
              const mx = (x1 + x2) / 2;
              const pathD = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;

              return (
                <g key={`e-${cIdx}-${i}-${j}`}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke={
                      cIdx === columns.length - 2 && active
                        ? j === 0
                          ? tokens.success
                          : j === 1
                            ? tokens.accent
                            : tokens.warning
                        : active
                          ? tokens.accent
                          : tokens.border
                    }
                    strokeOpacity={active ? (isHighPath ? 0.44 : 0.16) : 0.35}
                    strokeWidth={isHighPath ? 1.5 : 0.9}
                  />
                  {currentlyFiring && isHighPath && (i + j) % 4 === 0 && (
                    <motion.circle
                      r={2.5}
                      fill={tokens.accent}
                      initial={{ cx: x1, cy: y1, opacity: 0.9 }}
                      animate={{ cx: x2, cy: y2, opacity: [0.9, 1, 0.2] }}
                      transition={{ duration: 0.35, ease: "easeOut" }}
                    />
                  )}
                </g>
              );
            });
          });
        })}

        {/* Neuron nodes colored by real activation strength */}
        {columns.map((col, cIdx) => {
          const cx = 44 + cIdx * colSpacing;
          const lit = cIdx <= flowCol;
          const isOutputCol = cIdx === columns.length - 1;
          return (
            <g key={`col-${cIdx}`}>
              {col.values.map((val, i) => {
                const cy = topPad + ((i + 0.5) / Math.max(1, col.values.length)) * spanY;
                const norm = Math.min(1, Math.max(0, val / col.maxVal));
                const strong = lit && norm > 0.18;
                const nodeColor = isOutputCol
                  ? i === 0
                    ? tokens.success
                    : i === 1
                      ? tokens.accent
                      : tokens.warning
                  : tokens.accent;
                const radius = isOutputCol ? (i === 1 ? 7 : 5.5) : strong ? 4.8 : 4.2;

                return (
                  <g key={`n-${cIdx}-${i}`}>
                    {strong && norm > 0.48 && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={radius + 5}
                        fill={`url(#nn-glow-${uid})`}
                        opacity={0.75}
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={radius}
                      fill={strong || (isOutputCol && lit) ? nodeColor : tokens.surface}
                      fillOpacity={strong || (isOutputCol && lit) ? 0.35 + 0.65 * norm : 1}
                      stroke={strong || (isOutputCol && lit) ? nodeColor : tokens.border}
                      strokeWidth={isOutputCol && i === 1 ? 1.8 : 1.25}
                    >
                      <title>
                        {isOutputCol
                          ? i === 0
                            ? `P10 optimistic: ${outputQuantiles ? outputQuantiles.p10.toFixed(1) : "—"}m`
                            : i === 1
                              ? `P50 median: ${outputQuantiles ? outputQuantiles.p50.toFixed(1) : "—"}m`
                              : `P90 cautious: ${outputQuantiles ? outputQuantiles.p90.toFixed(1) : "—"}m`
                          : `Dense ${cIdx + 1} · ReLU activation=${val.toFixed(3)}`}
                      </title>
                    </circle>
                  </g>
                );
              })}
              <text
                x={cx}
                y={topPad + spanY + 22}
                textAnchor="middle"
                fill={lit ? tokens.text : tokens.muted}
                fontSize="11"
                fontWeight="600"
              >
                {col.title}
              </text>
              <text
                x={cx}
                y={topPad + spanY + 37}
                textAnchor="middle"
                fill={tokens.muted}
                fontSize="10"
              >
                {col.subtitle}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
