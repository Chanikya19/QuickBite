import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Cpu } from "lucide-react";
import { api } from "../api/client";
import { useQuickBiteState } from "../hooks/useQuickBiteState";

export function DockedPipelinePanel() {
  const { selectedOrderId } = useQuickBiteState();

  const ordersQuery = useQuery({
    queryKey: ["orders"],
    queryFn: api.listOrders,
  });

  const activeOrderId = selectedOrderId || ordersQuery.data?.[0]?.id || null;

  const traceQuery = useQuery({
    queryKey: ["order-trace", activeOrderId],
    queryFn: () => api.getOrderTrace(activeOrderId!),
    enabled: Boolean(activeOrderId),
  });

  return (
    <aside
      aria-label="Live pipeline inspector"
      className="hidden xl:block w-[360px] shrink-0"
    >
      <div className="sticky top-20 rounded-card border border-border bg-surface p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-medium text-accent">
            <Cpu className="h-3.5 w-3.5" strokeWidth={1.5} />
            Live pipeline panel
          </div>
          {activeOrderId && (
            <Link
              to={`/behind-the-scenes?orderId=${encodeURIComponent(activeOrderId)}`}
              className="text-xs font-medium text-ink underline"
            >
              Full replay →
            </Link>
          )}
        </div>

        {!activeOrderId ? (
          <p className="text-xs text-secondary">
            Place or select an order to watch the 10-step neural inference trace live.
          </p>
        ) : traceQuery.isLoading ? (
          <p className="text-xs text-muted">Loading trace for {activeOrderId}...</p>
        ) : traceQuery.data ? (
          <>
            <div className="rounded-control border border-border bg-bg p-3">
              <div className="flex items-center justify-between text-xs text-secondary">
                <span>Order {traceQuery.data.order_id}</span>
                <span className="tabular-nums">rev {traceQuery.data.revision}</span>
              </div>
              <div className="mt-1 text-lg font-medium text-ink tabular-nums">
                {traceQuery.data.current_eta_min} min
                <span className="ml-2 text-xs font-normal text-secondary">
                  (P10 {traceQuery.data.p10_min.toFixed(1)} · P50 {traceQuery.data.p50_min.toFixed(1)} · P90{" "}
                  {traceQuery.data.p90_min.toFixed(1)})
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-secondary">10 executed steps</div>
              {traceQuery.data.steps.map((s) => (
                <div
                  key={s.step_number}
                  className="flex items-center justify-between rounded-control border border-border bg-bg px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate text-ink">
                    {s.step_number}. {s.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted">
                    {s.duration_ms.toFixed(1)} ms
                  </span>
                </div>
              ))}
            </div>

            {(() => {
              const step9 = traceQuery.data.steps[8];
              const contribs = (
                (step9?.outputs?.contributions as Array<{
                  label: string;
                  contribution_min: number;
                }>) || []
              ).slice(0, 4);
              if (contribs.length === 0) return null;
              return (
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-secondary">Top SHAP factors</div>
                  {contribs.map((c) => {
                    const adds = c.contribution_min >= 0;
                    return (
                      <div
                        key={c.label}
                        className="flex items-center justify-between text-xs"
                      >
                        <span className="truncate text-secondary">{c.label}</span>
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
                          {c.contribution_min.toFixed(1)}m
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </>
        ) : null}
      </div>
    </aside>
  );
}
