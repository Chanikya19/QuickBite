"""Live provider smoke test across 3 real geographic regions (dense city, mid-size town, suburb)."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.app.database_v4 import get_session, init_db_and_seed
from backend.app.services.discovery_service import discover_nearby
from backend.app.services.eta_service import estimate_eta
from backend.app.services.geo_service import geocode_search

TEST_LOCATIONS = [
    ("Dense City", "Soho, London, UK"),
    ("Mid-size Town", "Cambridge, UK"),
    ("Suburb", "Redmond, Washington, USA"),
]


async def run_smoke() -> int:
    init_db_and_seed()
    summary = []

    with get_session() as session:
        for label, query in TEST_LOCATIONS:
            print(f"\n=== [{label}] Geocoding: {query} ===")
            geo = await geocode_search(query, limit=1)
            if not geo["results"]:
                print("  Geocode failed:", geo)
                return 1
            loc = geo["results"][0]
            print(f"  Coords: ({loc['latitude']:.4f}, {loc['longitude']:.4f}) via {geo['provider']}")

            disc = await discover_nearby(session, lat=loc["latitude"], lon=loc["longitude"], radius_km=2.0)
            print(f"  Discovered: {disc['count']} businesses via {disc['provider']} (cache_hit={disc['cache_hit']})")
            if disc["count"] == 0:
                disc = await discover_nearby(session, lat=loc["latitude"], lon=loc["longitude"], radius_km=5.0)
                print(f"  Expanded 5km: {disc['count']} businesses")

            if disc["restaurants"]:
                first = disc["restaurants"][0]
                eta = await estimate_eta(
                    session,
                    restaurant_id=first["id"],
                    customer_lat=loc["latitude"] + 0.008,
                    customer_lon=loc["longitude"] + 0.008,
                    num_items=2,
                )
                print(
                    f"  Sample ETA for '{first['name']}' ({first['data_provenance']}): "
                    f"P10={eta['p10']} P50={eta['p50']} P90={eta['p90']} min | "
                    f"route={eta['provenance']['route_provider']} ({eta['route']['road_distance_km']} km) | "
                    f"traffic={eta['provenance']['traffic_source']} | "
                    f"weather={eta['weather']['weather_code_group']} ({eta['weather']['temperature_c']}C)"
                )
                summary.append({
                    "region": label,
                    "query": query,
                    "coords": [round(loc["latitude"], 4), round(loc["longitude"], 4)],
                    "discovered_count": disc["count"],
                    "sample_restaurant": first["name"],
                    "p10_p50_p90": [eta["p10"], eta["p50"], eta["p90"]],
                    "route_provider": eta["provenance"]["route_provider"],
                    "weather_group": eta["weather"]["weather_code_group"],
                })

    print("\n=== LIVE SMOKE SUMMARY ===")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(run_smoke()))
