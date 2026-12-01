import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CloudRain,
  Cpu,
  ExternalLink,
  Navigation,
  ShoppingBag,
  Sparkles,
  TrafficCone,
} from "lucide-react";
import { api } from "../api/client";
import { useQuickBiteState } from "../hooks/useQuickBiteState";
import { useTheme } from "../hooks/useTheme";
import { AnimatedNumber, PageTransition, SkeletonBlock } from "../components/MotionPrimitives";
import { MapLibreMap } from "../components/MapLibreMap";
import { ProvenanceChip } from "../components/ProvenanceBadges";
import { EtaPipelineVisualizer } from "../components/EtaPipelineVisualizer";
import { ShapWaterfallChart } from "../components/ShapWaterfallChart";

export function EtaEstimationPage() {
  const [params] = useSearchParams();
  const restaurantId = params.get("restaurantId") || "";
  const numItems = Math.max(1, Number(params.get("items") || "2"));

  const { location, setActiveEtaRequestId, scenarioRestaurantId, scenarioItems } = useQuickBiteState();
  const { tokens } = useTheme();
  const [replayKey, setReplayKey] = useState(0);
  const [shapView, setShapView] = useState<"waterfall" | "bars">("waterfall");

  const metaQuery = useQuery({ queryKey: ["meta"], queryFn: api.getMeta });

  const restQuery = useQuery({
    queryKey: ["restaurant", restaurantId],
    queryFn: () => api.getRestaurant(restaurantId),
    enabled: Boolean(restaurantId),
  });

  const etaQuery = useQuery({
    queryKey: ["eta-predict", restaurantId, location?.latitude, location?.longitude, numItems],
    queryFn: () =>
      api.predictEta({
        restaurant_id: restaurantId,
        customer_lat: location!.latitude,
        customer_lon: location!.longitude,
        num_items: numItems,
      }),
    enabled: Boolean(restaurantId && location),
  });

  useEffect(() => {
    if (etaQuery.data?.eta_request_id) {
      setActiveEtaRequestId(etaQuery.data.eta_request_id);
    }
  }, [etaQuery.data?.eta_request_id, setActiveEtaRequestId]);

  if (!location || !restaurantId) {
    return (
      <PageTransition>
        <div className="rounded-card border border-border bg-surface p-6 text-sm text-secondary">
          Choose a location and restaurant first.{" "}
          <Link to="/" className="text-accent-text underline">
            Start at location picker
          </Link>
        </div>
      </PageTransition>
    );
  }

  if (etaQuery.isLoading) {
    return (
      <PageTransition>
        <div className="space-y-5">
          <div className="rounded-card border border-border bg-surface p-6 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-accent-text">
              <Sparkles className="h-4 w-4 animate-pulse" strokeWidth={1.75} />
              Running live ETA synthesis pipeline…
            </div>
            <div className="grid gap-3 sm:grid-cols-4 text-xs">
              {[
                "1. Pinning restaurant & drop-off",
                "2. Querying road route & weather",
                "3. Scaling 22 features + embeddings",
                "4. Computing ETA-DNN + SHAP",
              ].map((label) => (
                <div
                  key={label}
                  className="rounded-control border border-border bg-bg px-3 py-2.5 text-secondary animate-pulse"
                >
                  {label}
                </div>
              ))}
            </div>
          </div>
          <SkeletonBlock className="h-72 w-full" />
        </div>
      </PageTransition>
    );
  }

  if (etaQuery.isError || !etaQuery.data) {
    return (
      <div className="rounded-card border border-warning bg-warning-bg p-4 text-sm text-warning-text">
        Could not estimate ETA: {etaQuery.error instanceof Error ? etaQuery.error.message : "Unknown error"}
      </div>
    );
  }

  const eta = etaQuery.data;
  const prov = eta.provenance;
  const styleUrl = metaQuery.data?.openfreemap_style_url || "https://tiles.openfreemap.org/styles/liberty";
  const maxAbsShap = Math.max(1, ...eta.feature_contributions.map((c) => Math.abs(c.contribution_min)));
  const shapStep = eta.trace_steps?.find((s) => s.name === "SHAP explanation");
  const baselineEta = Number(
    shapStep?.outputs?.baseline_eta_min ??
      (eta.p50 - eta.feature_contributions.reduce((acc, c) => acc + c.contribution_min, 0))
  );

  const markers = restQuery.data
    ? [
        {
          id: restQuery.data.id,
          name: restQuery.data.name,
          latitude: restQuery.data.latitude,
          longitude: restQuery.data.longitude,
          isPartner: restQuery.data.is_partner,
          subtitle: "Pickup kitchen",
        },
      ]
    : [];

  const hasCartForPartner = eta.is_partner && scenarioRestaurantId === restaurantId && scenarioItems.length > 0;

  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={`/restaurants/${encodeURIComponent(restaurantId)}`}
            className="inline-flex items-center gap-1.5 text-sm text-secondary hover:text-ink no-underline"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            Back to {eta.restaurant_name}
          </Link>

          {eta.is_partner && (
            <Link
              to={hasCartForPartner ? "/checkout" : `/restaurants/${encodeURIComponent(restaurantId)}`}
              className="inline-flex items-center gap-1.5 rounded-control bg-accent px-3.5 py-2 text-xs font-medium text-accent-on no-underline hover:bg-accent-hover"
            >
              <ShoppingBag className="h-3.5 w-3.5" strokeWidth={1.5} />
              {hasCartForPartner ? "Proceed to Cart & Payment →" : "Order from Partner Kitchen →"}
            </Link>
          )}
        </div>

        {/* Mode A vs Mode B Banner */}
        <div
          data-testid="eta-mode-banner"
          className={`rounded-card border p-4 text-xs ${
            eta.is_partner
              ? "border-success bg-success-bg text-success"
              : "border-warning bg-warning-bg text-warning-text"
          }`}
        >
          <div className="font-medium">{eta.mode_label}</div>
          <div className="mt-1 opacity-90">{eta.model_trust}</div>
        </div>

        {/* Main ETA Hero + Animated Map */}
        <div className="grid gap-5 lg:grid-cols-12 items-start">
          <div className="lg:col-span-6 rounded-card border border-border bg-surface p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-secondary">
                  {eta.is_partner ? "Predicted partner delivery (P50)" : "Hypothetical journey estimate (P50)"}
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span data-testid="eta-p50-value" className="text-4xl font-medium tracking-tight text-ink tabular-nums">
                    <AnimatedNumber key={replayKey} value={eta.p50} decimals={1} durationMs={800} />
                  </span>
                  <span className="text-lg text-secondary">min</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-control border border-border bg-bg px-2.5 py-1 font-medium text-ink tabular-nums">
                    P10–P90: {eta.p10.toFixed(1)} to {eta.p90.toFixed(1)} min
                  </span>
                  <span className="rounded-control bg-accent-tint px-2.5 py-1 font-medium text-accent-text">
                    {eta.confidence_label} (±{(eta.uncertainty / 2).toFixed(1)}m)
                  </span>
                </div>
              </div>

              <Link
                to={`/research/replay?etaId=${encodeURIComponent(eta.eta_request_id)}`}
                data-testid="replay-eta-link"
                className="inline-flex items-center gap-1.5 rounded-control border border-border bg-bg px-3 py-2 text-xs font-medium text-ink no-underline hover:border-accent"
              >
                <Cpu className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                Full trace replay
              </Link>
            </div>

            <p className="rounded-control border border-border bg-bg p-3 text-xs leading-relaxed text-ink">
              {eta.eta_story}
            </p>

            {/* Environment cards: Route, Traffic, Weather */}
            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-control border border-border bg-bg p-3 space-y-1">
                <div className="flex items-center gap-1 font-medium text-ink">
                  <Navigation className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                  Route
                </div>
                <div className="text-sm font-medium text-ink tabular-nums">
                  {eta.route.road_distance_km.toFixed(2)} km · {eta.route.route_duration_free_flow_min.toFixed(1)}m
                </div>
                <div className="text-[11px] text-secondary">{prov.route_provider}</div>
                <div className="text-[11px] text-muted">{prov.route_note}</div>
              </div>

              <div className="rounded-control border border-border bg-bg p-3 space-y-1">
                <div className="flex items-center justify-between font-medium text-ink">
                  <span className="inline-flex items-center gap-1">
                    <TrafficCone className="h-3.5 w-3.5 text-warning" strokeWidth={1.5} />
                    Traffic
                  </span>
                  <ProvenanceChip provenance={prov.traffic_source} />
                </div>
                <div className="text-sm font-medium text-ink tabular-nums">
                  {eta.traffic.traffic_delay_ratio.toFixed(2)}x ratio
                </div>
                <div className="text-[11px] text-secondary">{prov.traffic_status_label}</div>
                {prov.traffic_prior_label && (
                  <div className="text-[11px] text-warning-text">{prov.traffic_prior_label}</div>
                )}
              </div>

              <div className="rounded-control border border-border bg-bg p-3 space-y-1">
                <div className="flex items-center justify-between font-medium text-ink">
                  <span className="inline-flex items-center gap-1">
                    <CloudRain className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                    Weather
                  </span>
                  <ProvenanceChip provenance={eta.weather.is_live ? "live" : "modelled"} />
                </div>
                <div className="text-sm font-medium text-ink tabular-nums">
                  {eta.weather.weather_code_group} · {eta.weather.temperature_c}°C
                </div>
                <div className="text-[11px] text-secondary tabular-nums">
                  Precip {eta.weather.precipitation_mm} mm · Wind {eta.weather.wind_speed_kmh} km/h
                </div>
                <a
                  href={prov.weather_attribution_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-accent-text hover:underline"
                >
                  {prov.weather_attribution}
                  <ExternalLink className="h-2.5 w-2.5" strokeWidth={1.5} />
                </a>
              </div>
            </div>

            {/* Data provenance & fallbacks */}
            <div className="border-t border-border pt-3 text-[11px] text-muted space-y-1">
              <div>
                Model: <span className="text-ink font-medium">{eta.model_version}</span> · Prep:{" "}
                <span className="text-ink">{prov.prep_time_label}</span> · Courier:{" "}
                <span className="text-ink">{prov.courier_mode}</span>
              </div>
              {eta.fallbacks_used.length > 0 && (
                <div className="inline-flex items-center gap-1 text-warning-text">
                  <AlertTriangle className="h-3 w-3" strokeWidth={1.5} />
                  Fallbacks active: {eta.fallbacks_used.join(", ")}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-2">
            <MapLibreMap
              styleUrl={styleUrl}
              center={[location.longitude, location.latitude]}
              zoom={13}
              markers={markers}
              routeCoordinates={eta.route.geometry}
              animateRoute
              routeReplayKey={replayKey}
              heightClass="h-[430px]"
              ariaLabel="Estimated route geometry map"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
              <span>Dark dot = your drop-off · Colored pin = kitchen pickup · Dashed = straight-line</span>
              <span>Route: {prov.route_provider}</span>
            </div>
          </div>
        </div>

        {/* Connect-the-Dots Live Prediction Engine */}
        <EtaPipelineVisualizer eta={eta} onReplayAll={() => setReplayKey((k) => k + 1)} />

        {/* SHAP explanation waterfall & counterfactual suggestions */}
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-card border border-border bg-surface p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-medium text-ink">How the result adds up (SHAP attribution)</h2>
                <p className="text-xs text-secondary">
                  Exact minute-by-minute derivation from training baseline ({baselineEta.toFixed(1)}m) to P50 ({eta.p50.toFixed(1)}m).
                </p>
              </div>
              <div className="flex rounded-control border border-border bg-bg p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setShapView("waterfall")}
                  className={`rounded-[6px] px-2.5 py-1 font-medium transition-colors ${
                    shapView === "waterfall" ? "bg-surface text-ink shadow-sm" : "text-secondary hover:text-ink"
                  }`}
                >
                  Waterfall
                </button>
                <button
                  type="button"
                  onClick={() => setShapView("bars")}
                  className={`rounded-[6px] px-2.5 py-1 font-medium transition-colors ${
                    shapView === "bars" ? "bg-surface text-ink shadow-sm" : "text-secondary hover:text-ink"
                  }`}
                >
                  Factor bars
                </button>
              </div>
            </div>

            {shapView === "waterfall" ? (
              <ShapWaterfallChart
                baselineEtaMin={baselineEta}
                predictedP50Min={eta.p50}
                contributions={eta.feature_contributions}
                replayKey={replayKey}
              />
            ) : (
              <div className="space-y-2.5">
                {eta.feature_contributions.slice(0, 8).map((c) => {
                  const adds = c.contribution_min >= 0;
                  const pct = Math.min(100, (Math.abs(c.contribution_min) / maxAbsShap) * 100);
                  return (
                    <div key={c.feature} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-ink">
                          {c.label} <span className="text-muted">({String(c.raw_value)})</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-0.5 font-medium tabular-nums ${
                            adds ? "text-accent-text" : "text-success"
                          }`}
                        >
                          {adds ? <ArrowUp className="h-3 w-3" strokeWidth={1.5} /> : <ArrowDown className="h-3 w-3" strokeWidth={1.5} />}
                          {adds ? "+" : ""}
                          {c.contribution_min.toFixed(2)} min
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-panel">
                        <div
                          className="h-2 rounded-full"
                          style={{
                            width: `${Math.max(4, pct)}%`,
                            backgroundColor: adds ? tokens.accent : tokens.success,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-card border border-border bg-surface p-6 space-y-3">
            <h2 className="text-base font-medium text-ink">What would reduce this ETA</h2>
            <p className="text-xs text-secondary">
              Each scenario is re-evaluated live through the trained Keras DNN.
            </p>
            {eta.suggestions.length === 0 ? (
              <div className="rounded-control border border-border bg-bg p-4 text-xs text-secondary">
                Current conditions are already near optimal for this route.
              </div>
            ) : (
              <div className="space-y-2.5">
                {eta.suggestions.map((s) => (
                  <div key={s.title} className="rounded-control border border-border bg-bg p-3.5 text-xs">
                    <div className="font-medium text-ink">{s.title}</div>
                    <div className="mt-0.5 text-secondary">{s.detail}</div>
                    <div className="mt-1.5 inline-flex items-center gap-1 font-medium text-success tabular-nums">
                      <ArrowDown className="h-3 w-3" strokeWidth={1.5} />
                      Saves {s.saves_min} min (→ {s.predicted_eta_min} min)
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
