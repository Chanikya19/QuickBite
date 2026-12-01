import React, { useMemo } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useTheme } from "../hooks/useTheme";

export interface ShapContributionItem {
  feature: string;
  label: string;
  contribution_min: number;
  raw_value: unknown;
}

interface ShapWaterfallChartProps {
  baselineEtaMin: number;
  predictedP50Min: number;
  contributions: ShapContributionItem[];
  replayKey?: number;
}

interface WaterfallRow {
  id: string;
  label: string;
  rawText?: string;
  kind: "baseline" | "delta" | "total";
  startVal: number;
  endVal: number;
  delta: number;
}

export function ShapWaterfallChart({
  baselineEtaMin,
  predictedP50Min,
  contributions,
  replayKey = 0,
}: ShapWaterfallChartProps) {
  const { tokens } = useTheme();
  const reduced = useReducedMotion();

  const { rows, maxAxis } = useMemo(() => {
    const top = contributions.slice(0, 8);
    const list: WaterfallRow[] = [
      {
        id: "baseline",
        label: "Training baseline (E[f(x)])",
        kind: "baseline",
        startVal: 0,
        endVal: baselineEtaMin,
        delta: baselineEtaMin,
      },
    ];

    let running = baselineEtaMin;
    let peak = Math.max(baselineEtaMin, predictedP50Min, 10);

    for (const c of top) {
      const next = running + c.contribution_min;
      peak = Math.max(peak, running, next);
      list.push({
        id: c.feature,
        label: c.label,
        rawText: c.raw_value !== undefined && c.raw_value !== null ? String(c.raw_value) : undefined,
        kind: "delta",
        startVal: running,
        endVal: next,
        delta: c.contribution_min,
      });
      running = next;
    }

    const residual = Number((predictedP50Min - running).toFixed(2));
    if (Math.abs(residual) >= 0.05) {
      const next = running + residual;
      peak = Math.max(peak, running, next);
      list.push({
        id: "other-features",
        label: "Other minor features",
        kind: "delta",
        startVal: running,
        endVal: next,
        delta: residual,
      });
      running = next;
    }

    list.push({
      id: "final-p50",
      label: "Generated ETA (P50)",
      kind: "total",
      startVal: 0,
      endVal: predictedP50Min,
      delta: predictedP50Min,
    });

    return {
      rows: list,
      maxAxis: Math.max(12, Math.ceil(peak * 1.1)),
    };
  }, [baselineEtaMin, predictedP50Min, contributions]);

  const toPct = (v: number) => Math.max(0, Math.min(100, (v / maxAxis) * 100));

  return (
    <div key={replayKey} className="space-y-2.5">
      {rows.map((row, idx) => {
        const leftPct = toPct(Math.min(row.startVal, row.endVal));
        const rightPct = toPct(Math.max(row.startVal, row.endVal));
        const widthPct = Math.max(1.5, rightPct - leftPct);
        const connectorPct = toPct(row.startVal);

        const isBaseline = row.kind === "baseline";
        const isTotal = row.kind === "total";
        const adds = row.delta >= 0;

        const barColor = isBaseline
          ? tokens.muted
          : isTotal
            ? tokens.accent
            : adds
              ? tokens.accent
              : tokens.success;

        return (
          <div key={row.id} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0 truncate">
                <span className={isTotal ? "font-semibold text-ink" : isBaseline ? "font-medium text-secondary" : "text-ink"}>
                  {row.label}
                </span>
                {row.rawText && <span className="ml-1.5 text-muted">({row.rawText})</span>}
              </div>

              <div className="flex shrink-0 items-center gap-2 tabular-nums">
                {row.kind === "delta" ? (
                  <span
                    className={`inline-flex items-center gap-0.5 font-medium ${
                      adds ? "text-accent-text" : "text-success"
                    }`}
                  >
                    {adds ? <ArrowUp className="h-3 w-3" strokeWidth={1.6} /> : <ArrowDown className="h-3 w-3" strokeWidth={1.6} />}
                    {adds ? "+" : ""}
                    {row.delta.toFixed(2)}m
                  </span>
                ) : (
                  <span className="font-semibold text-ink">{row.endVal.toFixed(1)} min</span>
                )}
                {row.kind === "delta" && (
                  <span className="w-12 text-right text-[11px] text-muted">→ {row.endVal.toFixed(1)}m</span>
                )}
              </div>
            </div>

            <div className="relative h-5 w-full overflow-hidden rounded-[6px] bg-panel">
              {/* Vertical connector dot-line from previous row's endVal */}
              {idx > 0 && row.kind === "delta" && (
                <div
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-px border-l border-dashed border-muted/60"
                  style={{ left: `${connectorPct}%` }}
                />
              )}

              <motion.div
                initial={reduced ? { scaleX: 1 } : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{
                  duration: reduced ? 0 : 0.32,
                  delay: reduced ? 0 : Math.min(idx * 0.055, 0.55),
                  ease: [0.22, 1, 0.36, 1],
                }}
                style={{
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                  backgroundColor: barColor,
                  opacity: isBaseline ? 0.55 : isTotal ? 1 : 0.88,
                  transformOrigin: adds || isBaseline || isTotal ? "left center" : "right center",
                }}
                className="absolute top-1 bottom-1 rounded-[4px]"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
