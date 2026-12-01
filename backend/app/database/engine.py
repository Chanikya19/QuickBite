"""SQLite database engine, session management, and idempotent schema migration."""

from __future__ import annotations

from sqlalchemy import text
from sqlmodel import Session, SQLModel, create_engine
from backend.app.core.config import settings

engine = create_engine(
    settings.database_url,
    echo=False,
    connect_args={"check_same_thread": False},
)

ORDER_MIGRATION_COLUMNS = [
    ("delivery_location_id", "INTEGER"),
    ("order_notes", "TEXT"),
    ("tracking_mode", "TEXT DEFAULT 'simulated'"),
    ("route_distance_km", "REAL DEFAULT 0.0"),
    ("travel_time_min", "REAL DEFAULT 0.0"),
    ("freeflow_travel_time_min", "REAL DEFAULT 0.0"),
    ("congestion_ratio", "REAL DEFAULT 1.0"),
    ("average_speed_kmh", "REAL DEFAULT 28.0"),
    ("traffic_incident_count", "INTEGER DEFAULT 0"),
    ("temperature_c", "REAL DEFAULT 20.0"),
    ("rainfall_mm", "REAL DEFAULT 0.0"),
    ("humidity", "REAL DEFAULT 55.0"),
    ("wind_speed_kmh", "REAL DEFAULT 10.0"),
    ("route_geometry_json", "TEXT DEFAULT '[]'"),
    ("data_freshness_json", "TEXT DEFAULT '{}'"),
    ("restaurant_accepted_at", "DATETIME"),
    ("prep_started_at", "DATETIME"),
    ("prep_progress_pct", "INTEGER DEFAULT 0"),
    ("food_ready_at", "DATETIME"),
    ("handed_to_driver_at", "DATETIME"),
]

RESTAURANT_MIGRATION_COLUMNS = [
    ("is_verified_partner", "BOOLEAN DEFAULT 1"),
    ("delivery_radius_km", "REAL DEFAULT 12.0"),
    ("source", "TEXT DEFAULT 'partner_registry'"),
    ("website", "TEXT"),
]


def migrate_sqlite_schema() -> None:
    """Safely add new columns to existing SQLite tables without destroying existing orders."""
    with engine.begin() as conn:
        order_cols = {
            row[1]
            for row in conn.execute(text('PRAGMA table_info("order")')).fetchall()
        }
        for col_name, col_def in ORDER_MIGRATION_COLUMNS:
            if col_name not in order_cols:
                conn.execute(text(f'ALTER TABLE "order" ADD COLUMN {col_name} {col_def}'))

        rest_cols = {
            row[1]
            for row in conn.execute(text('PRAGMA table_info("restaurant")')).fetchall()
        }
        for col_name, col_def in RESTAURANT_MIGRATION_COLUMNS:
            if col_name not in rest_cols:
                conn.execute(text(f'ALTER TABLE "restaurant" ADD COLUMN {col_name} {col_def}'))

        pred_cols = {
            row[1]
            for row in conn.execute(text('PRAGMA table_info("prediction")')).fetchall()
        }
        if "data_freshness_json" not in pred_cols:
            conn.execute(
                text('ALTER TABLE "prediction" ADD COLUMN data_freshness_json TEXT DEFAULT "{}"')
            )


def create_db_and_tables() -> None:
    SQLModel.metadata.create_all(engine)
    migrate_sqlite_schema()


def get_session():
    with Session(engine) as session:
        yield session
