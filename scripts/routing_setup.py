"""Prepare regional OpenStreetMap PBF extract for self-hosted OSRM in docker-compose."""

from __future__ import annotations

import argparse
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    parser = argparse.ArgumentParser(description="Prepare OSRM regional extract")
    parser.add_argument("--region", default="great-britain/england/greater-london", help="Geofabrik region path, e.g. europe/great-britain/england/greater-london")
    args = parser.parse_args()

    osrm_dir = ROOT / "data" / "osrm"
    osrm_dir.mkdir(parents=True, exist_ok=True)
    pbf_url = f"https://download.geofabrik.de/{args.region}-latest.osm.pbf"

    print("QuickBite Self-Hosted OSRM Setup Instructions")
    print("============================================")
    print(f"Target folder : {osrm_dir}")
    print(f"Geofabrik PBF : {pbf_url}")
    print("\nRun these commands (requires Docker):")
    print(f"  1. curl -L -o {osrm_dir / 'region.osm.pbf'} {pbf_url}")
    print(f"  2. docker run --rm -t -v \"{osrm_dir}:/data\" ghcr.io/project-osrm/osrm-backend osrm-extract -p /opt/car.lua /data/region.osm.pbf")
    print(f"  3. docker run --rm -t -v \"{osrm_dir}:/data\" ghcr.io/project-osrm/osrm-backend osrm-partition /data/region.osrm")
    print(f"  4. docker run --rm -t -v \"{osrm_dir}:/data\" ghcr.io/project-osrm/osrm-backend osrm-customize /data/region.osrm")
    print("  5. docker compose --profile routing up -d osrm")
    print("\nThen set OSRM_BASE_URL=http://127.0.0.1:5000 in .env.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
