"""Database seeding and demo reset logic for QuickBite."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from sqlmodel import Session, delete, select

from backend.app.models.domain import (
    CartItem,
    Customer,
    DeliveryEvent,
    DeliveryLocation,
    DeliveryReport,
    Driver,
    DriverAssignment,
    DriverLocation,
    ETARequest,
    ETAUpdate,
    EtaHistory,
    MenuCategory,
    MenuItem,
    ModelVersion,
    Order,
    OrderItem,
    Prediction,
    ProviderRequestLog,
    Restaurant,
    RestaurantLocation,
    RouteSnapshot,
    TrackingEvent,
    TrafficSnapshot,
    User,
    WeatherSnapshot,
)
from backend.app.services.auth_service import hash_password
from backend.app.services.routing_service import _build_grid_fallback_geometry
from ml.preprocessing.generate_data import DRIVER_PROFILES

LIFECYCLE_STAGES = [
    "Order placed",
    "Restaurant accepted",
    "Preparing",
    "Food ready",
    "Driver picked up",
    "En route",
    "Arriving",
    "Delivered",
]

RESTAURANT_SEED_DATA = [
    {
        "id": 1,
        "name": "Saffron & Ember",
        "cuisine": "Modern Indian",
        "description": "Wood-fired tandoori classics, slow-simmered curries, and artisanal naan baked to order.",
        "rating": 4.8,
        "review_count": 642,
        "avg_prep_time_min": 18,
        "delivery_fee": 2.49,
        "price_tier": "$$",
        "is_featured": True,
        "neighborhood": "Midtown Central",
        "address": "412 Market Street, Midtown Central",
        "latitude": 37.7865,
        "longitude": -122.4032,
        "image_url": "/images/restaurants/saffron-ember.png",
        "cover_image_url": "/images/restaurants/saffron-ember.png",
        "current_kitchen_workload": 0.52,
        "menu": [
            ("Smoked Butter Chicken", "Signatures", "Charred tandoori chicken simmered in velvety tomato-fenugreek gravy.", 16.50, False, True, 2.2, 680, "/images/dishes/butter-chicken.png"),
            ("Truffle Garlic Naan", "Breads", "Blistered clay-oven flatbread brushed with black truffle butter and roasted garlic.", 5.50, True, True, 1.1, 310, "/images/dishes/garlic-naan.png"),
            ("Charred Paneer Tikka Bowl", "Bowls", "Marinated cottage cheese cubes over saffron basmati with pickled shallots.", 14.75, True, False, 1.8, 560, "/images/dishes/paneer-bowl.png"),
            ("Crispy Okra & Tamarind Chaat", "Starters", "Spiced gram-flour fried okra tossed with mint yogurt and pomegranate.", 8.50, True, False, 1.4, 340, "/images/dishes/chaat.png"),
        ],
    },
    {
        "id": 2,
        "name": "Osteria Verde",
        "cuisine": "Italian",
        "description": "Handmade bronze-die pasta, heirloom burrata, and 48-hour fermented Roman focaccia.",
        "rating": 4.7,
        "review_count": 518,
        "avg_prep_time_min": 20,
        "delivery_fee": 2.99,
        "price_tier": "$$$",
        "is_featured": True,
        "neighborhood": "Harbor District",
        "address": "88 Pier Avenue, Harbor District",
        "latitude": 37.7955,
        "longitude": -122.3937,
        "image_url": "/images/restaurants/osteria-verde.png",
        "cover_image_url": "/images/restaurants/osteria-verde.png",
        "current_kitchen_workload": 0.61,
        "menu": [
            ("Cacio e Pepe Tagliolini", "Fresh Pasta", "Hand-cut egg pasta emulsified with aged Pecorino Romano and toasted Tellicherry pepper.", 18.00, True, True, 2.3, 620, "/images/dishes/pasta.png"),
            ("Truffle Wild Mushroom Risotto", "Mains", "Carnaroli rice slow-cooked with porcini broth, thyme, and Parmigiano.", 21.50, True, True, 2.8, 690, "/images/dishes/risotto.png"),
            ("Prosciutto & Burrata Focaccia", "Starters", "Warm rosemary focaccia topped with creamy Pugliese burrata and arugula.", 14.00, False, False, 1.4, 510, "/images/dishes/burrata.png"),
            ("Classic Espresso Tiramisu", "Desserts", "Savoiardi biscuits soaked in dark roast espresso layered with mascarpone cream.", 9.50, True, True, 1.0, 420, "/images/dishes/tiramisu.png"),
        ],
    },
    {
        "id": 3,
        "name": "Kuro Ramen House",
        "cuisine": "Japanese",
        "description": "18-hour pork & kombu broths, chewy alkaline noodles, and crispy karaage.",
        "rating": 4.9,
        "review_count": 890,
        "avg_prep_time_min": 15,
        "delivery_fee": 1.99,
        "price_tier": "$$",
        "is_featured": True,
        "neighborhood": "Westside Arts",
        "address": "219 Elmwood Way, Westside Arts",
        "latitude": 37.7798,
        "longitude": -122.4291,
        "image_url": "/images/restaurants/kuro-ramen.png",
        "cover_image_url": "/images/restaurants/kuro-ramen.png",
        "current_kitchen_workload": 0.58,
        "menu": [
            ("Black Garlic Tonkotsu Ramen", "Ramen", "Rich pork bone broth, charred chashu, ajitama egg, and roasted black garlic oil.", 17.25, False, True, 2.1, 740, "/images/dishes/ramen.png"),
            ("Spicy Miso Yuzu Ramen", "Ramen", "Fermented red miso broth brightened with yuzu zest, bamboo shoots, and tofu.", 16.00, True, False, 2.0, 610, "/images/dishes/ramen.png"),
            ("Crispy Chicken Karaage", "Small Plates", "Ginger-soy marinated boneless thighs served with yuzu kosho aioli.", 10.50, False, True, 1.5, 480, "/images/dishes/karaage.png"),
            ("Pork & Ginger Gyoza (6 pcs)", "Small Plates", "Pan-seared dumplings with crispy lacy skirt and sesame chili dip.", 8.75, False, False, 1.4, 390, "/images/dishes/dumplings.png"),
        ],
    },
    {
        "id": 4,
        "name": "Brioche & Grill",
        "cuisine": "Burgers",
        "description": "Dry-aged smash burgers on toasted potato brioche with hand-cut rosemary fries.",
        "rating": 4.6,
        "review_count": 734,
        "avg_prep_time_min": 12,
        "delivery_fee": 1.49,
        "price_tier": "$$",
        "is_featured": True,
        "neighborhood": "Downtown",
        "address": "104 Howard Street, Downtown",
        "latitude": 37.7892,
        "longitude": -122.3988,
        "image_url": "/images/restaurants/brioche-grill.png",
        "cover_image_url": "/images/restaurants/brioche-grill.png",
        "current_kitchen_workload": 0.44,
        "menu": [
            ("Double Smoked Smash Burger", "Burgers", "Two crispy-edge dry-aged patties, aged cheddar, caramelized onions, house sauce.", 14.50, False, True, 1.7, 790, "/images/dishes/burger.png"),
            ("Crispy Halloumi Brioche", "Burgers", "Seared Cypriot halloumi, harissa honey glaze, pickled cucumber, and baby gem.", 13.75, True, False, 1.6, 650, "/images/dishes/burger.png"),
            ("Rosemary Sea-Salt Fries", "Sides", "Double-fried Kennebec potatoes tossed with crispy rosemary and roasted garlic dip.", 5.95, True, True, 1.1, 410, "/images/dishes/fries.png"),
            ("Salted Caramel Malt Shake", "Drinks", "Velvety vanilla bean custard spun with burnt caramel and sea salt.", 6.95, True, False, 1.0, 490, "/images/dishes/dessert.png"),
        ],
    },
    {
        "id": 5,
        "name": "Baan Thai Kitchen",
        "cuisine": "Thai",
        "description": "Wok-seared street noodles, fresh curry pastes pounded daily, and crispy papaya salad.",
        "rating": 4.7,
        "review_count": 465,
        "avg_prep_time_min": 16,
        "delivery_fee": 2.29,
        "price_tier": "$$",
        "is_featured": False,
        "neighborhood": "Parkview",
        "address": "640 Valencia Lane, Parkview",
        "latitude": 37.7645,
        "longitude": -122.4218,
        "image_url": "/images/restaurants/baan-thai.png",
        "cover_image_url": "/images/restaurants/baan-thai.png",
        "current_kitchen_workload": 0.48,
        "menu": [
            ("Charred Tamarind Pad Thai", "Noodles", "Rice noodles tossed with tamarind reduction, jumbo prawns, crushed peanuts, and lime.", 15.95, False, True, 1.9, 640, "/images/dishes/pad-thai.png"),
            ("Emerald Green Curry", "Curries", "Coconut green chili curry with Thai eggplant, sweet basil, and jasmine rice.", 15.25, True, True, 1.8, 610, "/images/dishes/curry.png"),
            ("Crispy Chive & Tofu Cakes", "Starters", "Golden pan-fried chive dumplings with sweet soy chili dipping sauce.", 8.25, True, False, 1.3, 320, "/images/dishes/dumplings.png"),
            ("Mango Sticky Rice", "Desserts", "Warm coconut-infused glutinous rice with ripe Ataulfo mango and toasted sesame.", 8.50, True, False, 1.0, 430, "/images/dishes/dessert.png"),
        ],
    },
    {
        "id": 6,
        "name": "Verde Bowl Co.",
        "cuisine": "Healthy & Bowls",
        "description": "Seasonal grain bowls, cold-pressed greens, and herb-roasted proteins built for energy.",
        "rating": 4.5,
        "review_count": 389,
        "avg_prep_time_min": 10,
        "delivery_fee": 1.29,
        "price_tier": "$",
        "is_featured": False,
        "neighborhood": "Midtown Central",
        "address": "510 Folsom Plaza, Midtown Central",
        "latitude": 37.7848,
        "longitude": -122.3945,
        "image_url": "/images/restaurants/verde-bowl.png",
        "cover_image_url": "/images/restaurants/verde-bowl.png",
        "current_kitchen_workload": 0.36,
        "menu": [
            ("Miso Glazed Salmon Bowl", "Warm Bowls", "Wild salmon, forbidden black rice, charred broccolini, avocado, and sesame ginger.", 16.95, False, True, 1.5, 620, "/images/dishes/salad-bowl.png"),
            ("Mediterranean Harvest Bowl", "Warm Bowls", "Farro, crispy chickpeas, roasted sweet potato, feta, and lemon-tahini dressing.", 13.50, True, True, 1.3, 540, "/images/dishes/salad-bowl.png"),
            ("Charred Corn & Avocado Salad", "Greens", "Baby kale, grilled sweet corn, cotija cheese, pepitas, and cilantro-lime vinaigrette.", 12.25, True, False, 1.2, 430, "/images/dishes/salad-bowl.png"),
            ("Turmeric Ginger Tonic", "Drinks", "Cold-pressed fresh ginger, turmeric root, Meyer lemon, and raw honey.", 5.50, True, False, 1.0, 90, "/images/dishes/dessert.png"),
        ],
    },
    {
        "id": 7,
        "name": "Taco Masa",
        "cuisine": "Mexican",
        "description": "Heirloom blue-corn masa tortillas pressed fresh, slow-braised birria, and charred salsas.",
        "rating": 4.6,
        "review_count": 512,
        "avg_prep_time_min": 14,
        "delivery_fee": 1.79,
        "price_tier": "$",
        "is_featured": False,
        "neighborhood": "Parkview",
        "address": "712 Mission Street, Parkview",
        "latitude": 37.7681,
        "longitude": -122.4162,
        "image_url": "/images/restaurants/taco-masa.png",
        "cover_image_url": "/images/restaurants/taco-masa.png",
        "current_kitchen_workload": 0.42,
        "menu": [
            ("Slow-Braised Beef Birria Tacos (3)", "Tacos", "Crisped blue-corn tortillas filled with tender spiced beef, Oaxaca cheese, and consomme.", 14.25, False, True, 1.8, 670, "/images/dishes/tacos.png"),
            ("Roasted Cauliflower Al Pastor (3)", "Tacos", "Achiote-marinated cauliflower, charred pineapple salsa, avocado crema.", 12.75, True, False, 1.5, 490, "/images/dishes/tacos.png"),
            ("Fire-Roasted Guacamole & Chips", "Sides", "Hand-mashed Hass avocado, serrano chili, lime, and warm tortilla chips.", 8.00, True, True, 1.1, 420, "/images/dishes/tacos.png"),
            ("Cinnamon Dulce Churros", "Desserts", "Warm crisp pastry sticks dusted in cinnamon sugar with dark chocolate sauce.", 7.25, True, False, 1.1, 380, "/images/dishes/dessert.png"),
        ],
    },
    {
        "id": 8,
        "name": "Cedar Wood Pizza",
        "cuisine": "Pizza",
        "description": "Blistered sourdough Neapolitan pies baked at 900F with San Marzano tomatoes.",
        "rating": 4.8,
        "review_count": 815,
        "avg_prep_time_min": 17,
        "delivery_fee": 1.99,
        "price_tier": "$$",
        "is_featured": True,
        "neighborhood": "Cedar Hills",
        "address": "305 Hayes Boulevard, Cedar Hills",
        "latitude": 37.7764,
        "longitude": -122.4235,
        "image_url": "/images/restaurants/cedar-pizza.png",
        "cover_image_url": "/images/restaurants/cedar-pizza.png",
        "current_kitchen_workload": 0.56,
        "menu": [
            ("Hot Honey Diavola Pie", "Wood-Fired Pies", "Spicy soppressata, fior di latte mozzarella, Calabrian chili honey, and fresh basil.", 18.50, False, True, 2.0, 860, "/images/dishes/pizza.png"),
            ("Margherita DOP", "Wood-Fired Pies", "Crushed San Marzano tomatoes, buffalo mozzarella, extra-virgin olive oil, basil.", 15.75, True, True, 1.7, 740, "/images/dishes/pizza.png"),
            ("Charred Broccolini & Lemon Pie", "Wood-Fired Pies", "Whipped ricotta base, blistered broccolini, preserved lemon, chili flakes.", 17.00, True, False, 1.9, 710, "/images/dishes/pizza.png"),
            ("Garlic Herb Knots (6 pcs)", "Sides", "Wood-baked sourdough knots brushed with confit garlic butter and parmesan.", 7.50, True, False, 1.2, 440, "/images/dishes/garlic-naan.png"),
        ],
    },
    {
        "id": 9,
        "name": "Lotus Dumpling Bar",
        "cuisine": "Chinese & Dim Sum",
        "description": "Delicate hand-pleated soup dumplings, fluffy steamed bao, and chili-crisp noodles.",
        "rating": 4.7,
        "review_count": 478,
        "avg_prep_time_min": 19,
        "delivery_fee": 2.49,
        "price_tier": "$$",
        "is_featured": False,
        "neighborhood": "Downtown",
        "address": "155 Grant Avenue, Downtown",
        "latitude": 37.7911,
        "longitude": -122.4058,
        "image_url": "/images/restaurants/lotus-dumpling.png",
        "cover_image_url": "/images/restaurants/lotus-dumpling.png",
        "current_kitchen_workload": 0.55,
        "menu": [
            ("Pork & Ginger Xiao Long Bao (6)", "Dumplings", "Steamed broth-filled soup dumplings served with black vinegar and ginger julienne.", 13.95, False, True, 2.2, 470, "/images/dishes/dumplings.png"),
            ("Sichuan Chili Oil Wontons", "Dumplings", "Silky mushroom & vegetable wontons bathed in aromatic house chili crisp.", 12.50, True, True, 1.8, 430, "/images/dishes/dumplings.png"),
            ("Crispy Sesame Dan Dan Noodles", "Noodles", "Hand-pulled wheat noodles with toasted sesame paste, preserved greens, and chili.", 14.50, True, False, 1.9, 640, "/images/dishes/ramen.png"),
            ("Smashed Cucumber & Garlic Salad", "Small Plates", "Crisp Persian cucumbers tossed with aged rice vinegar and toasted sesame.", 7.50, True, False, 1.0, 140, "/images/dishes/salad-bowl.png"),
        ],
    },
    {
        "id": 10,
        "name": "Mezze & Olive",
        "cuisine": "Mediterranean",
        "description": "Charcoal-grilled kebabs, silky whipped hummus, and warm wood-fired pita.",
        "rating": 4.6,
        "review_count": 356,
        "avg_prep_time_min": 14,
        "delivery_fee": 1.99,
        "price_tier": "$$",
        "is_featured": False,
        "neighborhood": "Westside Arts",
        "address": "480 Divisadero Street, Westside Arts",
        "latitude": 37.7741,
        "longitude": -122.4375,
        "image_url": "/images/restaurants/mezze-olive.png",
        "cover_image_url": "/images/restaurants/mezze-olive.png",
        "current_kitchen_workload": 0.41,
        "menu": [
            ("Charcoal Chicken Shawarma Plate", "Mains", "Sumac-marinated chicken over saffron rice, pickled turnips, toum, and warm pita.", 16.25, False, True, 1.8, 690, "/images/dishes/mezze.png"),
            ("Crispy Herb Falafel Mezze", "Mains", "Fresh parsley-chickpea falafel, whipped tahini hummus, tabbouleh, and olives.", 14.00, True, True, 1.6, 580, "/images/dishes/mezze.png"),
            ("Smoked Eggplant Baba Ganoush", "Dips", "Fire-roasted eggplant whipped with tahini, pomegranate molasses, and pita.", 8.95, True, False, 1.1, 310, "/images/dishes/mezze.png"),
            ("Pistachio Rosewater Baklava", "Desserts", "Crisp phyllo layers baked with roasted pistachios and orange blossom syrup.", 6.95, True, False, 1.0, 360, "/images/dishes/dessert.png"),
        ],
    },
    {
        "id": 11,
        "name": "Seoul Fire Kitchen",
        "cuisine": "Korean",
        "description": "Sizzling stone-pot bibimbap, twice-fried Korean chicken, and house-fermented kimchi.",
        "rating": 4.8,
        "review_count": 594,
        "avg_prep_time_min": 21,
        "delivery_fee": 2.79,
        "price_tier": "$$$",
        "is_featured": False,
        "neighborhood": "Cedar Hills",
        "address": "902 Geary Street, Cedar Hills",
        "latitude": 37.7858,
        "longitude": -122.4182,
        "image_url": "/images/restaurants/seoul-fire.png",
        "cover_image_url": "/images/restaurants/seoul-fire.png",
        "current_kitchen_workload": 0.63,
        "menu": [
            ("Crispy Gochujang Fried Chicken", "Signatures", "Double-fried wings glazed in sweet-spicy gochujang soy with pickled radish.", 16.50, False, True, 2.3, 760, "/images/dishes/karaage.png"),
            ("Bulgogi Beef Bibimbap Bowl", "Bowls", "Marinated ribeye over steamed rice, charred vegetables, sunny egg, and sesame oil.", 17.95, False, True, 2.4, 720, "/images/dishes/korean-bowl.png"),
            ("Kimchi & Crispy Tofu Sundubu", "Stews", "Silky soft-tofu stew simmered with aged kimchi, scallions, and purple rice.", 15.25, True, False, 2.0, 520, "/images/dishes/korean-bowl.png"),
            ("Scallion & Seafood Pancake", "Starters", "Crisp pan-fried pajeon served with soy-vinegar dipping sauce.", 11.50, False, False, 1.6, 460, "/images/dishes/dumplings.png"),
        ],
    },
    {
        "id": 12,
        "name": "Crumb & Cocoa",
        "cuisine": "Bakery & Desserts",
        "description": "Laminated French pastries, single-origin chocolate tarts, and specialty espresso.",
        "rating": 4.9,
        "review_count": 920,
        "avg_prep_time_min": 9,
        "delivery_fee": 1.29,
        "price_tier": "$",
        "is_featured": False,
        "neighborhood": "Harbor District",
        "address": "34 Embarcadero Walk, Harbor District",
        "latitude": 37.7932,
        "longitude": -122.3915,
        "image_url": "/images/restaurants/crumb-cocoa.png",
        "cover_image_url": "/images/restaurants/crumb-cocoa.png",
        "current_kitchen_workload": 0.32,
        "menu": [
            ("Burnt Basque Cheesecake Slice", "Pastries", "Caramelized crust with a custardy vanilla-bean center.", 8.75, True, True, 1.0, 440, "/images/dishes/dessert.png"),
            ("Valrhona Dark Chocolate Tart", "Pastries", "70% ganache poured into a toasted hazelnut sablé shell.", 9.25, True, True, 1.0, 460, "/images/dishes/dessert.png"),
            ("Cardamom Brown-Butter Croissant", "Viennoiserie", "Flaky 27-layer croissant glazed with toasted cardamom sugar.", 5.75, True, False, 1.0, 350, "/images/dishes/dessert.png"),
            ("Iced Oat Pistachio Latte", "Coffee", "Double-shot espresso layered over house pistachio cream and oat milk.", 6.50, True, False, 1.0, 210, "/images/dishes/dessert.png"),
        ],
    },
]

DRIVER_NAMES = [
    ("Arjun Mehta", "E-Bike", 4.95),
    ("Maya Lin", "Scooter", 4.91),
    ("Carlos Rivera", "E-Bike", 4.82),
    ("Elena Rostova", "Compact Car", 4.97),
    ("Devon Brooks", "Scooter", 4.88),
    ("Liam O'Connor", "E-Bike", 4.76),
    ("Priya Nair", "Scooter", 4.93),
    ("Samir Patel", "Compact Car", 4.89),
    ("Chloe Kim", "E-Bike", 4.96),
    ("Noah Alvarez", "Scooter", 4.84),
    ("Hannah Weber", "E-Bike", 4.92),
    ("Tariq Hassan", "Scooter", 4.80),
    ("Sofia Rossi", "Compact Car", 4.98),
    ("Kenji Sato", "E-Bike", 4.90),
    ("Lucas Moreau", "Scooter", 4.87),
    ("Nadia Haddad", "E-Bike", 4.94),
]


def seed_database(session: Session, ml_predict_fn=None, reset: bool = False) -> None:
    """Populate restaurants, menu items, drivers, default customer, and demo orders."""
    if reset:
        for model_cls in [
            DeliveryReport,
            ETAUpdate,
            ETARequest,
            DeliveryEvent,
            DriverAssignment,
            DriverLocation,
            WeatherSnapshot,
            TrafficSnapshot,
            RouteSnapshot,
            EtaHistory,
            TrackingEvent,
            Prediction,
            OrderItem,
            Order,
            DeliveryLocation,
            CartItem,
            MenuItem,
            MenuCategory,
            RestaurantLocation,
            Driver,
            Restaurant,
            Customer,
            User,
            ModelVersion,
            ProviderRequestLog,
        ]:
            session.exec(delete(model_cls))
        session.commit()

    # Seed role accounts & model versions idempotently even if restaurants exist
    if session.exec(select(User)).first() is None:
        session.add(User(email="customer@quickbite.demo", full_name="Aarav Sharma", role="customer", password_hash=hash_password("demo123")))
        session.add(User(email="driver@quickbite.demo", full_name="Arjun Mehta", role="driver", password_hash=hash_password("demo123"), linked_driver_id=1))
        session.add(User(email="kitchen@quickbite.demo", full_name="Saffron Kitchen Ops", role="restaurant", password_hash=hash_password("demo123"), linked_restaurant_id=1))
        session.add(User(email="admin@quickbite.demo", full_name="QuickBite Operations Admin", role="admin", password_hash=hash_password("demo123")))
        session.commit()

    if session.exec(select(ModelVersion)).first() is None:
        session.add(ModelVersion(version="quickbite-dnn-v2.0.0", architecture="Multi-Input Embedding + Quantile DNN", mae=1.913, rmse=2.523, r2=0.9724, mape_pct=10.82, p10_p90_coverage_pct=88.9, is_active=True))
        session.commit()

    existing = session.exec(select(Restaurant)).first()
    if existing is not None:
        return

    customer = Customer(
        id=1,
        name="Aarav Sharma",
        phone="+1 (415) 890-3412",
        email="aarav.sharma@quickbite.demo",
        default_address="742 Evergreen Terrace, Apt 4B",
        neighborhood="Midtown Central",
        latitude=37.7795,
        longitude=-122.4148,
    )
    session.add(customer)

    for idx, (name, vehicle, rating) in enumerate(DRIVER_NAMES, start=1):
        prof = DRIVER_PROFILES[idx]
        session.add(
            Driver(
                id=idx,
                name=name,
                phone=f"+1 (415) 555-01{idx:02d}",
                vehicle_type=vehicle,
                rating=rating,
                experience_months=prof["experience_months"],
                avg_speed_kmh=prof["avg_speed_kmh"],
                on_time_rate=prof["on_time_rate"],
                is_available=True,
            )
        )

    for r_data in RESTAURANT_SEED_DATA:
        menu_rows = r_data["menu"]
        r_obj = Restaurant(**{k: v for k, v in r_data.items() if k != "menu"})
        session.add(r_obj)
        session.flush()
        session.add(
            RestaurantLocation(
                restaurant_id=r_obj.id,
                address=r_obj.address,
                neighborhood=r_obj.neighborhood,
                latitude=r_obj.latitude,
                longitude=r_obj.longitude,
                delivery_radius_km=r_obj.delivery_radius_km,
            )
        )
        seen_cats: list[str] = []
        for m_name, cat, desc, price, veg, pop, comp, cal, img in menu_rows:
            if cat not in seen_cats:
                seen_cats.append(cat)
                session.add(MenuCategory(restaurant_id=r_obj.id, name=cat, sort_order=len(seen_cats)))
            session.add(
                MenuItem(
                    restaurant_id=r_obj.id,
                    name=m_name,
                    category=cat,
                    description=desc,
                    price=price,
                    is_vegetarian=veg,
                    is_popular=pop,
                    prep_complexity=comp,
                    calories=cal,
                    image_url=img,
                )
            )

    session.commit()

    # Seed two realistic orders (1 active in-flight, 1 completed with full report)
    if ml_predict_fn is not None:
        _seed_demo_orders(session, ml_predict_fn)


def _seed_demo_orders(session: Session, ml_predict_fn) -> None:
    now = datetime.now(timezone.utc)

    # Demo Order 1: Active on-the-way order from Kuro Ramen House (rest_id=3)
    rest3 = session.get(Restaurant, 3)
    drv1 = session.get(Driver, 1)
    assert rest3 is not None and drv1 is not None

    init_pred = ml_predict_fn(
        {
            "restaurant_id": 3,
            "driver_id": 1,
            "distance_km": 3.8,
            "remaining_distance_km": 3.8,
            "base_prep_time_min": float(rest3.avg_prep_time_min),
            "kitchen_workload": 0.58,
            "prep_remaining_ratio": 1.0,
            "order_item_count": 2,
            "order_complexity": 2.1,
            "driver_experience_months": drv1.experience_months,
            "driver_avg_speed_kmh": drv1.avg_speed_kmh,
            "driver_on_time_rate": drv1.on_time_rate,
            "traffic_level": "Moderate",
            "weather_condition": "Clear",
            "time_of_day": "Dinner Peak",
            "is_weekend": 0,
            "stage_progress": 0.0,
        }
    )

    mid_pred = ml_predict_fn(
        {
            "restaurant_id": 3,
            "driver_id": 1,
            "distance_km": 3.8,
            "remaining_distance_km": 2.1,
            "base_prep_time_min": float(rest3.avg_prep_time_min),
            "kitchen_workload": 0.58,
            "prep_remaining_ratio": 0.0,
            "order_item_count": 2,
            "order_complexity": 2.1,
            "driver_experience_months": drv1.experience_months,
            "driver_avg_speed_kmh": drv1.avg_speed_kmh,
            "driver_on_time_rate": drv1.on_time_rate,
            "traffic_level": "High",
            "weather_condition": "Clear",
            "time_of_day": "Dinner Peak",
            "is_weekend": 0,
            "stage_progress": 0.62,
        }
    )

    placed_1 = now - timedelta(minutes=16)
    geom_1 = _build_grid_fallback_geometry(rest3.latitude, rest3.longitude, 37.7795, -122.4148)
    o1 = Order(
        order_code="QB-84219",
        customer_id=1,
        restaurant_id=3,
        driver_id=1,
        customer_name="Aarav Sharma",
        contact_phone="+1 (415) 890-3412",
        delivery_address="742 Evergreen Terrace, Apt 4B",
        neighborhood="Midtown Central",
        payment_method="Demo Online Payment",
        payment_status="Paid (Demo)",
        subtotal=27.75,
        delivery_fee=1.99,
        taxes=2.36,
        total_amount=32.10,
        status="En route",
        stage_index=5,
        stage_progress=0.62,
        tracking_mode="simulated",
        distance_km=3.8,
        remaining_distance_km=2.1,
        route_distance_km=3.8,
        travel_time_min=11.4,
        freeflow_travel_time_min=7.8,
        congestion_ratio=1.46,
        average_speed_kmh=20.0,
        traffic_incident_count=1,
        kitchen_workload=0.58,
        prep_remaining_ratio=0.0,
        prep_progress_pct=100,
        order_item_count=2,
        order_complexity=2.1,
        traffic_level="High",
        traffic_multiplier=1.58,
        weather_condition="Clear",
        weather_severity=0.0,
        temperature_c=19.2,
        rainfall_mm=0.0,
        humidity=58.0,
        wind_speed_kmh=11.5,
        time_of_day="Dinner Peak",
        is_peak_hour=1,
        is_weekend=0,
        pickup_lat=rest3.latitude,
        pickup_lng=rest3.longitude,
        dropoff_lat=37.7795,
        dropoff_lng=-122.4148,
        driver_lat=geom_1[6][1],
        driver_lng=geom_1[6][0],
        route_geometry_json=json.dumps(geom_1),
        data_freshness_json=json.dumps({"routing": {"provider": "seeded_demo", "is_live": False, "freshness_status": "seeded_demo"}, "traffic": {"provider": "seeded_demo", "is_live": False, "freshness_status": "seeded_demo"}, "weather": {"provider": "seeded_demo", "is_live": False, "freshness_status": "seeded_demo"}, "driver_gps": {"mode": "simulated", "is_live": False}}),
        initial_eta_min=init_pred["p50_min"],
        initial_p10_min=init_pred["p10_min"],
        initial_p90_min=init_pred["p90_min"],
        current_remaining_eta_min=mid_pred["p50_min"],
        current_p10_min=mid_pred["p10_min"],
        current_p90_min=mid_pred["p90_min"],
        elapsed_min=16.0,
        placed_at=placed_1,
        updated_at=now,
    )
    session.add(o1)
    session.flush()

    m3 = session.exec(select(MenuItem).where(MenuItem.restaurant_id == 3)).all()
    session.add(OrderItem(order_id=o1.id, menu_item_id=m3[0].id, item_name=m3[0].name, quantity=1, unit_price=m3[0].price, line_total=m3[0].price))
    session.add(OrderItem(order_id=o1.id, menu_item_id=m3[2].id, item_name=m3[2].name, quantity=1, unit_price=m3[2].price, line_total=m3[2].price))

    session.add(
        Prediction(
            order_id=o1.id,
            order_code=o1.order_code,
            trigger_source="order_placement",
            model_version=init_pred["model_version"],
            latency_ms=init_pred["latency_ms"],
            p10_min=init_pred["p10_min"],
            p50_min=init_pred["p50_min"],
            p90_min=init_pred["p90_min"],
            total_projected_min=init_pred["p50_min"],
            features_json=json.dumps({"distance_km": 3.8, "traffic_level": "Moderate", "weather_condition": "Clear"}),
            shap_json=json.dumps([]),
            created_at=placed_1,
        )
    )
    session.add(
        Prediction(
            order_id=o1.id,
            order_code=o1.order_code,
            trigger_source="condition_event",
            model_version=mid_pred["model_version"],
            latency_ms=mid_pred["latency_ms"],
            p10_min=mid_pred["p10_min"],
            p50_min=mid_pred["p50_min"],
            p90_min=mid_pred["p90_min"],
            total_projected_min=round(16.0 + mid_pred["p50_min"], 1),
            features_json=json.dumps({"remaining_distance_km": 2.1, "traffic_level": "High", "weather_condition": "Clear"}),
            shap_json=json.dumps([]),
            created_at=now - timedelta(minutes=2),
        )
    )

    session.add(
        TrackingEvent(
            order_id=o1.id,
            event_type="stage_update",
            stage_name="Order placed",
            description="Order confirmed by Kuro Ramen House",
            reason="Initial DNN prediction from restaurant load and route distance",
            previous_eta_min=init_pred["p50_min"],
            new_eta_min=init_pred["p50_min"],
            delta_min=0.0,
            event_time_label=(placed_1).strftime("%I:%M %p").lstrip("0"),
            elapsed_min=0.0,
            created_at=placed_1,
        )
    )
    session.add(
        TrackingEvent(
            order_id=o1.id,
            event_type="stage_update",
            stage_name="Driver picked up",
            description="Arjun Mehta picked up your order and departed",
            reason="Kitchen finished 1.5 min ahead of baseline schedule",
            previous_eta_min=init_pred["p50_min"],
            new_eta_min=round(max(6.0, init_pred["p50_min"] - 11.5), 1),
            delta_min=-1.5,
            event_time_label=(placed_1 + timedelta(minutes=11)).strftime("%I:%M %p").lstrip("0"),
            elapsed_min=11.0,
            created_at=placed_1 + timedelta(minutes=11),
        )
    )
    session.add(
        TrackingEvent(
            order_id=o1.id,
            event_type="traffic_deterioration",
            stage_name="En route",
            description="Congestion detected on Oak & Market corridor",
            reason="Traffic shifted from Moderate to High along remaining 2.1 km",
            previous_eta_min=round(11.0 + max(6.0, init_pred["p50_min"] - 11.5), 1),
            new_eta_min=round(16.0 + mid_pred["p50_min"], 1),
            delta_min=round((16.0 + mid_pred["p50_min"]) - init_pred["p50_min"], 1),
            event_time_label=(now - timedelta(minutes=2)).strftime("%I:%M %p").lstrip("0"),
            elapsed_min=16.0,
            created_at=now - timedelta(minutes=2),
        )
    )

    session.add(EtaHistory(order_id=o1.id, step_index=0, elapsed_min=0.0, remaining_eta_min=init_pred["p50_min"], projected_total_eta_min=init_pred["p50_min"], p10_min=init_pred["p10_min"], p90_min=init_pred["p90_min"], label="Order placed", delta_from_prev_min=0.0, created_at=placed_1))
    session.add(EtaHistory(order_id=o1.id, step_index=1, elapsed_min=11.0, remaining_eta_min=round(max(6.0, init_pred["p50_min"] - 12.5), 1), projected_total_eta_min=round(init_pred["p50_min"] - 1.5, 1), p10_min=round(init_pred["p10_min"] - 1.5, 1), p90_min=round(init_pred["p90_min"] - 1.5, 1), label="Driver picked up", delta_from_prev_min=-1.5, created_at=placed_1 + timedelta(minutes=11)))
    session.add(EtaHistory(order_id=o1.id, step_index=2, elapsed_min=16.0, remaining_eta_min=mid_pred["p50_min"], projected_total_eta_min=round(16.0 + mid_pred["p50_min"], 1), p10_min=round(16.0 + mid_pred["p10_min"], 1), p90_min=round(16.0 + mid_pred["p90_min"], 1), label="Traffic High", delta_from_prev_min=round((16.0 + mid_pred["p50_min"]) - (init_pred["p50_min"] - 1.5), 1), created_at=now - timedelta(minutes=2)))

    # Demo Order 2: Completed delivered order from Saffron & Ember (rest_id=1) with full DeliveryReport
    rest1 = session.get(Restaurant, 1)
    drv4 = session.get(Driver, 4)
    assert rest1 is not None and drv4 is not None

    o2_init = ml_predict_fn(
        {
            "restaurant_id": 1,
            "driver_id": 4,
            "distance_km": 4.4,
            "remaining_distance_km": 4.4,
            "base_prep_time_min": float(rest1.avg_prep_time_min),
            "kitchen_workload": 0.52,
            "prep_remaining_ratio": 1.0,
            "order_item_count": 3,
            "order_complexity": 2.4,
            "driver_experience_months": drv4.experience_months,
            "driver_avg_speed_kmh": drv4.avg_speed_kmh,
            "driver_on_time_rate": drv4.on_time_rate,
            "traffic_level": "Moderate",
            "weather_condition": "Clear",
            "time_of_day": "Lunch Peak",
            "is_weekend": 0,
            "stage_progress": 0.0,
        }
    )
    o2_mid = ml_predict_fn(
        {
            "restaurant_id": 1,
            "driver_id": 4,
            "distance_km": 4.4,
            "remaining_distance_km": 2.6,
            "base_prep_time_min": float(rest1.avg_prep_time_min),
            "kitchen_workload": 0.52,
            "prep_remaining_ratio": 0.0,
            "order_item_count": 3,
            "order_complexity": 2.4,
            "driver_experience_months": drv4.experience_months,
            "driver_avg_speed_kmh": drv4.avg_speed_kmh,
            "driver_on_time_rate": drv4.on_time_rate,
            "traffic_level": "Moderate",
            "weather_condition": "Light Rain",
            "time_of_day": "Lunch Peak",
            "is_weekend": 0,
            "stage_progress": 0.55,
        }
    )

    placed_2 = now - timedelta(hours=3, minutes=10)
    actual_2 = round(o2_init["p50_min"] + 2.4, 1)
    delivered_2 = placed_2 + timedelta(minutes=actual_2)
    final_proj_2 = round(20.0 + o2_mid["p50_min"], 1)

    geom_2 = _build_grid_fallback_geometry(rest1.latitude, rest1.longitude, 37.7795, -122.4148)
    o2 = Order(
        order_code="QB-83904",
        customer_id=1,
        restaurant_id=1,
        driver_id=4,
        customer_name="Aarav Sharma",
        contact_phone="+1 (415) 890-3412",
        delivery_address="742 Evergreen Terrace, Apt 4B",
        neighborhood="Midtown Central",
        payment_method="Demo Online Payment",
        payment_status="Paid (Demo)",
        subtotal=38.50,
        delivery_fee=2.49,
        taxes=3.27,
        total_amount=44.26,
        status="Delivered",
        stage_index=7,
        stage_progress=1.0,
        tracking_mode="simulated",
        distance_km=4.4,
        remaining_distance_km=0.0,
        route_distance_km=4.4,
        travel_time_min=13.2,
        freeflow_travel_time_min=9.5,
        congestion_ratio=1.39,
        average_speed_kmh=22.4,
        kitchen_workload=0.52,
        prep_remaining_ratio=0.0,
        prep_progress_pct=100,
        order_item_count=3,
        order_complexity=2.4,
        traffic_level="Moderate",
        traffic_multiplier=1.28,
        weather_condition="Light Rain",
        weather_severity=0.45,
        temperature_c=15.4,
        rainfall_mm=1.8,
        humidity=82.0,
        wind_speed_kmh=18.0,
        time_of_day="Lunch Peak",
        is_peak_hour=1,
        is_weekend=0,
        pickup_lat=rest1.latitude,
        pickup_lng=rest1.longitude,
        dropoff_lat=37.7795,
        dropoff_lng=-122.4148,
        driver_lat=37.7795,
        driver_lng=-122.4148,
        route_geometry_json=json.dumps(geom_2),
        data_freshness_json=json.dumps({"routing": {"provider": "seeded_demo", "is_live": False, "freshness_status": "seeded_demo"}, "traffic": {"provider": "seeded_demo", "is_live": False, "freshness_status": "seeded_demo"}, "weather": {"provider": "seeded_demo", "is_live": False, "freshness_status": "seeded_demo"}, "driver_gps": {"mode": "simulated", "is_live": False}}),
        initial_eta_min=o2_init["p50_min"],
        initial_p10_min=o2_init["p10_min"],
        initial_p90_min=o2_init["p90_min"],
        current_remaining_eta_min=0.0,
        current_p10_min=final_proj_2 - 2.0,
        current_p90_min=final_proj_2 + 2.0,
        elapsed_min=actual_2,
        actual_delivery_min=actual_2,
        prep_duration_min=17.5,
        placed_at=placed_2,
        updated_at=delivered_2,
        delivered_at=delivered_2,
    )
    session.add(o2)
    session.flush()

    m1 = session.exec(select(MenuItem).where(MenuItem.restaurant_id == 1)).all()
    session.add(OrderItem(order_id=o2.id, menu_item_id=m1[0].id, item_name=m1[0].name, quantity=1, unit_price=m1[0].price, line_total=m1[0].price))
    session.add(OrderItem(order_id=o2.id, menu_item_id=m1[1].id, item_name=m1[1].name, quantity=2, unit_price=m1[1].price, line_total=m1[1].price * 2))

    session.add(EtaHistory(order_id=o2.id, step_index=0, elapsed_min=0.0, remaining_eta_min=o2_init["p50_min"], projected_total_eta_min=o2_init["p50_min"], p10_min=o2_init["p10_min"], p90_min=o2_init["p90_min"], label="Order placed", delta_from_prev_min=0.0, created_at=placed_2))
    session.add(EtaHistory(order_id=o2.id, step_index=1, elapsed_min=17.5, remaining_eta_min=round(o2_mid["p50_min"] - 1.5, 1), projected_total_eta_min=round(17.5 + o2_mid["p50_min"] - 1.5, 1), p10_min=round(17.5 + o2_mid["p10_min"] - 1.5, 1), p90_min=round(17.5 + o2_mid["p90_min"] - 1.5, 1), label="Driver picked up", delta_from_prev_min=-0.8, created_at=placed_2 + timedelta(minutes=17.5)))
    session.add(EtaHistory(order_id=o2.id, step_index=2, elapsed_min=22.0, remaining_eta_min=o2_mid["p50_min"], projected_total_eta_min=final_proj_2, p10_min=round(20.0 + o2_mid["p10_min"], 1), p90_min=round(20.0 + o2_mid["p90_min"], 1), label="Light Rain detected", delta_from_prev_min=round(final_proj_2 - (17.5 + o2_mid["p50_min"] - 1.5), 1), created_at=placed_2 + timedelta(minutes=22)))
    session.add(EtaHistory(order_id=o2.id, step_index=3, elapsed_min=actual_2, remaining_eta_min=0.0, projected_total_eta_min=actual_2, p10_min=actual_2, p90_min=actual_2, label="Delivered", delta_from_prev_min=round(actual_2 - final_proj_2, 1), created_at=delivered_2))

    session.add(
        TrackingEvent(
            order_id=o2.id,
            event_type="stage_update",
            stage_name="Order placed",
            description="Order received by Saffron & Ember",
            reason="Initial DNN quantile inference completed",
            previous_eta_min=o2_init["p50_min"],
            new_eta_min=o2_init["p50_min"],
            delta_min=0.0,
            event_time_label=placed_2.strftime("%I:%M %p").lstrip("0"),
            elapsed_min=0.0,
            created_at=placed_2,
        )
    )
    session.add(
        TrackingEvent(
            order_id=o2.id,
            event_type="rainfall_increase",
            stage_name="On the way",
            description="Light rain started along Midtown corridor",
            reason="Weather updated from Clear to Light Rain, adding minor travel caution",
            previous_eta_min=o2_init["p50_min"],
            new_eta_min=final_proj_2,
            delta_min=round(final_proj_2 - o2_init["p50_min"], 1),
            event_time_label=(placed_2 + timedelta(minutes=22)).strftime("%I:%M %p").lstrip("0"),
            elapsed_min=22.0,
            created_at=placed_2 + timedelta(minutes=22),
        )
    )
    session.add(
        TrackingEvent(
            order_id=o2.id,
            event_type="stage_update",
            stage_name="Delivered",
            description="Order handed to customer at front door",
            reason="Journey completed and actual duration recorded",
            previous_eta_min=final_proj_2,
            new_eta_min=actual_2,
            delta_min=round(actual_2 - final_proj_2, 1),
            event_time_label=delivered_2.strftime("%I:%M %p").lstrip("0"),
            elapsed_min=actual_2,
            created_at=delivered_2,
        )
    )

    factors = [
        {"factor": "Restaurant preparation", "impact_min": 1.8, "direction": "delay"},
        {"factor": "Route distance", "impact_min": 2.4, "direction": "delay"},
        {"factor": "Weather conditions", "impact_min": 2.1, "direction": "delay"},
        {"factor": "Traffic conditions", "impact_min": 0.9, "direction": "delay"},
        {"factor": "Driver performance", "impact_min": -1.9, "direction": "faster"},
    ]
    err = round(actual_2 - o2_init["p50_min"], 1)
    session.add(
        DeliveryReport(
            order_id=o2.id,
            order_code=o2.order_code,
            initial_predicted_eta_min=o2_init["p50_min"],
            final_predicted_eta_min=final_proj_2,
            actual_delivery_time_min=actual_2,
            prediction_error_min=err,
            abs_error_min=abs(err),
            within_initial_interval=(o2_init["p10_min"] <= actual_2 <= o2_init["p90_min"]),
            initial_window_label=f"{o2_init['p10_min']:.0f}–{o2_init['p90_min']:.0f} min",
            final_window_label=f"{final_proj_2 - 2:.0f}–{final_proj_2 + 2:.0f} min",
            prep_duration_min=17.5,
            delivery_duration_min=round(actual_2 - 17.5, 1),
            total_journey_duration_min=actual_2,
            factor_contributions_json=json.dumps(factors),
            summary_text=(
                f"Initial DNN estimate was {o2_init['p50_min']:.0f} min (P10–P90: {o2_init['p10_min']:.0f}–{o2_init['p90_min']:.0f} min). "
                f"Mid-route light rain shifted the projection to {final_proj_2:.0f} min, and Elena Rostova completed delivery in {actual_2:.1f} min."
            ),
            created_at=delivered_2,
        )
    )
    session.commit()
