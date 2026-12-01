"""Honest menu resolution following Priority 1-4 without scraping or inventing prices."""

from __future__ import annotations

from typing import Any
from fastapi import HTTPException
from sqlmodel import Session, select

from backend.app.db_models import (
    DeliveryAvailability,
    MenuCategory,
    MenuItem,
    Restaurant,
    RestaurantMenu,
)
from ml.cuisine_classifier import CUISINE_PREP_PRIORS_MIN, SAMPLE_MENU_TEMPLATES


def get_restaurant_detail_payload(session: Session, restaurant_id: str) -> dict[str, Any]:
    rest = session.get(Restaurant, restaurant_id)
    if rest is None:
        raise HTTPException(status_code=404, detail=f"Restaurant '{restaurant_id}' not found.")

    da = session.exec(select(DeliveryAvailability).where(DeliveryAvailability.restaurant_id == rest.id)).first()
    menu = session.exec(select(RestaurantMenu).where(RestaurantMenu.restaurant_id == rest.id)).first()
    db_items = session.exec(select(MenuItem).where(MenuItem.restaurant_id == rest.id)).all()

    menu_source = menu.menu_source if menu else ("admin_link" if (rest.official_menu_url or rest.website) else "unavailable")
    if db_items and menu and menu.menu_source == "partner_verified":
        menu_source = "partner_verified"

    return {
        "id": rest.id,
        "osm_id": rest.osm_id,
        "name": rest.name,
        "brand": rest.brand,
        "category_tag": rest.category_tag,
        "cuisine_raw": rest.cuisine_raw,
        "cuisine_group": rest.cuisine_group,
        "cuisine_provenance": rest.cuisine_provenance,
        "address": rest.address,
        "latitude": rest.latitude,
        "longitude": rest.longitude,
        "phone": rest.phone,
        "website": rest.website,
        "official_menu_url": rest.official_menu_url or rest.website,
        "opening_hours_raw": rest.opening_hours_raw,
        "image_url": rest.image_url,
        "image_attribution": rest.image_attribution,
        "diet_vegetarian": rest.diet_vegetarian,
        "diet_vegan": rest.diet_vegan,
        "outdoor_seating": rest.outdoor_seating,
        "data_provenance": rest.data_provenance,
        "verification_status": rest.verification_status,
        "is_partner": rest.is_partner,
        "rating": rest.rating,
        "base_prep_time_min": rest.base_prep_time_min,
        "assumed_prep_time_min": rest.base_prep_time_min or CUISINE_PREP_PRIORS_MIN.get(rest.cuisine_group, 13.0),
        "prep_time_source": rest.prep_time_source,
        "delivery_status_code": da.status_code if da else "unavailable",
        "delivery_status_label": da.status_label if da else "Not integrated with QuickBite ETA",
        "delivery_supported": da.delivery_supported if da else None,
        "takeaway_supported": da.takeaway_supported if da else None,
        "drive_through_supported": da.drive_through_supported if da else None,
        "menu_source": menu_source,
        "menu_item_count": len(db_items),
    }


def get_restaurant_menu_payload(
    session: Session,
    restaurant_id: str,
    include_sample: bool = False,
) -> dict[str, Any]:
    """Resolve menu via Priority: (1) DB partner/admin verified -> (2) official URL link -> (3) sample demo (when requested) -> (4) unavailable."""
    rest = session.get(Restaurant, restaurant_id)
    if rest is None:
        raise HTTPException(status_code=404, detail=f"Restaurant '{restaurant_id}' not found.")

    menu = session.exec(select(RestaurantMenu).where(RestaurantMenu.restaurant_id == rest.id)).first()
    db_items = session.exec(select(MenuItem).where(MenuItem.restaurant_id == rest.id)).all()

    # Priority 1: Verified partner or admin-entered menu items in DB
    if db_items:
        cats = session.exec(
            select(MenuCategory).where(MenuCategory.menu_id == (menu.id if menu else -1)).order_by(MenuCategory.sort_order)
        ).all()
        cat_order = [c.name for c in cats]
        items_out = [
            {
                "id": it.id,
                "restaurant_id": it.restaurant_id,
                "category_name": it.category_name,
                "name": it.name,
                "description": it.description,
                "image_url": it.image_url,
                "price": it.price,
                "currency": it.currency,
                "price_label": f"{it.currency} {it.price:.2f}" if it.price is not None else "Price not available",
                "is_vegetarian": it.is_vegetarian,
                "is_available": it.is_available,
                "prep_complexity": it.prep_complexity,
                "data_provenance": it.data_provenance,
                "verification_status": it.verification_status,
                "updated_at": it.updated_at.isoformat(),
            }
            for it in db_items
        ]
        return {
            "restaurant_id": rest.id,
            "restaurant_name": rest.name,
            "menu_source": menu.menu_source if menu else "partner_verified",
            "verification_status": menu.verification_status if menu else "verified",
            "source_label": "Verified partner menu" if rest.is_partner else "Admin-supplied menu",
            "official_menu_url": rest.official_menu_url or rest.website,
            "is_sample": False,
            "menu_available": True,
            "categories": cat_order or sorted({it["category_name"] for it in items_out}),
            "items": items_out,
        }

    # Priority 2: Official link (do NOT scrape)
    official_url = rest.official_menu_url or rest.website
    if official_url and not include_sample:
        return {
            "restaurant_id": rest.id,
            "restaurant_name": rest.name,
            "menu_source": "admin_link",
            "verification_status": "unverified",
            "source_label": "Official restaurant website link (external)",
            "official_menu_url": official_url,
            "is_sample": False,
            "menu_available": False,
            "message": "Menu information unavailable in QuickBite. View official menu on the restaurant's own website.",
            "categories": [],
            "items": [],
        }

    # Priority 3: Sample cuisine template menu for academic demonstration ONLY (no prices, unverified)
    if include_sample:
        template_rows = SAMPLE_MENU_TEMPLATES.get(rest.cuisine_group, SAMPLE_MENU_TEMPLATES["other"])
        items_out = [
            {
                "id": f"sample-{rest.id}-{idx + 1}",
                "restaurant_id": rest.id,
                "category_name": cat,
                "name": name,
                "description": "Sample item for ETA scenario testing only",
                "image_url": None,
                "price": None,
                "currency": None,
                "price_label": "Price not available",
                "is_vegetarian": is_veg,
                "is_available": None,  # Never mark unverified items as currently available
                "prep_complexity": 1.0,
                "data_provenance": "sample",
                "verification_status": "unverified",
                "updated_at": rest.updated_at.isoformat(),
            }
            for idx, (cat, name, is_veg) in enumerate(template_rows)
        ]
        return {
            "restaurant_id": rest.id,
            "restaurant_name": rest.name,
            "menu_source": "sample_template",
            "verification_status": "unverified",
            "source_label": "Sample menu, not verified by restaurant",
            "official_menu_url": official_url,
            "is_sample": True,
            "menu_available": True,
            "message": "Sample menu, not verified by restaurant. Item names and categories only; no prices.",
            "categories": list(dict.fromkeys(cat for cat, _, _ in template_rows)),
            "items": items_out,
        }

    # Priority 4: Honest unavailable state
    return {
        "restaurant_id": rest.id,
        "restaurant_name": rest.name,
        "menu_source": "unavailable",
        "verification_status": "unverified",
        "source_label": "Menu information unavailable",
        "official_menu_url": official_url,
        "is_sample": False,
        "menu_available": False,
        "message": "Menu information unavailable",
        "categories": [],
        "items": [],
    }
