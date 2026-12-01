export interface MetaResponse {
  app_version: string;
  model_version: string;
  model_trust: string;
  data_source_label: string;
  openfreemap_style_url: string;
  openfreemap_attribution: string;
  cuisine_groups: string[];
  cuisine_prep_priors_min: Record<string, number>;
  radius_options_km: number[];
}

export interface ChosenLocation {
  label: string;
  short_label: string;
  latitude: number;
  longitude: number;
  source: "geolocation" | "manual_search" | "map_pick" | "last_location";
}

export interface GeoSearchResult {
  label: string;
  short_label: string;
  latitude: number;
  longitude: number;
}

export interface GeoSearchResponse {
  query: string;
  provider: string;
  attribution: string;
  is_live: boolean;
  cache_hit: boolean;
  results: GeoSearchResult[];
  error: string | null;
}

export interface DiscoveredRestaurant {
  id: string;
  osm_id: string | null;
  name: string;
  brand?: string | null;
  category_tag: string;
  cuisine_raw?: string | null;
  cuisine_group: string;
  cuisine_provenance: string;
  address?: string | null;
  latitude: number;
  longitude: number;
  distance_km: number;
  phone?: string | null;
  website?: string | null;
  official_menu_url?: string | null;
  opening_hours_raw?: string | null;
  image_url?: string | null;
  image_attribution?: string | null;
  diet_vegetarian?: boolean | null;
  diet_vegan?: boolean | null;
  outdoor_seating?: boolean | null;
  data_provenance: string;
  verification_status: string;
  is_partner: boolean;
  rating?: number | null;
  base_prep_time_min?: number | null;
  assumed_prep_time_min: number;
  prep_time_source: string;
  delivery_status_code: string;
  delivery_status_label: string;
  delivery_supported?: boolean | null;
  takeaway_supported?: boolean | null;
  drive_through_supported?: boolean | null;
  menu_source: string;
}

export interface DiscoverNearbyResponse {
  center: { latitude: number; longitude: number };
  radius_km: number;
  count: number;
  suggest_larger_radius: boolean;
  next_radius_km: number | null;
  provider: string;
  is_live: boolean;
  cache_hit: boolean;
  attribution: string;
  error: string | null;
  restaurants: DiscoveredRestaurant[];
}

export interface MenuItemDTO {
  id: string;
  restaurant_id: string;
  category_name: string;
  name: string;
  description?: string | null;
  image_url?: string | null;
  price?: number | null;
  currency?: string | null;
  price_label: string;
  is_vegetarian?: boolean | null;
  is_available?: boolean | null;
  prep_complexity: number;
  data_provenance: string;
  verification_status: string;
  updated_at: string;
}

export interface RestaurantMenuResponse {
  restaurant_id: string;
  restaurant_name: string;
  menu_source: string;
  verification_status: string;
  source_label: string;
  official_menu_url?: string | null;
  is_sample: boolean;
  menu_available: boolean;
  message?: string;
  categories: string[];
  items: MenuItemDTO[];
}

export interface RouteResponse {
  provider: string;
  is_road_route: boolean;
  is_live_traffic: boolean;
  route_note: string;
  road_distance_km: number;
  route_duration_free_flow_min: number;
  geometry: number[][];
  alternatives: Array<{
    road_distance_km: number;
    route_duration_free_flow_min: number;
    geometry: number[][];
  }>;
  straight_line_km: number;
  fallbacks_used: string[];
}

export interface TrafficResponse {
  traffic_source: string;
  provider: string;
  status_label: string;
  prior_label?: string;
  is_live: boolean;
  current_speed_kmh: number;
  free_flow_speed_kmh: number;
  traffic_delay_ratio: number;
  congestion_label: string;
  fetched_at: string;
}

export interface WeatherResponse {
  provider: string;
  is_live: boolean;
  attribution: string;
  attribution_url: string;
  grid_lat: number;
  grid_lon: number;
  temperature_c: number;
  precipitation_mm: number;
  wind_speed_kmh: number;
  weather_code: number;
  weather_code_group: string;
  timezone: string;
  fetched_at: string;
}

export interface TraceStep {
  step_number: number;
  name: string;
  algorithm: string;
  why_exists: string;
  technical_note: string;
  duration_ms: number;
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
}

export interface EtaPredictResponse {
  eta_request_id: string;
  restaurant_id: string;
  restaurant_name: string;
  mode: "mode_a_partner" | "mode_b_research";
  mode_label: string;
  is_partner: boolean;
  dnn_available: boolean;
  p10: number;
  p50: number;
  p90: number;
  eta_min: number;
  window_low_min: number;
  window_high_min: number;
  uncertainty: number;
  confidence_label: string;
  tier: string;
  model_version: string;
  model_trust: string;
  eta_story: string;
  feature_contributions: Array<{
    feature: string;
    label: string;
    contribution_min: number;
    direction: string;
    raw_value: unknown;
  }>;
  suggestions: Array<{
    title: string;
    detail: string;
    predicted_eta_min: number;
    saves_min: number;
  }>;
  provenance: {
    restaurant_provenance: string;
    prep_time_source: string;
    prep_time_label: string;
    route_provider: string;
    is_road_route: boolean;
    route_note: string;
    traffic_source: string;
    traffic_status_label: string;
    traffic_prior_label?: string | null;
    traffic_timestamp: string;
    weather_provider: string;
    weather_attribution: string;
    weather_attribution_url: string;
    weather_timestamp: string;
    courier_mode: string;
    simulation_override_active: boolean;
  };
  fallbacks_used: string[];
  route: RouteResponse;
  traffic: TrafficResponse;
  weather: WeatherResponse;
  features: Record<string, unknown>;
  trace_steps: TraceStep[];
  total_duration_ms: number;
}

export interface PartnerOrderTracking {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_lat?: number | null;
  restaurant_lon?: number | null;
  customer_lat: number;
  customer_lon: number;
  customer_address_label: string;
  eta_request_id: string;
  workflow_label: string;
  reestimate_note: string;
  model_trust: string;
  stage: string;
  elapsed_min: number;
  initial_p10_min: number;
  initial_p50_min: number;
  initial_p90_min: number;
  current_eta_min: number;
  current_p10_min: number;
  current_p90_min: number;
  actual_delivery_min?: number | null;
  subtotal?: number | null;
  delivery_fee?: number | null;
  service_fee?: number | null;
  discount_amount?: number | null;
  tip_amount?: number | null;
  promo_code?: string | null;
  total_amount?: number | null;
  payment_method?: string | null;
  payment_last4?: string | null;
  payment_status?: string | null;
  delivery_instructions?: string | null;
  recipient_name?: string | null;
  created_at?: string | null;
  road_distance_km?: number | null;
  route_provider?: string | null;
  provenance: Record<string, unknown>;
  items: Array<{ name: string; quantity: number; unit_price?: number | null }>;
  driver?: {
    id: number;
    name: string;
    rating: number;
    experience_months: number;
    vehicle_type: string;
    on_time_rate: number;
  } | null;
  events: Array<{
    id: number;
    event_type: string;
    stage: string;
    elapsed_min: number;
    previous_eta_min: number;
    new_eta_min: number;
    delta_min: number;
    reason: string;
    created_at: string;
  }>;
}

export interface ProviderHealthEntry {
  provider_key: string;
  name: string;
  role: string;
  requires_key: boolean;
  key_configured: boolean;
  license: string;
  attribution: string;
  attribution_url: string;
  terms_note: string;
  daily_quota?: number | null;
  daily_used: number;
  circuit_state: string;
  last_success_at?: string | null;
  last_error?: string | null;
  avg_latency_ms?: number | null;
  recent_calls: number;
}
