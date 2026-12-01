import type {
  AuthUser,
  CartSummary,
  ConfirmedLocation,
  DeliveryReport,
  DriverSummary,
  ExplainResponse,
  GeocodeCandidate,
  MapLibreConfig,
  MenuItem,
  NearbyDiscoveryResponse,
  Order,
  OrderTrackResponse,
  PredictRequestPayload,
  PredictResponse,
  Restaurant,
  RestaurantDetail,
} from "../types";

const API_BASE = import.meta.env.VITE_API_URL || "/api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errData = await res.json();
      if (errData?.detail) {
        message = typeof errData.detail === "string" ? errData.detail : JSON.stringify(errData.detail);
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    request<{
      status: string;
      ml_model_loaded: boolean;
      model_version: string;
      driver_tracking_mode: string;
      tomtom_configured: boolean;
    }>("/health"),

  // Maps, Geocoding & Providers
  getMapConfig: () => request<MapLibreConfig>("/maps/config"),
  geocode: (query: string) =>
    request<{ query: string; provider: string; is_live: boolean; results: GeocodeCandidate[] }>(
      `/maps/geocode?q=${encodeURIComponent(query)}`
    ),
  reverseGeocode: (lat: number, lng: number) =>
    request<GeocodeCandidate & { provider: string; is_live: boolean }>(
      `/maps/reverse-geocode?lat=${lat}&lng=${lng}`
    ),
  confirmLocation: (payload: ConfirmedLocation & { session_id?: string }) =>
    request<ConfirmedLocation & { id: number }>("/locations/confirm", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getProvidersHealth: () => request<any>("/providers/health"),

  listRestaurants: (params?: {
    cuisine?: string;
    min_rating?: number;
    max_delivery_time?: number;
    price_tier?: string;
    search?: string;
    featured?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params?.cuisine && params.cuisine !== "All") qs.set("cuisine", params.cuisine);
    if (params?.min_rating) qs.set("min_rating", String(params.min_rating));
    if (params?.max_delivery_time) qs.set("max_delivery_time", String(params.max_delivery_time));
    if (params?.price_tier && params.price_tier !== "all") qs.set("price_tier", params.price_tier);
    if (params?.search) qs.set("search", params.search);
    if (params?.featured !== undefined) qs.set("featured", String(params.featured));
    const q = qs.toString();
    return request<Restaurant[]>(`/restaurants${q ? `?${q}` : ""}`);
  },

  discoverNearbyRestaurants: (params: {
    lat: number;
    lng: number;
    radius_km?: number;
    cuisine?: string;
    min_rating?: number;
    max_delivery_time?: number;
    vegetarian_only?: boolean;
    verified_only?: boolean;
    search?: string;
    sort_by?: "relevance" | "nearest" | "fastest" | "rating" | "delivery_fee";
    include_osm?: boolean;
  }) => {
    const qs = new URLSearchParams();
    qs.set("lat", String(params.lat));
    qs.set("lng", String(params.lng));
    qs.set("radius_km", String(params.radius_km ?? 5));
    if (params.cuisine && params.cuisine !== "All") qs.set("cuisine", params.cuisine);
    if (params.min_rating) qs.set("min_rating", String(params.min_rating));
    if (params.max_delivery_time) qs.set("max_delivery_time", String(params.max_delivery_time));
    if (params.vegetarian_only) qs.set("vegetarian_only", "true");
    if (params.verified_only) qs.set("verified_only", "true");
    if (params.search) qs.set("search", params.search);
    if (params.sort_by) qs.set("sort_by", params.sort_by);
    if (params.include_osm !== undefined) qs.set("include_osm", String(params.include_osm));
    return request<NearbyDiscoveryResponse>(`/restaurants/nearby?${qs.toString()}`);
  },

  seedNearbyPartner: (
    payload: {
      latitude: number;
      longitude: number;
      name?: string;
      cuisine?: string;
      address?: string;
    },
    token?: string | null
  ) =>
    request<Restaurant>("/partners/seed-nearby", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: JSON.stringify(payload),
    }),

  login: (email: string, password: string) =>
    request<{ access_token: string; token_type: string; user: AuthUser }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  exportAdminData: (token: string) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    request<any>("/admin/export-data", {
      headers: { Authorization: `Bearer ${token}` },
    }),

  getRestaurant: (id: number) => request<RestaurantDetail>(`/restaurants/${id}`),
  getMenu: (restaurantId: number) => request<MenuItem[]>(`/menu/${restaurantId}`),

  getCart: (sessionId = "default") => request<CartSummary>(`/cart?session_id=${encodeURIComponent(sessionId)}`),
  addToCart: (menuItemId: number, quantity = 1, sessionId = "default") =>
    request<CartSummary>("/cart/items", {
      method: "POST",
      body: JSON.stringify({ menu_item_id: menuItemId, quantity, session_id: sessionId }),
    }),
  updateCartItem: (cartItemId: number, quantity: number, sessionId = "default") =>
    request<CartSummary>(`/cart/items/${cartItemId}?session_id=${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    }),
  removeCartItem: (cartItemId: number, sessionId = "default") =>
    request<CartSummary>(`/cart/items/${cartItemId}?session_id=${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    }),
  clearCart: (sessionId = "default") =>
    request<CartSummary>(`/cart?session_id=${encodeURIComponent(sessionId)}`, { method: "DELETE" }),

  listOrders: () => request<Order[]>("/orders"),
  getOrder: (orderId: number) => request<Order>(`/orders/${orderId}`),
  createOrder: (payload: {
    session_id?: string;
    customer_name: string;
    contact_phone: string;
    delivery_address: string;
    neighborhood: string;
    order_notes?: string;
    latitude?: number;
    longitude?: number;
    accuracy_m?: number | null;
    selection_method?: "gps" | "manual";
    delivery_location_id?: number;
    payment_method: "Cash on Delivery" | "Demo Online Payment";
  }) =>
    request<Order>("/orders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  trackOrder: (orderId: number) => request<OrderTrackResponse>(`/orders/${orderId}/track`),
  refreshOrderEta: (orderId: number) =>
    request<OrderTrackResponse>(`/orders/${orderId}/refresh-eta`, { method: "POST" }),
  getOrderHistory: (orderId: number) => request<OrderTrackResponse["eta_history"]>(`/orders/${orderId}/eta-history`),
  getOrderReport: (orderId: number) => request<DeliveryReport>(`/orders/${orderId}/report`),

  // Driver & Restaurant Operations
  listDrivers: () => request<DriverSummary[]>("/drivers"),
  getDriverOrders: (driverId: number) => request<Order[]>(`/drivers/${driverId}/orders`),
  postDriverLocation: (payload: {
    driver_id: number;
    order_id: number;
    latitude: number;
    longitude: number;
    accuracy_m?: number | null;
    tracking_mode: "gps" | "simulated";
  }) =>
    request<{ order_id: number; remaining_distance_km: number }>("/drivers/location", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  driverOrderAction: (
    orderId: number,
    driverId: number,
    action: "accept" | "reject" | "arrived_restaurant" | "confirm_pickup" | "start_delivery" | "mark_arriving" | "complete_delivery"
  ) =>
    request<OrderTrackResponse>(`/drivers/orders/${orderId}/action`, {
      method: "POST",
      body: JSON.stringify({ driver_id: driverId, action }),
    }),
  restaurantOrderAction: (
    orderId: number,
    payload: {
      action: "accepted" | "preparing" | "food_ready" | "handed_to_driver";
      prep_progress_pct?: number;
      kitchen_workload?: number;
    }
  ) =>
    request<OrderTrackResponse>(`/restaurant/orders/${orderId}/action`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getTrackingMode: () => request<{ mode: "simulated" | "gps" }>("/admin/tracking-mode"),
  setTrackingMode: (mode: "simulated" | "gps") =>
    request<{ mode: "simulated" | "gps"; updated_active_orders: number }>("/admin/tracking-mode", {
      method: "POST",
      body: JSON.stringify({ mode }),
    }),

  simulateEvent: (
    orderId: number,
    eventType:
      | "advance_stage"
      | "traffic_deterioration"
      | "rainfall_increase"
      | "prep_delay"
      | "driver_delay"
      | "traffic_improvement"
      | "complete_delivery"
  ) =>
    request<OrderTrackResponse>("/simulate", {
      method: "POST",
      body: JSON.stringify({ order_id: orderId, event_type: eventType }),
    }),

  predictEta: (payload: PredictRequestPayload) =>
    request<PredictResponse>("/predict", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  explainEta: (payload: PredictRequestPayload) =>
    request<ExplainResponse>("/explain", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getAnalytics: () => request<any>("/analytics"),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getModelMetrics: () => request<any>("/model/metrics"),
  resetDemoData: () => request<{ status: string; message: string }>("/admin/reset-demo", { method: "POST" }),
};
