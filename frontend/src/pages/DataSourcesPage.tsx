import React from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, AlertTriangle } from "lucide-react";
import { api } from "../api/client";
import { PageTransition, SkeletonBlock } from "../components/MotionPrimitives";

export function DataSourcesPage() {
  const q = useQuery({ queryKey: ["providers-health"], queryFn: api.getProvidersHealth });

  if (q.isLoading || !q.data) {
    return <SkeletonBlock className="h-72 w-full" />;
  }

  return (
    <PageTransition>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-medium tracking-tight text-ink">Data sources & attributions</h1>
          <p className="mt-1 text-sm text-secondary">
            All free academic/non-commercial providers configured in <code>providers.yaml</code>, their licenses, live daily quota counters, and circuit health.
          </p>
        </div>

        <div className="rounded-card border border-border bg-panel p-4 text-xs text-secondary space-y-1">
          <div className="font-medium text-ink">Required OpenStreetMap & Open-Meteo Disclosures</div>
          <p>
            • Cached nearby food business discovery data is derived from OpenStreetMap under the Open Database License (ODbL) — <strong>© OpenStreetMap contributors</strong>.
          </p>
          <p>
            • Vector map tiles are rendered via OpenFreeMap (<strong>OpenFreeMap, OpenMapTiles, © OpenStreetMap contributors</strong>).
          </p>
          <p>
            • Current weather conditions are provided by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="text-accent-text underline">Weather data by Open-Meteo.com</a>.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {q.data.providers.map((p) => (
            <div key={p.provider_key} className="rounded-card border border-border bg-surface p-5 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-base font-medium text-ink">{p.name}</div>
                  <div className="text-secondary">{p.role}</div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-control px-2 py-1 font-medium ${
                    p.circuit_state === "closed"
                      ? "bg-success-bg text-success"
                      : "bg-warning-bg text-warning-text"
                  }`}
                >
                  {p.circuit_state === "closed" ? (
                    <CheckCircle2 className="h-3 w-3" strokeWidth={1.5} />
                  ) : (
                    <AlertTriangle className="h-3 w-3" strokeWidth={1.5} />
                  )}
                  {p.circuit_state}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-border pt-2.5 tabular-nums">
                <div>
                  <span className="text-muted">License:</span> <span className="text-ink">{p.license}</span>
                </div>
                <div>
                  <span className="text-muted">API Key:</span>{" "}
                  <span className="text-ink">
                    {!p.requires_key ? "Not required" : p.key_configured ? "Configured" : "Not configured"}
                  </span>
                </div>
                <div>
                  <span className="text-muted">Daily quota:</span>{" "}
                  <span className="text-ink">
                    {p.daily_used} / {p.daily_quota ?? "unlimited"}
                  </span>
                </div>
                <div>
                  <span className="text-muted">Avg latency:</span>{" "}
                  <span className="text-ink">{p.avg_latency_ms ? `${p.avg_latency_ms} ms` : "—"}</span>
                </div>
              </div>

              {p.terms_note && <p className="text-muted">{p.terms_note}</p>}

              {p.attribution && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-secondary">{p.attribution}</span>
                  {p.attribution_url && (
                    <a
                      href={p.attribution_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-accent-text hover:underline"
                    >
                      Terms <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                    </a>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </PageTransition>
  );
}
