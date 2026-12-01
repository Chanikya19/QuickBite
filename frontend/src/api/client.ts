import type {
  ChosenLocation,
  DiscoverNearbyResponse,
  DiscoveredRestaurant,
  EtaPredictResponse,
  GeoSearchResponse,
  MenuItemDTO,
  MetaResponse,
  PartnerOrderTracking,
  ProviderHealthEntry,
  RestaurantMenuResponse,
  RouteResponse,
  TraceStep,
  WeatherResponse,
} from "../types";

const API_BASE =
  (import.meta as { env?: Record<string, string> }).env?.VITE_API_BASE_URL ||
  "http://127.0.0.1:8000";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const token =
    typeof window !== "undefined" ? window.localStorage.getItem("qb_auth_token") : null;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error?.message) msg = body.error.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getMeta: () => req<MetaResponse>("/meta"),
  geoSearch: (q: string) =>
    req<GeoSearchResponse>(`/geo/search?q=${encodeURIComponent(q)}&limit=5`),
  geoReverse: (lat: number, lon: number) =>
    req<{ latitude: number; longitude: number; label: string; short_label: string; provider: string }>(
      `/geo/reverse?lat=${lat}&lon=${lon}`
    ),
  saveLocationHistory: (body: ChosenLocation & { session_id: string }) =>
    req<{ id: number }>("/locations/history", { method: "POST", body: JSON.stringify(body) }),
  getLocationHistory: (sessionId: string) =>
    req<Array<ChosenLocation & { id: number }>>(
      `/locations/history?session_id=${encodeURIComponent(sessionId)}`
    ),

  discoverNearby: (params: {
    lat: number;
    lon: number;
    radius_km: number;
    cuisine?: string;
    category?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams({
      lat: String(params.lat),
      lon: String(params.lon),
      radius_km: String(params.radius_km),
    });
    if (params.cuisine) qs.set("cuisine", params.cuisine);
    if (params.category) qs.set("category", params.category);
    if (params.search) qs.set("search", params.search);
    return req<DiscoverNearbyResponse>(`/discover/nearby?${qs.toString()}`);
  },

  getRestaurant: (id: string) =>
    req<DiscoveredRestaurant>(`/restaurants/${encodeURIComponent(id)}`),
  getRestaurantMenu: (id: string, includeSample = false) =>
    req<RestaurantMenuResponse>(
      `/restaurants/${encodeURIComponent(id)}/menu?include_sample=${includeSample ? "true" : "false"}`
    ),
  getMenuItem: (id: string) => req<MenuItemDTO>(`/menu-items/${encodeURIComponent(id)}`),

  getRoute: (fromLat: number, fromLon: number, toLat: number, toLon: number) =>
    req<RouteResponse>(
      `/route?from_lat=${fromLat}&from_lon=${fromLon}&to_lat=${toLat}&to_lon=${toLon}`
    ),
  getWeather: (lat: number, lon: number) =>
    req<WeatherResponse>(`/weather?lat=${lat}&lon=${lon}`),

  predictEta: (body: {
    restaurant_id: string;
    customer_lat: number;
    customer_lon: number;
    num_items: number;
    sim_traffic_ratio?: number;
    sim_weather_group?: string;
  }) => req<EtaPredictResponse>("/eta/predict", { method: "POST", body: JSON.stringify(body) }),

  getEtaHistory: () =>
    req<
      Array<{
        eta_request_id: string;
        restaurant_id: string;
        restaurant_name: string;
        mode: string;
        road_distance_km: number;
        route_provider: string;
        p10_min: number;
        p50_min: number;
        p90_min: number;
        confidence_label: string;
        eta_story: string;
        created_at: string;
      }>
    >("/eta/history"),

  getEtaTrace: (etaId: string) =>
    req<{
      eta_request_id: string;
      restaurant_id: string;
      restaurant_name: string;
      mode: string;
      model_version: string;
      model_trust: string;
      p10_min: number;
      p50_min: number;
      p90_min: number;
      uncertainty_min: number;
      confidence_label: string;
      eta_story: string;
      provenance: Record<string, unknown>;
      fallbacks_used: string[];
      features: Record<string, unknown>;
      steps: TraceStep[];
      shap_contributions: Array<{ feature: string; label: string; contribution_min: number; raw_value: unknown }>;
      suggestions: Array<{ title: string; detail: string; predicted_eta_min: number; saves_min: number }>;
      created_at: string;
    }>(`/eta/${encodeURIComponent(etaId)}/trace`),

  createPartnerOrder: (body: {
    restaurant_id: string;
    customer_lat: number;
    customer_lon: number;
    customer_address_label: string;
    items: Array<{ menu_item_id: string; quantity: number }>;
    payment_method?: string;
    payment_last4?: string;
    delivery_fee?: number;
    service_fee?: number;
    tip_amount?: number;
    promo_code?: string;
    delivery_instructions?: string;
    recipient_name?: string;
  }) => req<PartnerOrderTracking>("/orders", { method: "POST", body: JSON.stringify(body) }),

  listOrders: () =>
    req<{
      label: string;
      total_simulated_orders: number;
      delivered_count: number;
      avg_predicted_p50_min: number | null;
      avg_actual_simulated_min: number | null;
      within_p90_on_time_pct: number | null;
      orders: Array<{
        id: string;
        restaurant_id?: string;
        restaurant_name: string;
        customer_address_label?: string;
        stage: string;
        initial_p50_min: number;
        current_eta_min: number;
        actual_delivery_min: number | null;
        total_amount?: number | null;
        payment_method?: string | null;
        payment_status?: string | null;
        created_at: string;
      }>;
    }>("/orders"),

  trackOrder: (orderId: string) =>
    req<PartnerOrderTracking>(`/orders/${encodeURIComponent(orderId)}/track`),
  advanceOrder: (orderId: string) =>
    req<PartnerOrderTracking>(`/orders/${encodeURIComponent(orderId)}/advance`, { method: "POST" }),
  injectOrderEvent: (orderId: string, eventType: string) =>
    req<PartnerOrderTracking>(`/orders/${encodeURIComponent(orderId)}/events`, {
      method: "POST",
      body: JSON.stringify({ event_type: eventType }),
    }),

  getGeospatialAnalytics: () =>
    req<{
      total_discovered_businesses: number;
      points: Array<{ id: string; name: string; latitude: number; longitude: number; cuisine_group: string; data_provenance: string; is_partner: boolean }>;
      route_vs_straight: Array<{ eta_request_id: string; restaurant_name: string; straight_line_km: number; road_distance_km: number; detour_ratio: number; route_provider: string; free_flow_min: number }>;
    }>("/analytics/geospatial"),

  getRestaurantAnalytics: () =>
    req<{
      total_businesses: number;
      cuisine_distribution: Array<{ cuisine: string; count: number }>;
      provenance_mix: Array<{ provenance: string; count: number }>;
      delivery_availability_mix: Array<{ status: string; count: number }>;
      menu_completeness_mix: Array<{ menu_source: string; count: number }>;
      prep_stats: { verified_count: number; verified_avg_min: number | null; assumed_count: number; assumed_avg_min: number | null };
    }>("/analytics/restaurants"),

  getDeliveryAnalytics: () =>
    req<{
      label: string;
      total_simulated_orders: number;
      delivered_count: number;
      avg_predicted_p50_min: number | null;
      avg_actual_simulated_min: number | null;
      within_p90_on_time_pct: number | null;
      orders: Array<{ id: string; restaurant_name: string; stage: string; initial_p50_min: number; current_eta_min: number; actual_delivery_min: number | null; created_at: string }>;
    }>("/analytics/deliveries"),

  getMlAnalytics: () =>
    req<{
      metadata: {
        model_name: string;
        model_version: string;
        data_source_label: string;
        model_trust: string;
        split_sizes: { train: number; val: number; test: number };
      };
      metrics: {
        test_rows: number;
        dnn_metrics: { mae: number; rmse: number; r2: number; mape: number };
        prediction_interval: { target_coverage_pct: number; empirical_coverage_pct: number; mean_width_min: number };
        benchmarks: Array<{ model: string; is_dnn: boolean; mae: number; rmse: number; r2: number; mape: number }>;
        error_by_traffic: Array<{ traffic_level: string; count: number; mae: number }>;
        error_by_weather: Array<{ weather_condition: string; count: number; mae: number }>;
        error_by_hour: Array<{ hour: number; count: number; mae: number }>;
        scatter_sample: Array<{ actual: number; predicted: number; residual: number }>;
        residual_histogram: Array<{ bin: string; midpoint: number; count: number }>;
      };
      architecture: {
        trainable_params: number;
        n_tabular_features: number;
        dense_layers: Array<{ name: string; units: number; dropout: number }>;
      };
      data_summary: {
        cleaning_log: {
          raw_rows: number;
          duplicates_removed: number;
          categories_normalized: number;
          missing_cells_before_impute: number;
          target_outliers_dropped: number;
          feature_outliers_clipped: number;
          cleaned_rows: number;
        };
      };
      shap_global: {
        method: string;
        global_importance: Array<{ feature: string; label: string; mean_abs_shap_min: number }>;
      };
    }>("/analytics/ml"),

  getModelMetrics: () =>
    req<{
      dnn_metrics: { mae: number; rmse: number; r2: number; mape: number };
      training_history: { epochs: number[]; train_loss: number[]; val_loss: number[]; best_epoch: number; best_val_loss: number };
    }>("/model/metrics"),

  getProvidersHealth: () =>
    req<{
      providers: ProviderHealthEntry[];
      recent_logs: Array<{ id: number; provider: string; endpoint: string; status_code: number | null; success: boolean; cache_hit: boolean; latency_ms: number; error_message: string | null; created_at: string }>;
    }>("/providers/health"),

  login: (email: string, password: string) =>
    req<{ token: string; user: { id: number; email: string; role: string; display_name: string; partner_restaurant_id?: string | null } }>(
      "/auth/login",
      { method: "POST", body: JSON.stringify({ email, password }) }
    ),

  adminUpsertRestaurant: (body: {
    id?: string;
    name: string;
    latitude: number;
    longitude: number;
    address?: string;
    cuisine_group?: string;
    official_menu_url?: string;
    opening_hours_raw?: string;
    is_partner: boolean;
    verified: boolean;
    base_prep_time_min?: number;
    delivery_status_code?: string;
  }) => req<{ id: string; name: string }>("/admin/restaurants", { method: "POST", body: JSON.stringify(body) }),

  adminAddMenuItem: (
    restaurantId: string,
    body: { name: string; category_name: string; description?: string; price?: number; is_vegetarian?: boolean; prep_complexity?: number }
  ) =>
    req<{ id: string; name: string }>(`/admin/restaurants/${encodeURIComponent(restaurantId)}/menu-items`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
};
