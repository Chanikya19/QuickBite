"""Open-Meteo Weather Intelligence Service with hourly forecast selection and TTL caching."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
from sqlmodel import Session

from backend.app.core.config import settings
from backend.app.models.domain import WeatherSnapshot
from backend.app.services.http_client import (
    fetch_json_with_retry,
    log_provider_request,
    provider_cache,
)


def classify_weather(weather_code: int, rainfall_mm: float) -> tuple[str, float]:
    """Map WMO weather code & rainfall (mm) to QuickBite weather_condition and severity (0-1)."""
    if rainfall_mm >= 4.0 or weather_code in (65, 82, 95, 96, 99):
        return "Heavy Rain", min(1.0, round(0.72 + min(0.28, rainfall_mm * 0.03), 3))
    if rainfall_mm > 0.1 or weather_code in (51, 53, 55, 61, 63, 80, 81):
        return "Light Rain", min(0.70, round(0.35 + min(0.30, rainfall_mm * 0.08), 3))
    if weather_code in (45, 48):
        return "Foggy", 0.58
    if weather_code in (2, 3):
        return "Overcast", 0.15
    return "Clear", 0.0


async def fetch_route_weather(
    lat: float,
    lng: float,
    eta_offset_min: float = 25.0,
    session: Session | None = None,
    order_id: int | None = None,
) -> dict[str, Any]:
    """Fetch current + hourly forecast weather from Open-Meteo for the estimated delivery window."""
    cache_key = f"weather:{round(lat, 2)},{round(lng, 2)}"
    hit, cached, _ = provider_cache.get(cache_key)
    if hit and cached is not None:
        log_provider_request("open_meteo", "forecast", 200, True, True, 0.2)
        res = {**cached, "freshness_status": "cached"}
        if session is not None and order_id is not None:
            _persist_weather_snapshot(session, order_id, lat, lng, res)
        return res

    try:
        data = await fetch_json_with_retry(
            provider="open_meteo",
            endpoint_label="forecast",
            url="https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": round(lat, 4),
                "longitude": round(lng, 4),
                "current": "temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m",
                "hourly": "temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m",
                "forecast_days": 1,
                "timezone": "UTC",
            },
            timeout_seconds=settings.open_meteo_timeout_seconds,
        )
        curr = data.get("current", {})
        hourly = data.get("hourly", {})
        target_dt = datetime.now(timezone.utc) + timedelta(minutes=eta_offset_min)
        target_hour_prefix = target_dt.strftime("%Y-%m-%dT%H")

        temp_c = float(curr.get("temperature_2m", 18.0))
        humidity = float(curr.get("relative_humidity_2m", 60.0))
        rain_mm = float(curr.get("rain") if curr.get("rain") is not None else curr.get("precipitation", 0.0))
        wind_kmh = float(curr.get("wind_speed_10m", 10.0))
        wcode = int(curr.get("weather_code", 0))
        forecast_hour_label = curr.get("time")

        # Blend or select matching forecast hour for delivery arrival window
        times = hourly.get("time", [])
        for idx, t_str in enumerate(times):
            if str(t_str).startswith(target_hour_prefix):
                h_rain = hourly.get("rain", [rain_mm])[idx]
                h_prec = hourly.get("precipitation", [rain_mm])[idx]
                h_code = hourly.get("weather_code", [wcode])[idx]
                h_temp = hourly.get("temperature_2m", [temp_c])[idx]
                h_hum = hourly.get("relative_humidity_2m", [humidity])[idx]
                h_wind = hourly.get("wind_speed_10m", [wind_kmh])[idx]
                # Use worst of current vs upcoming delivery hour for rainfall safety
                if float(h_rain or h_prec or 0.0) > rain_mm:
                    rain_mm = float(h_rain or h_prec or 0.0)
                    wcode = int(h_code or wcode)
                temp_c = float(h_temp if h_temp is not None else temp_c)
                humidity = float(h_hum if h_hum is not None else humidity)
                wind_kmh = float(h_wind if h_wind is not None else wind_kmh)
                forecast_hour_label = t_str
                break

        condition, severity = classify_weather(wcode, rain_mm)
        res = {
            "temperature_c": round(temp_c, 1),
            "rainfall_mm": round(rain_mm, 2),
            "humidity": round(humidity, 1),
            "wind_speed_kmh": round(wind_kmh, 1),
            "weather_code": wcode,
            "weather_condition": condition,
            "weather_severity": severity,
            "forecast_hour": forecast_hour_label,
            "provider": "open_meteo",
            "is_live": True,
            "freshness_status": "live",
            "fetched_at": datetime.now(timezone.utc).isoformat(),
        }
        provider_cache.set(cache_key, res, ttl_seconds=settings.weather_cache_ttl_seconds)
        if session is not None and order_id is not None:
            _persist_weather_snapshot(session, order_id, lat, lng, res)
        return res

    except Exception:
        stale = provider_cache.get_stale(cache_key)
        if stale is not None:
            res = {**stale, "freshness_status": "stale_cache", "is_live": False}
            if session is not None and order_id is not None:
                _persist_weather_snapshot(session, order_id, lat, lng, res)
            return res

        res = {
            "temperature_c": 19.0,
            "rainfall_mm": 0.0,
            "humidity": 55.0,
            "wind_speed_kmh": 11.0,
            "weather_code": 1,
            "weather_condition": "Clear",
            "weather_severity": 0.0,
            "forecast_hour": None,
            "provider": "weather_unavailable_fallback",
            "is_live": False,
            "freshness_status": "unavailable_fallback",
            "fetched_at": datetime.now(timezone.utc).isoformat(),
        }
        if session is not None and order_id is not None:
            _persist_weather_snapshot(session, order_id, lat, lng, res)
        return res


def _persist_weather_snapshot(
    session: Session, order_id: int, lat: float, lng: float, res: dict[str, Any]
) -> None:
    session.add(
        WeatherSnapshot(
            order_id=order_id,
            latitude=lat,
            longitude=lng,
            temperature_c=res["temperature_c"],
            rainfall_mm=res["rainfall_mm"],
            humidity=res["humidity"],
            wind_speed_kmh=res["wind_speed_kmh"],
            weather_code=res["weather_code"],
            weather_condition=res["weather_condition"],
            weather_severity=res["weather_severity"],
            forecast_hour=res.get("forecast_hour"),
            provider=res["provider"],
            is_live=res["is_live"],
            freshness_status=res["freshness_status"],
        )
    )
