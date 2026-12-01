"""Cuisine classification, assumed prep priors, and sample menu templates (academic demo only)."""

from __future__ import annotations

CUISINE_GROUPS = [
    "pizza",
    "burger",
    "biryani",
    "south_indian",
    "north_indian",
    "chinese",
    "street_food",
    "bakery",
    "cafe",
    "other",
]

# Configurable cuisine-level assumed preparation times (used only when no verified partner prep time exists)
CUISINE_PREP_PRIORS_MIN: dict[str, float] = {
    "pizza": 14.5,
    "burger": 11.0,
    "biryani": 16.5,
    "south_indian": 12.5,
    "north_indian": 16.0,
    "chinese": 13.0,
    "street_food": 9.0,
    "bakery": 7.5,
    "cafe": 8.0,
    "other": 13.0,
}

# Sample menu templates for academic demonstration ONLY (no prices, marked unverified)
SAMPLE_MENU_TEMPLATES: dict[str, list[tuple[str, str, bool | None]]] = {
    "pizza": [
        ("Starters", "Garlic Herb Bread", True),
        ("Pizza", "Margherita Pizza", True),
        ("Pizza", "Pepperoni Pizza", False),
        ("Beverages", "Sparkling Water", True),
    ],
    "burger": [
        ("Starters", "Crispy Fries", True),
        ("Burgers", "Classic Cheeseburger", False),
        ("Burgers", "Veggie Smash Burger", True),
        ("Beverages", "Iced Cola", True),
    ],
    "biryani": [
        ("Starters", "Vegetable Samosa", True),
        ("Rice and biryani", "Chicken Dum Biryani", False),
        ("Rice and biryani", "Paneer Biryani", True),
        ("Desserts", "Gulab Jamun", True),
    ],
    "south_indian": [
        ("Starters", "Medu Vada", True),
        ("Main course", "Masala Dosa", True),
        ("Main course", "Idli Sambar Plate", True),
        ("Beverages", "Filter Coffee", True),
    ],
    "north_indian": [
        ("Starters", "Paneer Tikka", True),
        ("Main course", "Butter Chicken", False),
        ("Main course", "Dal Makhani", True),
        ("Main course", "Garlic Naan", True),
    ],
    "chinese": [
        ("Starters", "Steamed Dumplings", None),
        ("Main course", "Hakka Noodles", True),
        ("Main course", "Stir-Fried Chili Tofu", True),
        ("Beverages", "Jasmine Tea", True),
    ],
    "street_food": [
        ("Snacks", "Spiced Chaat Bowl", True),
        ("Snacks", "Grilled Street Wrap", None),
        ("Beverages", "Fresh Lime Soda", True),
    ],
    "bakery": [
        ("Snacks", "Butter Croissant", True),
        ("Desserts", "Chocolate Ganache Tart", True),
        ("Beverages", "Artisan Espresso", True),
    ],
    "cafe": [
        ("Snacks", "Toasted Avocado Sourdough", True),
        ("Desserts", "Cinnamon Pastry", True),
        ("Beverages", "Flat White", True),
    ],
    "other": [
        ("Starters", "House Soup", None),
        ("Main course", "Chef's Daily Special", None),
        ("Beverages", "Mineral Water", True),
    ],
}


def classify_cuisine_group(cuisine_raw: str | None, name: str | None, category_tag: str | None = None) -> str:
    """Derive canonical cuisine group from OSM cuisine tags, business name, and shop/amenity type."""
    text = f"{cuisine_raw or ''} {name or ''} {category_tag or ''}".lower()

    if any(k in text for k in ("pizza", "pizzeria", "domino", "neapolitan")):
        return "pizza"
    if any(k in text for k in ("burger", "grill", "smash")):
        return "burger"
    if any(k in text for k in ("biryani", "hyderabadi", "dum")):
        return "biryani"
    if any(k in text for k in ("south_indian", "south indian", "dosa", "idli", "udupi")):
        return "south_indian"
    if any(k in text for k in ("north_indian", "north indian", "indian", "tandoor", "curry", "punjabi", "masala")):
        return "north_indian"
    if any(k in text for k in ("chinese", "noodle", "ramen", "wok", "dumpling", "sichuan", "dim_sum", "asian")):
        return "chinese"
    if any(k in text for k in ("street", "chaat", "taco", "kebab", "falafel", "shawarma", "fast_food")):
        return "street_food"
    if any(k in text for k in ("bakery", "pastry", "confectionery", "patisserie", "donut", "cake", "ice_cream", "gelato")):
        return "bakery"
    if any(k in text for k in ("cafe", "coffee", "espresso", "tea", "bistro")):
        return "cafe"
    return "other"


def weather_code_to_group(code: int | None) -> str:
    """Map WMO weather interpretation code (Open-Meteo) to canonical weather_code_group."""
    if code is None:
        return "Clear"
    if code == 0:
        return "Clear"
    if code in (1, 2, 3):
        return "Cloudy"
    if code in (45, 48):
        return "Fog"
    if code in (51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82):
        return "Rain"
    if code in (71, 73, 75, 77, 85, 86):
        return "Snow"
    if code in (95, 96, 99):
        return "Storm"
    return "Cloudy"
