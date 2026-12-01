import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MotionConfig } from "motion/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PALETTE } from "../tokens";
import { ThemeProvider } from "../hooks/useTheme";
import { QuickBiteStateProvider } from "../hooks/useQuickBiteState";
import { Navbar } from "../components/Navbar";
import { CartDrawer } from "../components/CartDrawer";
import { formatMoney } from "../hooks/useQuickBiteState";
import { ProvenanceChip } from "../components/ProvenanceBadges";
import { NeuralNetworkSvg } from "../components/NeuralNetworkSvg";
import { EtaPipelineVisualizer } from "../components/EtaPipelineVisualizer";
import { ShapWaterfallChart } from "../components/ShapWaterfallChart";
import { evaluateOpeningHours } from "../utils/openingHours";
import type { EtaPredictResponse } from "../types";

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("Design tokens & WCAG AA contrast", () => {
  it("verifies all Light and Dark text/background token pairs meet WCAG AA >= 4.5:1", () => {
    for (const themeName of ["light", "dark"] as const) {
      const p = PALETTE[themeName];
      const pairs: Array<[string, string, string]> = [
        ["text on background", p.text, p.background],
        ["text on surface", p.text, p.surface],
        ["text on panel", p.text, p.panel],
        ["secondary on background", p.secondary, p.background],
        ["secondary on surface", p.secondary, p.surface],
        ["secondary on panel", p.secondary, p.panel],
        ["muted on background", p.muted, p.background],
        ["muted on surface", p.muted, p.surface],
        ["onAccent on accent", p.onAccent, p.accent],
        ["accentText on surface", p.accentText, p.surface],
        ["accentText on accentTint", p.accentText, p.accentTint],
        ["success on successBg", p.success, p.successBg],
        ["warningText on warningBg", p.warningText, p.warningBg],
      ];
      for (const [label, fg, bg] of pairs) {
        const ratio = contrastRatio(fg, bg);
        expect(ratio, `${themeName} ${label} (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("Core UI & honesty utilities", () => {
  it("renders Navbar links cleanly without hardcoded location", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ThemeProvider>
          <QuickBiteStateProvider>
            <MotionConfig reducedMotion="always">
              <MemoryRouter>
                <Navbar />
              </MemoryRouter>
            </MotionConfig>
          </QuickBiteStateProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );

    expect(screen.getByText("QuickBite ETA")).toBeInTheDocument();
    expect(screen.getAllByText("Discover & ETA").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Orders").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Research & ML").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Data sources").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Admin").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Set location")).toBeInTheDocument();
    expect(screen.getByTestId("navbar-cart-btn")).toBeInTheDocument();
  });

  it("formats currency values accurately", () => {
    expect(formatMoney(13.5, "GBP")).toBe("£13.50");
    expect(formatMoney(10, "USD")).toBe("$10.00");
    expect(formatMoney(4.2, "EUR")).toBe("€4.20");
  });

  it("renders CartDrawer when opened from Navbar", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ThemeProvider>
          <QuickBiteStateProvider>
            <MotionConfig reducedMotion="always">
              <MemoryRouter>
                <Navbar />
                <CartDrawer />
              </MemoryRouter>
            </MotionConfig>
          </QuickBiteStateProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );
    screen.getByTestId("navbar-cart-btn").click();
    expect(await screen.findByTestId("cart-drawer")).toBeInTheDocument();
    expect(screen.getByText("Your cart is empty")).toBeInTheDocument();
  });

  it("renders honest provenance badges", () => {
    render(
      <div>
        <ProvenanceChip provenance="partner" />
        <ProvenanceChip provenance="osm" />
        <ProvenanceChip provenance="sample" />
        <ProvenanceChip provenance="modelled" />
        <ProvenanceChip provenance="assumed" />
      </div>
    );
    expect(screen.getByText("Verified partner")).toBeInTheDocument();
    expect(screen.getByText("OpenStreetMap")).toBeInTheDocument();
    expect(screen.getByText("Sample")).toBeInTheDocument();
    expect(screen.getByText("Modelled")).toBeInTheDocument();
    expect(screen.getByText("Assumed")).toBeInTheDocument();
  });

  it("never guesses opening hours when missing or malformed", () => {
    expect(evaluateOpeningHours(null, 51.5, -0.13)).toEqual({
      isOpen: null,
      label: "Opening hours unavailable",
    });
    expect(evaluateOpeningHours("whenever-ish", 51.5, -0.13)).toEqual({
      isOpen: null,
      label: "Opening hours unavailable",
    });
    const openAlways = evaluateOpeningHours("24/7", 51.5, -0.13);
    expect(openAlways.isOpen).toBe(true);
    expect(openAlways.label).toBe("Open now (OSM)");
  });

  it("renders NeuralNetworkSvg with DNN layers and P10/P50/P90 outputs", () => {
    render(
      <ThemeProvider>
        <MotionConfig reducedMotion="always">
          <NeuralNetworkSvg
            layers={[
              { layer: "dense_256", units: 256, mean_abs_activation: 0.4, max_activation: 1.5, active_relu_share: 0.62, sample_activations: [0.3, 0.7] },
              { layer: "dense_128", units: 128, mean_abs_activation: 0.3, max_activation: 1.2, active_relu_share: 0.55, sample_activations: [0.2, 0.5] },
              { layer: "dense_64", units: 64, mean_abs_activation: 0.2, max_activation: 0.9, active_relu_share: 0.5, sample_activations: [0.1, 0.4] },
              { layer: "dense_32", units: 32, mean_abs_activation: 0.15, max_activation: 0.7, active_relu_share: 0.48, sample_activations: [0.2, 0.3] },
            ]}
            outputQuantiles={{ p10: 21.4, p50: 26.8, p90: 32.1 }}
          />
        </MotionConfig>
      </ThemeProvider>
    );
    expect(screen.getByText("256 units")).toBeInTheDocument();
    expect(screen.getByText("128 units")).toBeInTheDocument();
    expect(screen.getByText("3 outputs")).toBeInTheDocument();
    expect(screen.getByText("21 / 27 / 32m")).toBeInTheDocument();
  });

  it("renders EtaPipelineVisualizer and ShapWaterfallChart accurately with traced ETA data", () => {
    const mockEta: EtaPredictResponse = {
      eta_request_id: "ETA-TEST01",
      restaurant_id: "rest-1",
      restaurant_name: "Soho Hearth Kitchen",
      mode: "mode_a_partner",
      mode_label: "Verified partner delivery estimate",
      is_partner: true,
      dnn_available: true,
      p10: 21.4,
      p50: 26.8,
      p90: 32.1,
      eta_min: 27,
      window_low_min: 21,
      window_high_min: 32,
      uncertainty: 10.7,
      confidence_label: "Medium confidence",
      tier: "Standard",
      model_version: "eta-dnn-v3",
      model_trust: "Research model",
      eta_story: "Test ETA story",
      feature_contributions: [
        { feature: "road_distance_km", label: "Road distance", contribution_min: 2.6, direction: "adds_delay", raw_value: 2.4 },
        { feature: "traffic_delay_ratio", label: "Traffic ratio", contribution_min: -0.8, direction: "reduces_eta", raw_value: 1.05 },
      ],
      suggestions: [],
      provenance: {
        restaurant_provenance: "partner",
        prep_time_source: "verified",
        prep_time_label: "Verified partner prep time",
        route_provider: "osrm_local",
        is_road_route: true,
        route_note: "Free-flow road route",
        traffic_source: "modelled",
        traffic_status_label: "Modelled, not live",
        traffic_timestamp: "2026-11-30T16:00:00Z",
        weather_provider: "open_meteo",
        weather_attribution: "Weather data by Open-Meteo.com",
        weather_attribution_url: "https://open-meteo.com",
        weather_timestamp: "2026-11-30T16:00:00Z",
        courier_mode: "Simulated partner fleet",
        simulation_override_active: false,
      },
      fallbacks_used: [],
      route: {
        provider: "osrm_local",
        is_road_route: true,
        is_live_traffic: false,
        route_note: "Free-flow",
        road_distance_km: 2.4,
        route_duration_free_flow_min: 7.5,
        geometry: [[-0.136, 51.513], [-0.135, 51.514]],
        alternatives: [],
        straight_line_km: 1.8,
        fallbacks_used: [],
      },
      traffic: {
        traffic_source: "modelled",
        provider: "prior",
        status_label: "Modelled, not live",
        is_live: false,
        current_speed_kmh: 24,
        free_flow_speed_kmh: 25,
        traffic_delay_ratio: 1.05,
        congestion_label: "Light",
        fetched_at: "2026-11-30T16:00:00Z",
      },
      weather: {
        provider: "open_meteo",
        is_live: true,
        attribution: "Weather data by Open-Meteo.com",
        attribution_url: "https://open-meteo.com",
        grid_lat: 51.5,
        grid_lon: -0.1,
        temperature_c: 14,
        precipitation_mm: 0,
        wind_speed_kmh: 12,
        weather_code: 1,
        weather_code_group: "Clear",
        timezone: "Europe/London",
        fetched_at: "2026-11-30T16:00:00Z",
      },
      features: {
        prep_time_estimate_min: 14,
        num_items: 2,
        cuisine_group: "pizza",
        courier_experience_months: 24,
      },
      trace_steps: [
        {
          step_number: 1,
          name: "Location & discovery",
          algorithm: "partner",
          why_exists: "Pin",
          technical_note: "Pin",
          duration_ms: 0.2,
          inputs: {},
          outputs: { straight_line_km: 1.8, cuisine_group: "pizza" },
        },
        {
          step_number: 6,
          name: "Preprocessing",
          algorithm: "Z-score",
          why_exists: "Scale",
          technical_note: "Scale",
          duration_ms: 0.4,
          inputs: {},
          outputs: {
            before_after_table: [{ feature: "road_distance_km", raw_value: 2.4, scaled_value: 0.42 }],
            tabular_vector: [0.42, -0.31, 0.12],
          },
        },
        {
          step_number: 7,
          name: "Embeddings",
          algorithm: "Lookup",
          why_exists: "Embed",
          technical_note: "Embed",
          duration_ms: 0.15,
          inputs: {},
          outputs: {
            cuisine_vector: [0.2, -0.1, 0.4],
            weather_vector: [0.1, 0.3],
            courier_vector: [-0.2, 0.5],
          },
        },
        {
          step_number: 8,
          name: "Neural network forward pass",
          algorithm: "ETA-DNN",
          why_exists: "Predict",
          technical_note: "DNN",
          duration_ms: 2.1,
          inputs: { fusion_dim: 10 },
          outputs: {
            layers: [
              { layer: "dense_1", units: 256, mean_abs_activation: 0.4, max_activation: 1.5, active_relu_share: 0.62, sample_activations: [0.3, 0.7] },
              { layer: "dense_2", units: 128, mean_abs_activation: 0.3, max_activation: 1.2, active_relu_share: 0.55, sample_activations: [0.2, 0.5] },
              { layer: "dense_3", units: 64, mean_abs_activation: 0.2, max_activation: 0.9, active_relu_share: 0.5, sample_activations: [0.1, 0.4] },
              { layer: "dense_4", units: 32, mean_abs_activation: 0.15, max_activation: 0.7, active_relu_share: 0.48, sample_activations: [0.2, 0.3] },
            ],
          },
        },
        {
          step_number: 11,
          name: "SHAP explanation",
          algorithm: "KernelExplainer",
          why_exists: "Explain",
          technical_note: "SHAP",
          duration_ms: 12.0,
          inputs: {},
          outputs: { baseline_eta_min: 25.0, predicted_p50_min: 26.8 },
        },
      ],
      total_duration_ms: 14.85,
    };

    render(
      <ThemeProvider>
        <MotionConfig reducedMotion="always">
          <EtaPipelineVisualizer eta={mockEta} />
          <ShapWaterfallChart
            baselineEtaMin={25.0}
            predictedP50Min={26.8}
            contributions={mockEta.feature_contributions}
          />
        </MotionConfig>
      </ThemeProvider>
    );

    expect(screen.getByText(/How QuickBite generated 26.8 min for Soho Hearth Kitchen/i)).toBeInTheDocument();
    expect(screen.getByTestId("replay-pipeline-btn")).toBeInTheDocument();
    expect(screen.getByText("Training baseline (E[f(x)])")).toBeInTheDocument();
    expect(screen.getAllByText("Generated ETA (P50)").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("26.8 min")).toBeInTheDocument();

    // Clicking a stage jumps directly to that stage's spotlight inspector
    fireEvent.click(screen.getByRole("button", { name: /2\. Feature & Scale/i }));
    expect(screen.getByText(/road distance km/i)).toBeInTheDocument();
    expect(screen.getByText(/\+0\.42σ/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /4\. Neural Pass/i }));
    expect(screen.getByText("Layer 1 · 256u")).toBeInTheDocument();
  });
});
