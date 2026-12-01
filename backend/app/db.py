"""SQLModel persistence models and SQLite engine for QuickBite."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from sqlmodel import Field, Session, SQLModel, create_engine

from backend.app.core.config import settings


class OrderRecord(SQLModel, table=True):
    __tablename__ = "orders"

    id: str = Field(primary_key=True)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    restaurant_id: int
    restaurant_name: str
    cuisine: str
    zone: str
    driver_id: int
    driver_name: str
    items_json: str
    num_items: int
    order_value: float
    complexity: float
    route_distance_km: float

    # Context conditions (mutable by simulator events)
    hour: int
    day_of_week: int
    traffic_level: str
    congestion_index: float
    weather_condition: str
    temperature_c: float
    rainfall_mm: float
    queue_length: float
    kitchen_load: float

    # Dynamic lifecycle & ETA state
    stage: str = "Placed"
    elapsed_min: float = 0.0
    initial_eta_min: int
    current_eta_min: int
    window_low_min: int
    window_high_min: int
    tier: str
    confidence: str
    reason: str
    actual_delivery_min: Optional[float] = None


class OrderTraceRecord(SQLModel, table=True):
    __tablename__ = "order_traces"

    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: str = Field(index=True)
    revision: int = 1
    trigger: str = "order_placed"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    p10_min: float
    p50_min: float
    p90_min: float
    total_duration_ms: float
    steps_json: str


class OrderEventRecord(SQLModel, table=True):
    __tablename__ = "order_events"

    id: Optional[int] = Field(default=None, primary_key=True)
    order_id: str = Field(index=True)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    event_type: str
    stage: str
    elapsed_min: float
    previous_eta_min: int
    new_eta_min: int
    delta_min: int
    reason: str


def _ensure_sqlite_dir() -> None:
    db_url = settings.database_url
    if db_url.startswith("sqlite:///"):
        db_path = Path(db_url.replace("sqlite:///", "", 1))
        db_path.parent.mkdir(parents=True, exist_ok=True)


engine = create_engine(
    settings.database_url,
    connect_args={"check_same_thread": False},
)


def init_db() -> None:
    _ensure_sqlite_dir()
    SQLModel.metadata.create_all(engine)


def get_session() -> Session:
    return Session(engine)
