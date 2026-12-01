"""TomTom Traffic Flow & Incidents Intelligence Service."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any
from sqlmodel import Session

from backend.app.core.config import settings
from backend.app.models.domain import TrafficSnapshot
from backend.app.services.http_client import (
    fetch_json_with_retry,
    log_provider_request,
    provider_cache,
)


def classify_traffic_level(congestion_ratio: float, incident_count: int = 0) -> str:
    """Documented deterministic traffic classification from measured congestion & incidents.

    Thresholds:
    - Low:      congestion_ratio < 1.15 and incident_count == 0
    - Moderate: 1.15 <= congestion_ratio < 1.40 (or 1-2 incidents with ratio < 1.40)
    - High:     1.40 <= congestion_ratio < 1.75 (or >= 3 incidents with ratio < 1.75)
    - Severe:   congestion_ratio >= 1.75
    """
    if congestion_ratio >= 1.75:
        return "Severe"
    if congestion_ratio >= 1.40 or incident_count >= 3:
        return "High"
    if congestion_ratio >= 1.15 or incident_count >= 1:
        return "Moderate"
    return "Low"


async def analyze_route_traffic(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    route_distance_km: float,
    route_travel_time_min: float,
    route_freeflow_min: float,
    session: Session | None = None,
    order_id: int | None = None,
) -> dict[str, Any]:
    """Fetch TomTom Traffic Flow & Incidents v5 along the route, or return documented fallback."""
    mid_lat = round((origin_lat + dest_lat) / 2.0, 4)
    mid_lng = round((origin_lng + dest_lng) / 2.0, 4)
    cache_key = f"traffic:{mid_lat},{mid_lng}"

    hit, cached, _ = provider_cache.get(cache_key)
    if hit and cached is not None:
        log_provider_request("tomtom" if cached.get("is_live") else "fallback", "traffic_flow", 200, True, True, 0.2)
        res = {**cached, "freshness_status": "cached" if cached.get("is_live") else cached["freshness_status"]}
        if session is not None and order_id is not None:
            _persist_traffic_snapshot(session, order_id, res)
        return res

    api_key = settings.tomtom_api_key.strip()
    if api_key:
        try:
            flow_data = await fetch_json_with_retry(
                provider="tomtom",
                endpoint_label="traffic_flow_segment",
                url="https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/12/json",
                params={"key": api_key, "point": f"{mid_lat},{mid_lng}", "unit": "KMPH"},
                timeout_seconds=settings.tomtom_timeout_seconds,
            )
            seg = flow_data.get("flowSegmentData", {})
            curr_speed = float(seg.get("currentSpeed") or 28.0)
            free_speed = float(seg.get("freeFlowSpeed") or max(curr_speed, 35.0))
            seg_ratio = free_speed / max(5.0, curr_speed)
            route_ratio = route_travel_time_min / max(1.0, route_freeflow_min)
            congestion_ratio = round(max(1.0, (route_ratio * 0.65 + seg_ratio * 0.35)), 3)

            # Bounding box incidents query
            min_lat = min(origin_lat, dest_lat) - 0.015
            max_lat = max(origin_lat, dest_lat) + 0.015
            min_lng = min(origin_lng, dest_lng) - 0.015
            max_lng = max(origin_lng, dest_lng) + 0.015
            incidents_list: list[dict[str, Any]] = []
            try:
                inc_data = await fetch_json_with_retry(
                    provider="tomtom",
                    endpoint_label="traffic_incidents_v5",
                    url="https://api.tomtom.com/traffic/services/5/incidentDetails",
                    params={
                        "key": api_key,
                        "bbox": f"{min_lng},{min_lat},{max_lng},{max_lat}",
                        "fields": "{incidents{type,properties{iconCategory,magnitudeOfDelay,delay,events{description}}}}",
                    },
                    timeout_seconds=settings.tomtom_timeout_seconds,
                )
                for inc in inc_data.get("incidents", [])[:10]:
                    props = inc.get("properties", {})
                    events = props.get("events", [])
                    desc = events[0].get("description") if events else "Traffic incident"
                    incidents_list.append(
                        {
                            "description": desc,
                            "delay_sec": props.get("delay", 0),
                            "magnitude": props.get("magnitudeOfDelay", 0),
                        }
                    )
            except Exception:
                incidents_list = []

            incident_count = len(incidents_list)
            level = classify_traffic_level(congestion_ratio, incident_count)
            res = {
                "congestion_ratio": congestion_ratio,
                "average_speed_kmh": round(curr_speed, 1),
                "freeflow_speed_kmh": round(free_speed, 1),
                "traffic_level": level,
                "traffic_incident_count": incident_count,
                "incidents": incidents_list,
                "provider": "tomtom",
                "is_live": True,
                "freshness_status": "live",
                "fetched_at": datetime.now(timezone.utc).isoformat(),
            }
            provider_cache.set(cache_key, res, ttl_seconds=settings.traffic_cache_ttl_seconds)
            if session is not None and order_id is not None:
                _persist_traffic_snapshot(session, order_id, res)
            return res
        except Exception:
            stale = provider_cache.get_stale(cache_key)
            if stale is not None:
                res = {**stale, "freshness_status": "stale_cache", "is_live": False}
                if session is not None and order_id is not None:
                    _persist_traffic_snapshot(session, order_id, res)
                return res

    # Documented unavailable fallback (deterministic from route duration vs freeflow)
    ratio = round(max(1.0, route_travel_time_min / max(1.0, route_freeflow_min)), 3)
    avg_speed = round(max(12.0, (route_distance_km / max(0.05, route_travel_time_min / 60.0))), 1)
    level = classify_traffic_level(ratio, 0)
    res = {
        "congestion_ratio": ratio,
        "average_speed_kmh": avg_speed,
        "freeflow_speed_kmh": 34.0,
        "traffic_level": level,
        "traffic_incident_count": 0,
        "incidents": [],
        "provider": "traffic_unavailable_fallback",
        "is_live": False,
        "freshness_status": "unavailable_fallback",
        "fetched_at": datetime.now(timezone.utc).isoformat(),
    }
    provider_cache.set(cache_key, res, ttl_seconds=60)
    if session is not None and order_id is not None:
        _persist_traffic_snapshot(session, order_id, res)
    return res


def _persist_traffic_snapshot(session: Session, order_id: int, res: dict[str, Any]) -> None:
    session.add(
        TrafficSnapshot(
            order_id=order_id,
            congestion_ratio=res["congestion_ratio"],
            average_speed_kmh=res["average_speed_kmh"],
            freeflow_speed_kmh=res.get("freeflow_speed_kmh", 34.0),
            traffic_level=res["traffic_level"],
            traffic_incident_count=res["traffic_incident_count"],
            incidents_json=json.dumps(res.get("incidents", [])),
            provider=res["provider"],
            is_live=res["is_live"],
            freshness_status=res["freshness_status"],
        )
    )
