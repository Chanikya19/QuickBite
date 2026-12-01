export interface MenuItem {
  id: number;
  restaurant_id: number;
  name: string;
  category: string;
  description: string;
  price: number;
  is_vegetarian: boolean;
  is_popular: boolean;
  prep_complexity: number;
  calories: number;
  image_url: string;
}

export interface Restaurant {
  id: number;
  name: string;
  cuisine: string;
  description: string;
  rating: number;
  review_count: number;
  avg_prep_time_min: number;
  delivery_fee: number;
  price_tier: string;
  is_open: boolean;
  is_featured: boolean;
  neighborhood: string;
  address: string;
  latitude: number;
  longitude: number;
  image_url: string;
  cover_image_url: string;
  current_kitchen_workload: number;
  estimated_delivery_min: number;
}

export interface NearbyRestaurant {
  id: string;
  partner_id: number | null;
  name: string;
  cuisine: string;
  category_tag: string;
  description: string;
  rating: number | null;
  review_count: number | null;
  avg_prep_time_min: number | null;
  delivery_fee: number | null;
  price_tier: string | null;
  is_open: boolean | null;
  is_verified_partner: boolean;
  ordering_enabled: boolean;
  source: string;
  website: string | null;
  neighborhood: string;
  address: string;
  latitude: number;
  longitude: number;
  distance_km: number;
  estimated_delivery_min: number | null;
  image_url: string | null;
  has_vegetarian_options: boolean;
}

export interface NearbyDiscoveryResponse {
  center: { latitude: number; longitude: number };
  radius_km: number;
  total_count: number;
  verified_partner_count: number;
  discovered_osm_count: number;
  available_cuisines: string[];
  osm_provider: DataFreshnessEntry;
  restaurants: NearbyRestaurant[];
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: "customer" | "driver" | "restaurant" | "admin";
  linked_driver_id: number | null;
  linked_restaurant_id: number | null;
}

export interface ReviewItem {
  author: string;
  rating: number;
  date: string;
  comment: string;
}

export interface RestaurantDetail extends Restaurant {
  menu: MenuItem[];
  reviews: ReviewItem[];
}

export interface CartItem {
  id: number;
  menu_item_id: number;
  restaurant_id: number;
  restaurant_name: string;
  item_name: string;
  image_url: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface CartSummary {
  session_id: string;
  restaurant_id: number | null;
  restaurant_name: string | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
}

export interface GeocodeCandidate {
  formatted_address: string;
  neighborhood: string;
  latitude: number;
  longitude: number;
}

export interface ConfirmedLocation {
  id?: number;
  formatted_address: string;
  neighborhood: string;
  latitude: number;
  longitude: number;
  accuracy_m?: number | null;
  selection_method: "gps" | "manual";
  provider: string;
}

export interface MapLibreConfig {
  provider: string;
  is_live: boolean;
  tile_url: string;
  traffic_tile_url: string | null;
  attribution: string;
  max_zoom: number;
}

export interface OrderItem {
  id: number;
  menu_item_id: number;
  item_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface DataFreshnessEntry {
  provider?: string;
  is_live?: boolean;
  freshness_status?: string;
  fetched_at?: string;
  mode?: string;
}

export interface Order {
  id: number;
  order_code: string;
  restaurant_id: number;
  restaurant_name: string;
  restaurant_image: string;
  driver_id: number;
  driver_name: string;
  driver_vehicle: string;
  driver_rating: number;
  customer_name: string;
  contact_phone: string;
  delivery_address: string;
  neighborhood: string;
  order_notes?: string;
  payment_method: string;
  payment_status: string;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total_amount: number;
  status: string;
  stage_index: number;
  stage_progress: number;
  tracking_mode: string;
  distance_km: number;
  remaining_distance_km: number;
  route_distance_km: number;
  travel_time_min: number;
  freeflow_travel_time_min: number;
  congestion_ratio: number;
  average_speed_kmh: number;
  traffic_incident_count: number;
  traffic_level: string;
  weather_condition: string;
  temperature_c: number;
  rainfall_mm: number;
  humidity: number;
  wind_speed_kmh: number;
  kitchen_workload: number;
  prep_progress_pct: number;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_lat: number;
  dropoff_lng: number;
  driver_lat: number;
  driver_lng: number;
  route_geometry: [number, number][];
  data_freshness: Record<string, DataFreshnessEntry>;
  initial_eta_min: number;
  initial_p10_min: number;
  initial_p90_min: number;
  current_remaining_eta_min: number;
  current_p10_min: number;
  current_p90_min: number;
  elapsed_min: number;
  actual_delivery_min: number | null;
  expected_arrival_window: string;
  expected_arrival_time: string;
  placed_at: string;
  updated_at: string;
  delivered_at: string | null;
  items: OrderItem[];
}

export interface TrackingStage {
  index: number;
  name: string;
  completed: boolean;
  current: boolean;
  timestamp: string | null;
  note: string | null;
}

export interface TrackingEvent {
  id: number;
  event_type: string;
  stage_name: string;
  description: string;
  reason: string;
  previous_eta_min: number;
  new_eta_min: number;
  delta_min: number;
  event_time_label: string;
  elapsed_min: number;
}

export interface EtaHistoryPoint {
  id: number;
  step_index: number;
  elapsed_min: number;
  remaining_eta_min: number;
  projected_total_eta_min: number;
  p10_min: number;
  p90_min: number;
  label: string;
  delta_from_prev_min: number;
}

export interface OrderTrackResponse {
  order: Order;
  stages: TrackingStage[];
  latest_change: {
    previous_eta_min: number;
    current_eta_min: number;
    delta_min: number;
    reason: string;
    event_type: string;
    updated_at?: string;
  } | null;
  route: {
    is_simulated: boolean;
    tracking_mode: string;
    label: string;
    pickup: { lat: number; lng: number; name: string };
    dropoff: { lat: number; lng: number; address: string };
    driver: { lat: number; lng: number; name: string };
    geometry: [number, number][];
    progress_pct: number;
  };
  intelligence: {
    traffic_level: string;
    congestion_ratio: number;
    average_speed_kmh: number;
    traffic_incident_count: number;
    weather_condition: string;
    temperature_c: number;
    rainfall_mm: number;
    humidity: number;
    wind_speed_kmh: number;
    route_distance_km: number;
    remaining_distance_km: number;
    travel_time_min: number;
    freeflow_travel_time_min: number;
    restaurant_status: string;
    prep_progress_pct: number;
    kitchen_workload_pct: number;
    driver_status: string;
    data_freshness: Record<string, DataFreshnessEntry>;
  };
  events: TrackingEvent[];
  eta_history: EtaHistoryPoint[];
}

export interface FactorContribution {
  factor: string;
  impact_min: number;
  direction: "delay" | "faster" | "neutral";
}

export interface DeliveryReport {
  order_id: number;
  order_code: string;
  restaurant_name: string;
  driver_name: string;
  delivery_address: string;
  initial_predicted_eta_min: number;
  final_predicted_eta_min: number;
  actual_delivery_time_min: number;
  prediction_error_min: number;
  abs_error_min: number;
  within_initial_interval: boolean;
  initial_window_label: string;
  final_window_label: string;
  prep_duration_min: number;
  delivery_duration_min: number;
  total_journey_duration_min: number;
  factor_contributions: FactorContribution[];
  eta_evolution: EtaHistoryPoint[];
  events: TrackingEvent[];
  summary_text: string;
}

export interface DriverSummary {
  id: number;
  name: string;
  vehicle_type: string;
  rating: number;
  experience_months: number;
  avg_speed_kmh: number;
  on_time_rate: number;
}

export interface PredictRequestPayload {
  restaurant_id: number;
  driver_id: number;
  distance_km: number;
  base_prep_time_min: number;
  kitchen_workload: number;
  prep_remaining_ratio: number;
  order_item_count: number;
  order_complexity: number;
  driver_experience_months: number;
  driver_avg_speed_kmh: number;
  driver_on_time_rate: number;
  traffic_level: "Low" | "Moderate" | "High" | "Severe";
  weather_condition: "Clear" | "Overcast" | "Light Rain" | "Heavy Rain" | "Foggy";
  time_of_day: "Morning" | "Lunch Peak" | "Afternoon" | "Dinner Peak" | "Late Night";
  is_weekend: number;
  stage_progress: number;
}

export interface PredictResponse {
  p10_min: number;
  p50_min: number;
  p90_min: number;
  uncertainty_width_min: number;
  model_version: string;
  latency_ms: number;
  expected_window_text: string;
}

export interface ExplainResponse {
  predicted_p50_min: number;
  base_value_min: number;
  method: string;
  contributions: FactorContribution[];
  summary: string;
}
