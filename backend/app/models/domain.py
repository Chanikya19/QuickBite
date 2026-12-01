"""SQLModel database models for QuickBite domain, geospatial snapshots, ML predictions, and telemetry."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional
from sqlmodel import Field, SQLModel


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class User(SQLModel, table=True):
    __tablename__ = "users"

    id: Optional[int] = Field(default=None, primary_key=True)
    email: str = Field(index=True, unique=True)
    full_name: str
    role: str = Field(default="customer", index=True)  # "customer" | "driver" | "restaurant" | "admin"
    password_hash: str
    linked_driver_id: Optional[int] = None
    linked_restaurant_id: Optional[int] = None
    created_at: datetime = Field(default_factory=utc_now)


class Customer(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    phone: str
    email: str
    default_address: str
    neighborhood: str
    latitude: float = 37.7749
    longitude: float = -122.4194


class Restaurant(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(index=True)
    cuisine: str = Field(index=True)
    description: str
    rating: float
    review_count: int
    avg_prep_time_min: int
    delivery_fee: float
    price_tier: str  # "$", "$$", "$$$"
    is_open: bool = True
    is_featured: bool = False
    is_verified_partner: bool = True
    delivery_radius_km: float = 12.0
    source: str = "partner_registry"
    website: Optional[str] = None
    neighborhood: str
    address: str
    latitude: float
    longitude: float
    image_url: str
    cover_image_url: str
    current_kitchen_workload: float = 0.45


class RestaurantLocation(SQLModel, table=True):
    __tablename__ = "restaurantlocations"

    id: Optional[int] = Field(default=None, primary_key=True)
    restaurant_id: int = Field(foreign_key="restaurant.id", index=True)
    address: str
    neighborhood: str
    latitude: float = Field(index=True)
    longitude: float = Field(index=True)
    delivery_radius_km: float = 12.0
    updated_at: datetime = Field(default_factory=utc_now)


class MenuCategory(SQLModel, table=True):
    __tablename__ = "menucategories"

    id: Optional[int] = Field(default=None, primary_key=True)
    restaurant_id: int = Field(foreign_key="restaurant.id", index=True)
    name: str
    sort_order: int = 0


class MenuItem(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    restaurant_id: int = Field(foreign_key="restaurant.id", index=True)
    name: str
    category: str
    description: str
    price: float
    is_vegetarian: bool = False
    is_popular: bool = False
    prep_complexity: float = 1.5
    calories: int = 520
    image_url: str


class Driver(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    phone: str
    vehicle_type: str
    rating: float
    experience_months: int
    avg_speed_kmh: float
    on_time_rate: float
    is_available: bool = True


class CartItem(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    session_id: str = Field(default="default", index=True)
    restaurant_id: int = Field(foreign_key="restaurant.id")
    menu_item_id: int = Field(foreign_key="menuitem.id")
    quantity: int = 1
    unit_price: float
    created_at: datetime = Field(default_factory=utc_now)


class DeliveryLocation(SQLModel, table=True):
    __tablename__ = "deliverylocations"

    id: Optional[int] = Field(default=None, primary_key=True)
    session_id: str = Field(default="default", index=True)
    formatted_address: str
    neighborhood: str = "Midtown Central"
    latitude: float
    longitude: float
    accuracy_m: Optional[float] = None
    selection_method: str = "manual"  # "gps" | "manual"
    provider: str = "local_fallback"
    confirmed_at: datetime = Field(default_factory=utc_now)


class Order(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    order_code: str = Field(index=True, unique=True)
    customer_id: int = Field(foreign_key="customer.id")
    restaurant_id: int = Field(foreign_key="restaurant.id", index=True)
    driver_id: int = Field(foreign_key="driver.id", index=True)
    delivery_location_id: Optional[int] = Field(default=None, foreign_key="deliverylocations.id")

    customer_name: str
    contact_phone: str
    delivery_address: str
    neighborhood: str
    order_notes: Optional[str] = None
    payment_method: str
    payment_status: str = "Paid (Demo)"

    subtotal: float
    delivery_fee: float
    taxes: float
    total_amount: float

    # Live status & 8-stage lifecycle
    status: str = Field(default="Order placed", index=True)
    stage_index: int = 0  # 0..7 across the 8 lifecycle stages
    stage_progress: float = 0.0  # 0.0..1.0
    tracking_mode: str = "simulated"  # "simulated" | "gps"

    # Real-time route, traffic, weather & kitchen features for DNN v2
    distance_km: float
    remaining_distance_km: float
    route_distance_km: float = 0.0
    travel_time_min: float = 0.0
    freeflow_travel_time_min: float = 0.0
    congestion_ratio: float = 1.0
    average_speed_kmh: float = 28.0
    traffic_incident_count: int = 0

    kitchen_workload: float
    prep_remaining_ratio: float = 1.0
    order_item_count: int
    order_complexity: float
    traffic_level: str = "Moderate"
    traffic_multiplier: float = 1.28
    weather_condition: str = "Clear"
    weather_severity: float = 0.0
    temperature_c: float = 20.0
    rainfall_mm: float = 0.0
    humidity: float = 55.0
    wind_speed_kmh: float = 10.0
    time_of_day: str = "Dinner Peak"
    is_peak_hour: int = 1
    is_weekend: int = 0

    # Coordinates & route geometry
    pickup_lat: float
    pickup_lng: float
    dropoff_lat: float
    dropoff_lng: float
    driver_lat: float
    driver_lng: float
    route_geometry_json: str = "[]"
    data_freshness_json: str = "{}"

    # Restaurant prep timestamps
    restaurant_accepted_at: Optional[datetime] = None
    prep_started_at: Optional[datetime] = None
    prep_progress_pct: int = 0
    food_ready_at: Optional[datetime] = None
    handed_to_driver_at: Optional[datetime] = None

    # ETA & timing tracking
    initial_eta_min: float
    initial_p10_min: float
    initial_p90_min: float
    current_remaining_eta_min: float
    current_p10_min: float
    current_p90_min: float
    elapsed_min: float = 0.0
    actual_delivery_min: Optional[float] = None
    prep_duration_min: Optional[float] = None

    placed_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)
    delivered_at: Optional[datetime] = None


class OrderItem(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: int = Field(foreign_key="order.id", index=True)
    menu_item_id: int = Field(foreign_key="menuitem.id")
    item_name: str
    quantity: int
    unit_price: float
    line_total: float


class RouteSnapshot(SQLModel, table=True):
    __tablename__ = "routesnapshots"

    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: Optional[int] = Field(default=None, foreign_key="order.id", index=True)
    origin_lat: float
    origin_lng: float
    dest_lat: float
    dest_lng: float
    route_distance_km: float
    travel_time_min: float
    freeflow_travel_time_min: float
    geometry_json: str
    provider: str
    is_live: bool = False
    freshness_status: str = "unavailable_fallback"
    fetched_at: datetime = Field(default_factory=utc_now, index=True)


class TrafficSnapshot(SQLModel, table=True):
    __tablename__ = "trafficsnapshots"

    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: Optional[int] = Field(default=None, foreign_key="order.id", index=True)
    congestion_ratio: float
    average_speed_kmh: float
    freeflow_speed_kmh: float = 40.0
    traffic_level: str
    traffic_incident_count: int = 0
    incidents_json: str = "[]"
    provider: str
    is_live: bool = False
    freshness_status: str = "unavailable_fallback"
    fetched_at: datetime = Field(default_factory=utc_now, index=True)


class WeatherSnapshot(SQLModel, table=True):
    __tablename__ = "weathersnapshots"

    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: Optional[int] = Field(default=None, foreign_key="order.id", index=True)
    latitude: float
    longitude: float
    temperature_c: float
    rainfall_mm: float
    humidity: float
    wind_speed_kmh: float
    weather_code: int = 0
    weather_condition: str
    weather_severity: float
    forecast_hour: Optional[str] = None
    provider: str = "open_meteo"
    is_live: bool = True
    freshness_status: str = "live"  # "live" | "cached" | "fallback"
    fetched_at: datetime = Field(default_factory=utc_now, index=True)


class DriverLocation(SQLModel, table=True):
    __tablename__ = "driverlocations"

    id: Optional[int] = Field(default=None, primary_key=True)
    driver_id: int = Field(foreign_key="driver.id", index=True)
    order_id: int = Field(foreign_key="order.id", index=True)
    latitude: float
    longitude: float
    accuracy_m: Optional[float] = None
    delivery_status: str
    tracking_mode: str = "simulated"  # "gps" | "simulated"
    recorded_at: datetime = Field(default_factory=utc_now, index=True)


class ETAUpdate(SQLModel, table=True):
    __tablename__ = "etaupdates"

    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: int = Field(foreign_key="order.id", index=True)
    previous_remaining_eta_min: float
    new_remaining_eta_min: float
    delta_min: float
    p10_min: float
    p50_min: float
    p90_min: float
    reason: str
    trigger_source: str
    model_version: str
    latency_ms: float
    data_freshness_json: str = "{}"
    created_at: datetime = Field(default_factory=utc_now, index=True)


class DeliveryEvent(SQLModel, table=True):
    __tablename__ = "deliveryevents"

    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: int = Field(foreign_key="order.id", index=True)
    actor: str  # "system" | "restaurant" | "driver" | "customer" | "background_scheduler"
    event_type: str
    stage_name: str
    description: str
    metadata_json: str = "{}"
    created_at: datetime = Field(default_factory=utc_now, index=True)


class ProviderRequestLog(SQLModel, table=True):
    __tablename__ = "providerrequestlogs"

    id: Optional[int] = Field(default=None, primary_key=True)
    provider: str = Field(index=True)  # "tomtom" | "open_meteo" | "nominatim_fallback"
    endpoint: str
    status_code: Optional[int] = None
    success: bool = True
    cache_hit: bool = False
    latency_ms: float = 0.0
    error_message: Optional[str] = None
    created_at: datetime = Field(default_factory=utc_now, index=True)


class Prediction(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: Optional[int] = Field(default=None, foreign_key="order.id", index=True)
    order_code: Optional[str] = None
    trigger_source: str
    model_version: str
    latency_ms: float
    p10_min: float
    p50_min: float
    p90_min: float
    total_projected_min: float
    features_json: str
    shap_json: str
    data_freshness_json: str = "{}"
    created_at: datetime = Field(default_factory=utc_now)


class TrackingEvent(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: int = Field(foreign_key="order.id", index=True)
    event_type: str
    stage_name: str
    description: str
    reason: str
    previous_eta_min: float
    new_eta_min: float
    delta_min: float
    event_time_label: str
    elapsed_min: float
    created_at: datetime = Field(default_factory=utc_now)


class EtaHistory(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: int = Field(foreign_key="order.id", index=True)
    step_index: int
    elapsed_min: float
    remaining_eta_min: float
    projected_total_eta_min: float
    p10_min: float
    p90_min: float
    label: str
    delta_from_prev_min: float = 0.0
    created_at: datetime = Field(default_factory=utc_now)


class DriverAssignment(SQLModel, table=True):
    __tablename__ = "driverassignments"

    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: int = Field(foreign_key="order.id", index=True)
    driver_id: int = Field(foreign_key="driver.id", index=True)
    status: str = "assigned"  # "assigned" | "accepted" | "rejected" | "completed"
    driver_to_restaurant_km: float = 1.2
    assigned_at: datetime = Field(default_factory=utc_now)
    responded_at: Optional[datetime] = None


class ETARequest(SQLModel, table=True):
    __tablename__ = "etarequests"

    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: Optional[int] = Field(default=None, foreign_key="order.id", index=True)
    trigger_source: str
    features_json: str
    requested_at: datetime = Field(default_factory=utc_now)


class ModelVersion(SQLModel, table=True):
    __tablename__ = "modelversions"

    id: Optional[int] = Field(default=None, primary_key=True)
    version: str = Field(index=True, unique=True)
    architecture: str
    mae: float
    rmse: float
    r2: float
    mape_pct: float
    p10_p90_coverage_pct: float
    is_active: bool = True
    trained_at: datetime = Field(default_factory=utc_now)


class DeliveryReport(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: int = Field(foreign_key="order.id", unique=True, index=True)
    order_code: str
    initial_predicted_eta_min: float
    final_predicted_eta_min: float
    actual_delivery_time_min: float
    prediction_error_min: float
    abs_error_min: float
    within_initial_interval: bool
    initial_window_label: str
    final_window_label: str
    prep_duration_min: float
    delivery_duration_min: float
    total_journey_duration_min: float
    factor_contributions_json: str
    summary_text: str
    created_at: datetime = Field(default_factory=utc_now)
