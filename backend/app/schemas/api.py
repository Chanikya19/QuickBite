"""Pydantic v2 request and response schemas for QuickBite API."""

from __future__ import annotations

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


TrafficLiteral = Literal["Low", "Medium", "High", "Jam"]
WeatherLiteral = Literal["Clear", "Cloudy", "Rain", "Heavy rain", "Fog", "Storm"]
EventLiteral = Literal["traffic_worsens", "rain_starts", "prep_delay", "driver_delay"]


class OrderItemRequest(BaseModel):
    menu_item_id: str = Field(min_length=2, max_length=64)
    quantity: int = Field(ge=1, le=20)


class CreateOrderRequest(BaseModel):
    restaurant_id: int = Field(ge=1, le=100)
    zone: str = Field(min_length=2, max_length=64)
    items: list[OrderItemRequest] = Field(min_length=1, max_length=20)
    driver_id: Optional[int] = Field(default=None, ge=1, le=200)
    hour: int = Field(default=19, ge=0, le=23)
    day_of_week: int = Field(default=4, ge=0, le=6)
    traffic_level: TrafficLiteral = "Medium"
    weather_condition: WeatherLiteral = "Clear"
    kitchen_load: Optional[float] = Field(default=None, ge=0.1, le=2.0)
    queue_length: Optional[float] = Field(default=None, ge=0.0, le=35.0)
    payment_method: Literal["pay_on_delivery_demo"] = "pay_on_delivery_demo"


class AdvanceOrderRequest(BaseModel):
    elapsed_increment_min: Optional[float] = Field(default=None, ge=0.5, le=45.0)


class InjectEventRequest(BaseModel):
    event_type: EventLiteral
    elapsed_increment_min: float = Field(default=2.0, ge=0.0, le=20.0)


class WhatIfRequest(BaseModel):
    traffic_level: Optional[TrafficLiteral] = None
    weather_condition: Optional[WeatherLiteral] = None
    hour: Optional[int] = Field(default=None, ge=0, le=23)
    kitchen_load: Optional[float] = Field(default=None, ge=0.1, le=2.0)
    driver_id: Optional[int] = Field(default=None, ge=1, le=200)


class DriverDTO(BaseModel):
    id: int
    name: str
    age: int
    rating: float
    experience_months: int
    vehicle_type: str
    deliveries_count: int
    on_time_rate: float
    historical_avg_delivery_min: float


class MenuItemDTO(BaseModel):
    id: str
    name: str
    description: str
    price: float
    prep_complexity: float
    category: str


class RestaurantSummaryDTO(BaseModel):
    id: int
    name: str
    cuisine: str
    zone_name: str
    base_prep_time_min: float
    rating: float
    price_level: str
    route_distance_km: float
    eta_min: int
    window_low_min: int
    window_high_min: int
    eta_label: str
    tier: str


class RestaurantDetailDTO(RestaurantSummaryDTO):
    menu: list[MenuItemDTO]
    queue_length: float
    kitchen_load: float


class OrderEventDTO(BaseModel):
    id: int
    event_type: str
    stage: str
    elapsed_min: float
    previous_eta_min: int
    new_eta_min: int
    delta_min: int
    reason: str
    created_at: str


class OrderDTO(BaseModel):
    id: str
    created_at: str
    restaurant_id: int
    restaurant_name: str
    cuisine: str
    zone: str
    items: list[dict[str, Any]]
    num_items: int
    order_value: float
    complexity: float
    route_distance_km: float
    hour: int
    day_of_week: int
    traffic_level: str
    congestion_index: float
    weather_condition: str
    temperature_c: float
    rainfall_mm: float
    queue_length: float
    kitchen_load: float
    stage: str
    elapsed_min: float
    initial_eta_min: int
    current_eta_min: int
    window_low_min: int
    window_high_min: int
    eta_label: str
    tier: str
    confidence: str
    reason: str
    actual_delivery_min: Optional[float]
    is_model_reestimate: bool = True
    reestimate_note: str = "Model-based re-estimate (not live GPS)"
    driver: DriverDTO
    events: list[OrderEventDTO]
    latest_trace: Optional[dict[str, Any]] = None
