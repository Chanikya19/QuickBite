"""Database engine, session helper, Alembic integration, and idempotent bootstrap seeding."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from sqlalchemy import text
from sqlmodel import Session, SQLModel, create_engine, select

from backend.app.core.config import settings
from backend.app.db_models import (
    DeliveryAvailability,
    Driver,
    MenuCategory,
    MenuItem,
    ModelVersion,
    Restaurant,
    RestaurantDataSource,
    RestaurantMenu,
    User,
)

_connect_args = {"check_same_thread": False} if settings.qb_database_url.startswith("sqlite") else {}


def _ensure_db_dir() -> None:
    if settings.qb_database_url.startswith("sqlite:///"):
        db_path = Path(settings.qb_database_url.replace("sqlite:///", "", 1))
        db_path.parent.mkdir(parents=True, exist_ok=True)


engine = create_engine(settings.qb_database_url, connect_args=_connect_args)


def hash_password(raw: str) -> str:
    return hashlib.sha256(f"{settings.qb_secret_key}:{raw}".encode("utf-8")).hexdigest()


def _ensure_order_columns() -> None:
    """Idempotently add new checkout/payment columns to existing SQLite orders tables."""
    if not settings.qb_database_url.startswith("sqlite"):
        return
    new_cols = {
        "subtotal": "REAL",
        "delivery_fee": "REAL",
        "service_fee": "REAL",
        "discount_amount": "REAL DEFAULT 0.0",
        "tip_amount": "REAL DEFAULT 0.0",
        "promo_code": "TEXT",
        "payment_method": "TEXT DEFAULT 'card_demo'",
        "payment_last4": "TEXT",
        "payment_status": "TEXT DEFAULT 'paid_demo'",
        "delivery_instructions": "TEXT",
        "recipient_name": "TEXT",
    }
    with engine.begin() as conn:
        rows = conn.execute(text("PRAGMA table_info(orders)")).fetchall()
        existing = {row[1] for row in rows}
        for col, col_type in new_cols.items():
            if col not in existing:
                conn.execute(text(f"ALTER TABLE orders ADD COLUMN {col} {col_type}"))


def init_db_and_seed() -> None:
    _ensure_db_dir()
    SQLModel.metadata.create_all(engine)
    _ensure_order_columns()
    with Session(engine) as session:
        _seed_users(session)
        _seed_drivers(session)
        _seed_partner_restaurants(session)
        _seed_model_version(session)
        session.commit()


def get_session() -> Session:
    return Session(engine)


def _seed_users(session: Session) -> None:
    if session.exec(select(User).where(User.email == settings.qb_admin_email)).first() is None:
        session.add(
            User(
                email=settings.qb_admin_email,
                password_hash=hash_password(settings.qb_admin_password),
                role="admin",
                display_name="QuickBite Admin",
            )
        )
    if session.exec(select(User).where(User.email == settings.qb_partner_email)).first() is None:
        session.add(
            User(
                email=settings.qb_partner_email,
                password_hash=hash_password(settings.qb_partner_password),
                role="partner",
                display_name="Demo Partner Manager",
                partner_restaurant_id="partner-london-1",
            )
        )


def _seed_drivers(session: Session) -> None:
    if session.exec(select(Driver)).first() is not None:
        return
    names = [
        "Aarav P.", "Maya L.", "Liam K.", "Nora S.", "Daniel R.",
        "Priya M.", "Lucas T.", "Hannah W.", "Omar F.", "Elena G.",
        "Mateo D.", "Chloe B.", "Noah V.", "Zara H.", "Ethan C.",
    ]
    vehicles = ["bike", "scooter", "car"]
    for idx in range(1, 31):
        v = vehicles[(idx - 1) % 3]
        exp = 4 + (idx * 2) % 54
        rating = round(min(4.98, 4.35 + exp * 0.008), 2)
        on_time = round(min(0.98, 0.80 + exp * 0.0028), 3)
        session.add(
            Driver(
                id=idx,
                name=f"{names[(idx - 1) % len(names)]}",
                rating=rating,
                experience_months=exp,
                vehicle_type=v,
                deliveries_count=120 + exp * 38,
                on_time_rate=on_time,
                historical_avg_delivery_min=round(31.0 - exp * 0.09, 2),
                is_simulated_fleet=True,
            )
        )


def _seed_partner_restaurants(session: Session) -> None:
    # Seed 2 clearly tagged demo partner restaurants (in London Soho & Cambridge) ONLY returned inside their real radius!
    partners = [
        {
            "id": "partner-london-1",
            "name": "Soho Hearth Kitchen (Demo Partner)",
            "cuisine_raw": "pizza;italian",
            "cuisine_group": "pizza",
            "address": "18 Berwick Street, Soho, London",
            "latitude": 51.5138,
            "longitude": -0.1355,
            "opening_hours_raw": "Mo-Su 11:00-23:00",
            "rating": 4.7,
            "base_prep_time_min": 14.0,
            "image_url": "/images/restaurants/cedar-pizza.png",
            "items": [
                ("p-lon-1", "Mains", "Margherita Sourdough Pizza", "Wood-fired tomato, mozzarella, basil", 13.50, True, 1.0, "/images/dishes/pizza.png"),
                ("p-lon-2", "Mains", "Charred Pepperoni Pie", "Crispy pepperoni, oregano, chili honey", 15.50, False, 1.15, "/images/dishes/burrata.png"),
                ("p-lon-3", "Starters", "Rosemary Garlic Flatbread", "Sea salt, roasted garlic oil", 6.50, True, 0.7, "/images/dishes/garlic-naan.png"),
                ("p-lon-4", "Beverages", "Blood Orange Soda", "Sparkling Italian citrus", 3.50, True, 0.4, "/images/dishes/tiramisu.png"),
            ],
        },
        {
            "id": "partner-cambridge-1",
            "name": "Cam Spice & Biryani (Demo Partner)",
            "cuisine_raw": "indian;biryani",
            "cuisine_group": "biryani",
            "address": "42 Mill Road, Cambridge",
            "latitude": 52.2012,
            "longitude": 0.1365,
            "opening_hours_raw": "Mo-Su 12:00-22:30",
            "rating": 4.8,
            "base_prep_time_min": 17.0,
            "image_url": "/images/restaurants/saffron-ember.png",
            "items": [
                ("p-cam-1", "Rice and biryani", "Hyderabadi Chicken Dum Biryani", "Aged basmati, saffron, mint raita", 14.90, False, 1.4, "/images/dishes/butter-chicken.png"),
                ("p-cam-2", "Rice and biryani", "Smoked Paneer Biryani", "Spiced cottage cheese, caramelized onion", 13.90, True, 1.35, "/images/dishes/paneer-bowl.png"),
                ("p-cam-3", "Starters", "Crispy Vegetable Samosas", "Tamarind & mint chutney", 5.50, True, 0.8, "/images/dishes/chaat.png"),
                ("p-cam-4", "Desserts", "Cardamom Gulab Jamun", "Warm syrup dumplings", 4.90, True, 0.65, "/images/dishes/dessert.png"),
            ],
        },
    ]

    for p in partners:
        existing_rest = session.get(Restaurant, p["id"])
        if existing_rest is not None:
            if not existing_rest.image_url:
                existing_rest.image_url = p["image_url"]
                existing_rest.image_attribution = "QuickBite Demo Partner Photography"
                session.add(existing_rest)
            for item_id, _cat_name, _name, _desc, _price, _is_veg, _comp, img_url in p["items"]:
                existing_item = session.get(MenuItem, item_id)
                if existing_item is not None and not existing_item.image_url:
                    existing_item.image_url = img_url
                    session.add(existing_item)
            continue
        session.add(
            Restaurant(
                id=p["id"],
                name=p["name"],
                category_tag="restaurant",
                cuisine_raw=p["cuisine_raw"],
                cuisine_group=p["cuisine_group"],
                cuisine_provenance="partner",
                address=p["address"],
                latitude=p["latitude"],
                longitude=p["longitude"],
                opening_hours_raw=p["opening_hours_raw"],
                image_url=p["image_url"],
                image_attribution="QuickBite Demo Partner Photography",
                data_provenance="partner",
                verification_status="verified",
                is_partner=True,
                rating=p["rating"],
                base_prep_time_min=p["base_prep_time_min"],
                prep_time_source="verified",
            )
        )
        session.add(
            RestaurantDataSource(
                restaurant_id=p["id"],
                source_name="partner_portal",
                external_ref=p["id"],
                raw_tags_json=json.dumps({"partner_demo": True}),
            )
        )
        session.add(
            DeliveryAvailability(
                restaurant_id=p["id"],
                status_code="partner_verified",
                status_label="Delivery available, verified",
                delivery_supported=True,
                takeaway_supported=True,
                drive_through_supported=False,
                data_provenance="partner",
                verification_status="verified",
            )
        )
        menu = RestaurantMenu(
            restaurant_id=p["id"],
            menu_source="partner_verified",
            verification_status="verified",
        )
        session.add(menu)
        session.flush()

        cats_seen: dict[str, int] = {}
        for item_id, cat_name, name, desc, price, is_veg, comp, img_url in p["items"]:
            if cat_name not in cats_seen:
                cat = MenuCategory(menu_id=menu.id or 0, name=cat_name, sort_order=len(cats_seen))
                session.add(cat)
                session.flush()
                cats_seen[cat_name] = cat.id or 0
            session.add(
                MenuItem(
                    id=item_id,
                    restaurant_id=p["id"],
                    category_id=cats_seen[cat_name],
                    category_name=cat_name,
                    name=name,
                    description=desc,
                    image_url=img_url,
                    price=price,
                    currency="GBP",
                    is_vegetarian=is_veg,
                    is_available=True,
                    prep_complexity=comp,
                    data_provenance="partner",
                    verification_status="verified",
                )
            )


def _seed_model_version(session: Session) -> None:
    meta_path = settings.ml_models_dir / "model_metadata.json"
    if not meta_path.exists():
        return
    with open(meta_path, "r", encoding="utf-8") as f:
        meta = json.load(f)
    ver = meta.get("model_version", "quickbite-eta-dnn-v4.0")
    if session.exec(select(ModelVersion).where(ModelVersion.version == ver)).first() is not None:
        return
    m = meta.get("dnn_metrics", {})
    cov = meta.get("prediction_interval", {})
    session.add(
        ModelVersion(
            version=ver,
            architecture_summary="Embeddings(cuisine,weather,courier)+Numeric -> 256-128-64-32 BatchNorm/ReLU/Dropout -> P10/P50/P90",
            mae=float(m.get("mae", 0.0)),
            rmse=float(m.get("rmse", 0.0)),
            r2=float(m.get("r2", 0.0)),
            mape=float(m.get("mape", 0.0)),
            coverage_pct=float(cov.get("empirical_coverage_pct", 0.0)),
            data_source_label=meta.get("data_source_label", "Synthetic data"),
        )
    )
