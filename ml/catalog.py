"""Deterministic fictional catalog: 6 delivery zones, 14 restaurants with menus, and 45 drivers."""

from __future__ import annotations

import math
from dataclasses import dataclass, asdict
from typing import Any
import numpy as np

SEED = 42


@dataclass(frozen=True)
class Zone:
    id: int
    name: str
    description: str
    x_km: float
    y_km: float
    base_congestion: float


@dataclass(frozen=True)
class MenuItem:
    id: str
    name: str
    description: str
    price: float
    prep_complexity: float
    category: str


@dataclass(frozen=True)
class Restaurant:
    id: int
    name: str
    cuisine: str
    zone_id: int
    zone_name: str
    x_km: float
    y_km: float
    base_prep_time_min: float
    rating: float
    price_level: str
    hourly_queue_curve: list[int]
    menu: list[MenuItem]


@dataclass(frozen=True)
class Driver:
    id: int
    name: str
    age: int
    rating: float
    experience_months: int
    vehicle_type: str
    deliveries_count: int
    on_time_rate: float
    historical_avg_delivery_min: float


ZONES: list[Zone] = [
    Zone(0, "Maple District", "Central apartments and offices", 2.0, 2.0, 0.34),
    Zone(1, "Harbor Quarter", "Waterfront walk-ups and studios", 5.6, 1.4, 0.28),
    Zone(2, "Cedar Heights", "Hilltop residential blocks", 1.3, 5.8, 0.22),
    Zone(3, "Riverfront", "Bridge-side lofts and parks", 4.5, 4.6, 0.31),
    Zone(4, "Oakwood Park", "Quiet tree-lined avenue", 6.8, 5.4, 0.18),
    Zone(5, "Station Square", "Transit hub and evening market", 3.3, 3.1, 0.42),
]

ZONE_BY_NAME: dict[str, Zone] = {z.name: z for z in ZONES}
ZONE_BY_ID: dict[int, Zone] = {z.id: z for z in ZONES}

CUISINES = ["pizza", "burgers", "biryani", "noodles", "salads", "desserts"]
TRAFFIC_LEVELS = ["Low", "Medium", "High", "Jam"]
WEATHER_CONDITIONS = ["Clear", "Cloudy", "Rain", "Heavy rain", "Fog", "Storm"]
VEHICLE_TYPES = ["bike", "scooter", "car"]

_RESTAURANT_SPECS = [
    # (id, name, cuisine, zone_id, x_km, y_km, base_prep, rating, price_level)
    (1, "Hearth & Crust", "pizza", 0, 2.3, 2.2, 13.5, 4.7, "$$"),
    (2, "Stone Oven Co.", "pizza", 5, 3.6, 2.9, 14.5, 4.5, "$$"),
    (3, "Copper Griddle", "burgers", 0, 1.8, 2.5, 10.5, 4.6, "$"),
    (4, "Brioche & Press", "burgers", 3, 4.2, 4.1, 11.5, 4.8, "$$"),
    (5, "Saffron Pot", "biryani", 5, 3.1, 3.4, 16.5, 4.8, "$$"),
    (6, "Cardamom Kitchen", "biryani", 1, 5.1, 1.9, 17.5, 4.6, "$$$"),
    (7, "Wok & Steam", "noodles", 5, 3.5, 3.2, 11.0, 4.5, "$"),
    (8, "Lantern Broth", "noodles", 2, 1.9, 5.1, 12.5, 4.7, "$$"),
    (9, "Meadow Bowl", "salads", 0, 2.4, 1.9, 8.5, 4.6, "$$"),
    (10, "Crisp & Grain", "salads", 4, 6.1, 4.9, 9.0, 4.4, "$"),
    (11, "Sugar & Crumb", "desserts", 1, 5.3, 1.6, 9.5, 4.9, "$$"),
    (12, "Velvet Bakehouse", "desserts", 3, 4.7, 4.4, 10.0, 4.7, "$$"),
    (13, "Brickyard Pie", "pizza", 2, 1.6, 5.3, 14.0, 4.5, "$$"),
    (14, "Sesame Street Wok", "noodles", 4, 6.3, 5.1, 11.5, 4.6, "$"),
]

_MENU_TEMPLATES: dict[str, list[tuple[str, str, float, float, str]]] = {
    "pizza": [
        ("Margherita Classic", "San Marzano tomato, mozzarella, basil", 12.5, 1.0, "Mains"),
        ("Charred Pepperoni", "Crisp cupping pepperoni, oregano", 14.5, 1.1, "Mains"),
        ("Roasted Mushroom Pie", "Thyme mushrooms, aged provolone", 14.0, 1.15, "Mains"),
        ("Four Cheese Bianca", "Ricotta, mozzarella, fontina, parmesan", 15.0, 1.2, "Mains"),
        ("Garlic Knot Basket", "Warm herb butter knots", 6.0, 0.7, "Sides"),
        ("Arugula Side Salad", "Lemon olive oil, shaved cheese", 7.0, 0.6, "Sides"),
        ("Tiramisu Cup", "Espresso-soaked sponge, mascarpone", 7.5, 0.65, "Desserts"),
    ],
    "burgers": [
        ("Single Smash Burger", "Seared patty, cheddar, house pickles", 10.5, 0.9, "Mains"),
        ("Double Heritage Melt", "Two patties, caramelized onion, sauce", 13.5, 1.2, "Mains"),
        ("Crispy Chicken Sandwich", "Buttermilk fillet, slaw, brioche", 12.0, 1.1, "Mains"),
        ("Portobello Stack", "Grilled mushroom, Swiss, greens", 11.5, 1.0, "Mains"),
        ("Sea Salt Fries", "Crisp skin-on shoestring fries", 4.5, 0.65, "Sides"),
        ("Onion Ring Box", "Beer-battered sweet onion rings", 5.5, 0.75, "Sides"),
        ("Vanilla Malt Shake", "Hand-spun vanilla bean shake", 6.0, 0.6, "Drinks"),
    ],
    "biryani": [
        ("Hyderabadi Veg Biryani", "Slow-steamed basmati, saffron, spices", 13.5, 1.35, "Mains"),
        ("Classic Chicken Dum Biryani", "Bone-in chicken, mint, caramelized onion", 15.5, 1.45, "Mains"),
        ("Smoked Paneer Biryani", "Charred cottage cheese, aromatic rice", 14.5, 1.4, "Mains"),
        ("Lamb Roast Biryani", "Tender spiced lamb, ghee rice", 17.5, 1.65, "Mains"),
        ("Cucumber Raita", "Chilled yogurt, toasted cumin", 3.5, 0.55, "Sides"),
        ("Crispy Onion Samosas", "Spiced potato pastry, tamarind dip", 6.5, 0.85, "Sides"),
        ("Warm Gulab Jamun", "Cardamom syrup milk dumplings", 5.5, 0.7, "Desserts"),
    ],
    "noodles": [
        ("Sesame Peanut Noodles", "Hand-pulled wheat noodles, chili oil", 11.5, 0.95, "Mains"),
        ("Miso Broth Ramen", "Slow-simmered broth, bamboo, egg", 14.0, 1.3, "Mains"),
        ("Wok-Tossed Vegetable Udon", "Thick udon, shiitake, bok choy", 12.5, 1.05, "Mains"),
        ("Ginger Scallion Lo Mein", "Savory soy glaze, spring onion", 12.0, 1.0, "Mains"),
        ("Steamed Chive Dumplings", "Six hand-folded dumplings, black vinegar", 8.0, 0.9, "Sides"),
        ("Smashed Cucumber Salad", "Garlic, rice vinegar, sesame", 5.5, 0.6, "Sides"),
        ("Matcha Rice Pudding", "Chilled coconut rice, green tea", 6.5, 0.65, "Desserts"),
    ],
    "salads": [
        ("Harvest Grain Bowl", "Warm farro, roasted squash, greens", 12.5, 0.95, "Bowls"),
        ("Crisp Caesar Crunch", "Romaine, sourdough croutons, parmesan", 11.0, 0.75, "Bowls"),
        ("Citrus Herb Chicken Bowl", "Grilled breast, avocado, quinoa", 14.0, 1.05, "Bowls"),
        ("Mediterranean Chickpea", "Cucumber, olive, feta, lemon", 11.5, 0.8, "Bowls"),
        ("Roasted Tomato Soup", "Velvet tomato bisque, herb oil", 7.0, 0.7, "Sides"),
        ("Seeded Flatbread", "Crisp multigrain flatbread", 4.5, 0.55, "Sides"),
        ("Sparkling Citrus Cooler", "Pressed grapefruit, mint", 4.0, 0.5, "Drinks"),
    ],
    "desserts": [
        ("Dark Chocolate Tart", "70% ganache, flaky butter crust", 8.5, 0.8, "Pastries"),
        ("Salted Caramel Cheesecake", "Baked cheesecake, sea salt", 9.0, 0.85, "Pastries"),
        ("Warm Cinnamon Brioche", "Swirled brioche, vanilla glaze", 7.0, 0.9, "Pastries"),
        ("Berry Mille-Feuille", "Crisp puff pastry, pastry cream", 9.5, 1.05, "Pastries"),
        ("Four-Piece Macaron Box", "Pistachio, raspberry, espresso, lemon", 10.0, 0.7, "Boxes"),
        ("Brown Butter Cookie Trio", "Crisp-edge sea salt cookies", 6.5, 0.65, "Boxes"),
        ("Cold Brew Oat Latte", "Slow-steeped coffee, oat milk", 5.0, 0.55, "Drinks"),
    ],
}

_FIRST_NAMES = [
    "Aarav", "Maya", "Liam", "Nora", "Daniel", "Priya", "Lucas", "Hannah", "Omar", "Elena",
    "Mateo", "Chloe", "Noah", "Zara", "Ethan", "Sana", "Leo", "Tessa", "Kiran", "Owen",
    "Rohan", "Grace", "Caleb", "Nadia", "Julian", "Anika", "Miles", "Ruby", "Tariq", "Lina",
    "Victor", "Clara", "Samir", "Freya", "Gavin", "Layla", "Hugo", "Maya", "Devon", "Mira",
    "Kieran", "Elena", "Rafael", "Iris", "Nolan",
]
_LAST_INITIALS = list("ABCDEFGHIJKLMNOPQRSTUVWXYZ")


def _build_restaurants() -> list[Restaurant]:
    rng = np.random.default_rng(SEED)
    restaurants: list[Restaurant] = []
    for spec in _RESTAURANT_SPECS:
        rid, name, cuisine, zid, rx, ry, base_prep, rating, price_level = spec
        # Realistic hourly queue profile (0..23): peaks around lunch 12-14 and dinner 18-21
        hourly_curve: list[int] = []
        for h in range(24):
            lunch = 6.5 * math.exp(-0.5 * ((h - 12.8) / 1.5) ** 2)
            dinner = 9.0 * math.exp(-0.5 * ((h - 19.5) / 1.8) ** 2)
            jitter = float(rng.integers(0, 2))
            hourly_curve.append(int(max(1, round(1.5 + lunch + dinner + jitter))))

        menu_rows = _MENU_TEMPLATES[cuisine]
        menu = [
            MenuItem(
                id=f"r{rid}-m{idx + 1}",
                name=item_name,
                description=desc,
                price=price,
                prep_complexity=complexity,
                category=cat,
            )
            for idx, (item_name, desc, price, complexity, cat) in enumerate(menu_rows)
        ]
        restaurants.append(
            Restaurant(
                id=rid,
                name=name,
                cuisine=cuisine,
                zone_id=zid,
                zone_name=ZONE_BY_ID[zid].name,
                x_km=rx,
                y_km=ry,
                base_prep_time_min=base_prep,
                rating=rating,
                price_level=price_level,
                hourly_queue_curve=hourly_curve,
                menu=menu,
            )
        )
    return restaurants


def _build_drivers() -> list[Driver]:
    rng = np.random.default_rng(SEED + 7)
    drivers: list[Driver] = []
    for idx in range(1, 46):
        first = _FIRST_NAMES[(idx - 1) % len(_FIRST_NAMES)]
        last_init = _LAST_INITIALS[(idx * 5) % len(_LAST_INITIALS)]
        age = int(rng.integers(21, 52))
        experience_months = int(rng.integers(2, 66))
        # Mix vehicles realistically
        v_roll = rng.random()
        vehicle = "bike" if v_roll < 0.28 else ("scooter" if v_roll < 0.72 else "car")
        rating = round(float(np.clip(4.35 + 0.008 * experience_months + rng.normal(0, 0.12), 4.05, 4.98)), 2)
        deliveries_count = int(40 + experience_months * rng.integers(32, 62))
        on_time_rate = round(float(np.clip(0.80 + 0.0024 * experience_months + rng.normal(0, 0.025), 0.72, 0.98)), 3)
        hist_avg = round(float(np.clip(32.0 - 0.09 * experience_months + rng.normal(0, 1.8), 21.0, 39.0)), 2)
        drivers.append(
            Driver(
                id=idx,
                name=f"{first} {last_init}.",
                age=age,
                rating=rating,
                experience_months=experience_months,
                vehicle_type=vehicle,
                deliveries_count=deliveries_count,
                on_time_rate=on_time_rate,
                historical_avg_delivery_min=hist_avg,
            )
        )
    return drivers


RESTAURANTS: list[Restaurant] = _build_restaurants()
RESTAURANT_BY_ID: dict[int, Restaurant] = {r.id: r for r in RESTAURANTS}

DRIVERS: list[Driver] = _build_drivers()
DRIVER_BY_ID: dict[int, Driver] = {d.id: d for d in DRIVERS}


def compute_zone_distance_km(restaurant_id: int, zone_name: str) -> float:
    """Deterministic road-route distance in km between a restaurant and a delivery zone."""
    rest = RESTAURANT_BY_ID[restaurant_id]
    zone = ZONE_BY_NAME[zone_name]
    euclidean = math.hypot(rest.x_km - zone.x_km, rest.y_km - zone.y_km)
    # Urban road detour factor ~1.22x + minimum local loop 1.1 km
    return round(max(1.1, euclidean * 1.22 + 0.85), 2)


def get_zone_distance_matrix() -> dict[int, dict[str, float]]:
    return {
        r.id: {z.name: compute_zone_distance_km(r.id, z.name) for z in ZONES}
        for r in RESTAURANTS
    }


def catalog_summary() -> dict[str, Any]:
    return {
        "zones": [asdict(z) for z in ZONES],
        "restaurants": [asdict(r) for r in RESTAURANTS],
        "drivers": [asdict(d) for d in DRIVERS],
        "zone_distances_km": get_zone_distance_matrix(),
    }
