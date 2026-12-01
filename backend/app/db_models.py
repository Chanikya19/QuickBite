"""Complete SQLModel relational schema for QuickBite ETA with indexes, provenance, and timestamps."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Index
from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(SQLModel, table=True):
    __tablename__ = "users"

    id: Optional[int] = Field(default=None, primary_key=True)
    email: str = Field(index=True, unique=True)
    password_hash: str
    role: str = Field(default="customer", index=True)  # admin | partner | customer
    display_name: str
    partner_restaurant_id: Optional[str] = Field(default=None, foreign_key="restaurants.id")
    created_at: datetime = Field(default_factory=utcnow)


class CustomerLocation(SQLModel, table=True):
    __tablename__ = "customer_locations"

    id: Optional[int] = Field(default=None, primary_key=True)
    session_id: str = Field(index=True)
    label: str
    latitude: float
    longitude: float
    source: str = "manual_search"  # geolocation | manual_search | map_pick | last_location
    created_at: datetime = Field(default_factory=utcnow)


class Restaurant(SQLModel, table=True):
    __tablename__ = "restaurants"
    __table_args__ = (
        Index("ix_restaurants_lat_lon", "latitude", "longitude"),
    )

    id: str = Field(primary_key=True)  # e.g. "osm-node-123" or "partner-1"
    osm_id: Optional[str] = Field(default=None, index=True)
    name: str = Field(index=True)
    brand: Optional[str] = None
    category_tag: str = "restaurant"  # amenity/shop type
    cuisine_raw: Optional[str] = None
    cuisine_group: str = Field(default="other", index=True)
    cuisine_provenance: str = "derived"
    address: Optional[str] = None
    latitude: float = Field(index=True)
    longitude: float = Field(index=True)
    phone: Optional[str] = None
    website: Optional[str] = None
    official_menu_url: Optional[str] = None
    opening_hours_raw: Optional[str] = None
    image_url: Optional[str] = None
    image_attribution: Optional[str] = None
    diet_vegetarian: Optional[bool] = None
    diet_vegan: Optional[bool] = None
    outdoor_seating: Optional[bool] = None

    # Provenance & verification
    data_provenance: str = Field(default="osm", index=True)  # osm | partner | admin | sample | derived
    verification_status: str = Field(default="unverified")  # verified | unverified
    is_partner: bool = Field(default=False, index=True)
    rating: Optional[float] = None  # Only populated from partner/admin data; never invented for OSM
    base_prep_time_min: Optional[float] = None  # Only when verified by partner/admin
    prep_time_source: str = Field(default="assumed")  # verified | assumed

    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class RestaurantDataSource(SQLModel, table=True):
    __tablename__ = "restaurant_data_sources"

    id: Optional[int] = Field(default=None, primary_key=True)
    restaurant_id: str = Field(foreign_key="restaurants.id", index=True)
    source_name: str  # openstreetmap_overpass | partner_portal | admin_seed
    external_ref: Optional[str] = None
    raw_tags_json: Optional[str] = None
    fetched_at: datetime = Field(default_factory=utcnow)


class DeliveryAvailability(SQLModel, table=True):
    __tablename__ = "delivery_availability"

    id: Optional[int] = Field(default=None, primary_key=True)
    restaurant_id: str = Field(foreign_key="restaurants.id", unique=True, index=True)
    status_code: str = Field(default="unavailable")  # partner_verified | osm_reported | unavailable | dine_in_only | pickup_only
    status_label: str = Field(default="Not integrated with QuickBite ETA")
    delivery_supported: Optional[bool] = None
    takeaway_supported: Optional[bool] = None
    drive_through_supported: Optional[bool] = None
    data_provenance: str = "osm"
    verification_status: str = "unverified"
    updated_at: datetime = Field(default_factory=utcnow)


class RestaurantMenu(SQLModel, table=True):
    __tablename__ = "restaurant_menus"

    id: Optional[int] = Field(default=None, primary_key=True)
    restaurant_id: str = Field(foreign_key="restaurants.id", index=True)
    menu_source: str = "unavailable"  # partner_verified | admin_link | sample_template | unavailable
    verification_status: str = "unverified"
    official_menu_url: Optional[str] = None
    updated_at: datetime = Field(default_factory=utcnow)


class MenuCategory(SQLModel, table=True):
    __tablename__ = "menu_categories"

    id: Optional[int] = Field(default=None, primary_key=True)
    menu_id: int = Field(foreign_key="restaurant_menus.id", index=True)
    name: str
    sort_order: int = 0


class MenuItem(SQLModel, table=True):
    __tablename__ = "menu_items"

    id: str = Field(primary_key=True)
    restaurant_id: str = Field(foreign_key="restaurants.id", index=True)
    category_id: Optional[int] = Field(default=None, foreign_key="menu_categories.id")
    category_name: str
    name: str
    description: Optional[str] = None
    image_url: Optional[str] = None
    price: Optional[float] = None  # Never invented for sample menus
    currency: str = "USD"
    is_vegetarian: Optional[bool] = None
    is_available: Optional[bool] = None  # Never marked currently available for unverified sample items
    prep_complexity: float = 1.0
    data_provenance: str = "partner"  # partner | admin | sample
    verification_status: str = "verified"  # verified | unverified
    updated_at: datetime = Field(default_factory=utcnow)


class Driver(SQLModel, table=True):
    __tablename__ = "drivers"

    id: int = Field(primary_key=True)
    name: str
    rating: float
    experience_months: int
    vehicle_type: str  # bike | scooter | car
    deliveries_count: int
    on_time_rate: float
    historical_avg_delivery_min: float
    is_simulated_fleet: bool = True
    created_at: datetime = Field(default_factory=utcnow)


class TrafficSnapshot(SQLModel, table=True):
    __tablename__ = "traffic_snapshots"

    id: Optional[int] = Field(default=None, primary_key=True)
    latitude: float
    longitude: float
    source: str  # live | modelled
    provider: str  # tomtom_traffic | time_of_day_prior
    current_speed_kmh: float
    free_flow_speed_kmh: float
    traffic_delay_ratio: float
    congestion_label: str
    fetched_at: datetime = Field(default_factory=utcnow)


class WeatherSnapshot(SQLModel, table=True):
    __tablename__ = "weather_snapshots"

    id: Optional[int] = Field(default=None, primary_key=True)
    grid_lat: float = Field(index=True)
    grid_lon: float = Field(index=True)
    provider: str = "open_meteo"
    temperature_c: float
    precipitation_mm: float
    wind_speed_kmh: float
    weather_code: int
    weather_code_group: str
    timezone_name: str = "UTC"
    fetched_at: datetime = Field(default_factory=utcnow)


class ModelVersion(SQLModel, table=True):
    __tablename__ = "model_versions"

    id: Optional[int] = Field(default=None, primary_key=True)
    version: str = Field(unique=True, index=True)
    architecture_summary: str
    mae: float
    rmse: float
    r2: float
    mape: float
    coverage_pct: float
    data_source_label: str = "Synthetic data"
    created_at: datetime = Field(default_factory=utcnow)


class ETARequest(SQLModel, table=True):
    __tablename__ = "eta_requests"

    id: str = Field(primary_key=True)
    restaurant_id: str = Field(foreign_key="restaurants.id", index=True)
    restaurant_name: str
    mode: str  # mode_a_partner | mode_b_research
    customer_lat: float
    customer_lon: float
    num_items: int
    order_size_class: str
    route_provider: str
    road_distance_km: float
    route_duration_free_flow_min: float
    traffic_snapshot_id: Optional[int] = Field(default=None, foreign_key="traffic_snapshots.id")
    weather_snapshot_id: Optional[int] = Field(default=None, foreign_key="weather_snapshots.id")
    features_json: str
    created_at: datetime = Field(default_factory=utcnow)


class ETAPrediction(SQLModel, table=True):
    __tablename__ = "eta_predictions"

    id: Optional[int] = Field(default=None, primary_key=True)
    eta_request_id: str = Field(foreign_key="eta_requests.id", index=True)
    model_version: str
    p10_min: float
    p50_min: float
    p90_min: float
    uncertainty_min: float
    confidence_label: str
    eta_story: str
    model_trust: str
    fallbacks_used_json: str
    provenance_json: str
    trace_steps_json: str
    shap_contributions_json: str
    suggestions_json: str
    created_at: datetime = Field(default_factory=utcnow)


class Order(SQLModel, table=True):
    __tablename__ = "orders"

    id: str = Field(primary_key=True)
    restaurant_id: str = Field(foreign_key="restaurants.id", index=True)
    restaurant_name: str
    customer_lat: float
    customer_lon: float
    customer_address_label: str
    eta_request_id: str = Field(foreign_key="eta_requests.id")
    is_simulated_workflow: bool = True
    stage: str = "Placed"  # Placed | Preparing | Picked up | On the way | Arriving | Delivered
    elapsed_min: float = 0.0
    initial_p10_min: float
    initial_p50_min: float
    initial_p90_min: float
    current_eta_min: int
    current_p10_min: int
    current_p90_min: int
    actual_delivery_min: Optional[float] = None
    subtotal: Optional[float] = None
    delivery_fee: Optional[float] = None
    service_fee: Optional[float] = None
    discount_amount: float = 0.0
    tip_amount: float = 0.0
    promo_code: Optional[str] = None
    total_amount: Optional[float] = None
    payment_method: str = "card_demo"
    payment_last4: Optional[str] = None
    payment_status: str = "paid_demo"
    delivery_instructions: Optional[str] = None
    recipient_name: Optional[str] = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class OrderItem(SQLModel, table=True):
    __tablename__ = "order_items"

    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: str = Field(foreign_key="orders.id", index=True)
    menu_item_id: str = Field(foreign_key="menu_items.id")
    item_name: str
    quantity: int
    unit_price: Optional[float] = None


class DriverAssignment(SQLModel, table=True):
    __tablename__ = "driver_assignments"

    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: str = Field(foreign_key="orders.id", index=True)
    driver_id: int = Field(foreign_key="drivers.id")
    courier_to_restaurant_km: float
    assigned_at: datetime = Field(default_factory=utcnow)


class DeliveryEvent(SQLModel, table=True):
    __tablename__ = "delivery_events"

    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: str = Field(foreign_key="orders.id", index=True)
    event_type: str
    stage: str
    elapsed_min: float
    previous_eta_min: int
    new_eta_min: int
    delta_min: int
    reason: str
    trace_steps_json: Optional[str] = None
    created_at: datetime = Field(default_factory=utcnow)


class ProviderHealthLog(SQLModel, table=True):
    __tablename__ = "provider_health_logs"

    id: Optional[int] = Field(default=None, primary_key=True)
    provider: str = Field(index=True)
    endpoint: str
    status_code: Optional[int] = None
    success: bool = Field(index=True)
    cache_hit: bool = False
    latency_ms: float = 0.0
    error_message: Optional[str] = None
    created_at: datetime = Field(default_factory=utcnow)


class DiscoveryCache(SQLModel, table=True):
    __tablename__ = "discovery_cache"
    __table_args__ = (
        Index("ix_discovery_cache_lat_lon", "latitude", "longitude"),
    )

    cache_key: str = Field(primary_key=True)
    latitude: float
    longitude: float
    radius_km: float
    provider: str
    payload_json: str
    expires_at: datetime = Field(index=True)
    created_at: datetime = Field(default_factory=utcnow)
