"""Resilient HTTP client: token-bucket rate limiter, daily quotas, circuit breaker, TTL cache, backoff+jitter, and ProviderHealthLog."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import random
from threading import Lock
import time
from typing import Any, Optional

import httpx
from sqlmodel import Session

from backend.app.core.config import load_providers_config, settings
from backend.app.database_v4 import engine
from backend.app.db_models import ProviderHealthLog


class ProviderRateLimited(Exception):
    pass


class ProviderCircuitOpen(Exception):
    pass


class TokenBucketRateLimiter:
    """Thread-safe strict min-interval / token-bucket limiter per provider."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._last_call: dict[str, float] = {}
        self._tokens: dict[str, float] = {}

    def acquire_delay(self, provider: str, rate_per_sec: float) -> float:
        """Compute wait time needed to honor rate_per_sec and reserve the slot atomically."""
        if rate_per_sec <= 0:
            return 0.0
        min_interval = 1.0 / rate_per_sec
        with self._lock:
            now = time.monotonic()
            last = self._last_call.get(provider, 0.0)
            earliest = max(now, last + min_interval)
            self._last_call[provider] = earliest
            return max(0.0, earliest - now)

    async def wait_for_slot(self, provider: str, rate_per_sec: float) -> None:
        delay = self.acquire_delay(provider, rate_per_sec)
        if delay > 0:
            await asyncio.sleep(delay)

    def reset(self) -> None:
        with self._lock:
            self._last_call.clear()
            self._tokens.clear()


class DailyQuotaTracker:
    """Tracks daily external API requests against providers.yaml quotas."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._day_key = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        self._counts: dict[str, int] = {}

    def _rollover_if_needed(self) -> None:
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        if today != self._day_key:
            self._day_key = today
            self._counts.clear()

    def allow_and_increment(self, provider: str, daily_quota: Optional[int]) -> bool:
        with self._lock:
            self._rollover_if_needed()
            used = self._counts.get(provider, 0)
            if daily_quota is not None and used >= daily_quota:
                return False
            self._counts[provider] = used + 1
            return True

    def get_usage(self) -> dict[str, int]:
        with self._lock:
            self._rollover_if_needed()
            return dict(self._counts)

    def reset(self) -> None:
        with self._lock:
            self._counts.clear()


class CircuitBreaker:
    """Per-provider circuit breaker opening after consecutive failures."""

    def __init__(self, failure_threshold: int = 3, recovery_seconds: float = 45.0) -> None:
        self.failure_threshold = failure_threshold
        self.recovery_seconds = recovery_seconds
        self._lock = Lock()
        self._failures: dict[str, int] = {}
        self._open_until: dict[str, float] = {}

    def is_open(self, provider: str) -> bool:
        with self._lock:
            until = self._open_until.get(provider, 0.0)
            if until > time.monotonic():
                return True
            if until > 0:
                # Half-open: reset gate for one probe
                self._open_until.pop(provider, None)
                self._failures[provider] = max(0, self.failure_threshold - 1)
            return False

    def record_success(self, provider: str) -> None:
        with self._lock:
            self._failures[provider] = 0
            self._open_until.pop(provider, None)

    def record_failure(self, provider: str) -> None:
        with self._lock:
            cnt = self._failures.get(provider, 0) + 1
            self._failures[provider] = cnt
            if cnt >= self.failure_threshold:
                self._open_until[provider] = time.monotonic() + self.recovery_seconds

    def status_snapshot(self) -> dict[str, str]:
        with self._lock:
            now = time.monotonic()
            out: dict[str, str] = {}
            for p, cnt in self._failures.items():
                if self._open_until.get(p, 0.0) > now:
                    out[p] = "open"
                elif cnt > 0:
                    out[p] = "degraded"
                else:
                    out[p] = "closed"
            return out

    def reset(self) -> None:
        with self._lock:
            self._failures.clear()
            self._open_until.clear()


class TTLCache:
    def __init__(self) -> None:
        self._store: dict[str, tuple[float, Any]] = {}
        self._lock = Lock()

    def get(self, key: str) -> tuple[bool, Any]:
        with self._lock:
            entry = self._store.get(key)
            if not entry:
                return False, None
            expires_at, val = entry
            if time.time() > expires_at:
                return False, None
            return True, val

    def get_stale(self, key: str) -> Any | None:
        with self._lock:
            entry = self._store.get(key)
            return entry[1] if entry else None

    def set(self, key: str, value: Any, ttl_seconds: int) -> None:
        with self._lock:
            self._store[key] = (time.time() + max(1, ttl_seconds), value)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


provider_cache = TTLCache()
token_bucket = TokenBucketRateLimiter()
quota_tracker = DailyQuotaTracker()
circuit_breaker = CircuitBreaker()


def log_provider_health(
    provider: str,
    endpoint: str,
    status_code: Optional[int],
    success: bool,
    cache_hit: bool,
    latency_ms: float,
    error_message: Optional[str] = None,
) -> None:
    try:
        with Session(engine) as session:
            session.add(
                ProviderHealthLog(
                    provider=provider,
                    endpoint=endpoint,
                    status_code=status_code,
                    success=success,
                    cache_hit=cache_hit,
                    latency_ms=round(latency_ms, 2),
                    error_message=(error_message or "")[:240] or None,
                )
            )
            session.commit()
    except Exception:
        pass


def _get_provider_limits(provider: str) -> tuple[Optional[float], Optional[int]]:
    cfg = load_providers_config().get("providers", {}).get(provider, {})
    rps = cfg.get("rate_limit_per_sec")
    if rps is None and cfg.get("rate_limit_per_min"):
        rps = float(cfg["rate_limit_per_min"]) / 60.0
    quota = cfg.get("daily_quota")
    return (float(rps) if rps is not None else None), (int(quota) if quota is not None else None)


class ProviderPermanentError(Exception):
    pass


async def request_json_resilient(
    provider: str,
    endpoint: str,
    method: str,
    url: str,
    params: Optional[dict[str, Any]] = None,
    data: Optional[dict[str, Any]] = None,
    headers: Optional[dict[str, str]] = None,
    timeout_seconds: float = 8.0,
    max_retries: int = 2,
) -> dict[str, Any] | list[Any]:
    """Execute HTTP call with circuit breaker, daily quota, token-bucket rate limit, and backoff+jitter."""
    if circuit_breaker.is_open(provider):
        log_provider_health(provider, endpoint, None, False, False, 0.0, "Circuit breaker open")
        raise ProviderCircuitOpen(f"{provider} circuit open")

    rps, daily_quota = _get_provider_limits(provider)
    if not quota_tracker.allow_and_increment(provider, daily_quota):
        log_provider_health(provider, endpoint, 429, False, False, 0.0, "Daily quota reached")
        raise ProviderRateLimited(f"{provider} daily quota exhausted")

    req_headers = {"User-Agent": settings.qb_user_agent, **(headers or {})}
    last_exc: Exception | None = None

    for attempt in range(max_retries + 1):
        if rps:
            await token_bucket.wait_for_slot(provider, rps)

        t0 = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=timeout_seconds) as client:
                if method.upper() == "POST":
                    resp = await client.post(url, data=data, params=params, headers=req_headers)
                else:
                    resp = await client.get(url, params=params, headers=req_headers)
            latency_ms = (time.perf_counter() - t0) * 1000.0

            if resp.status_code in (400, 401, 403, 404):
                msg = f"HTTP {resp.status_code}"
                log_provider_health(provider, endpoint, resp.status_code, False, False, latency_ms, msg)
                raise ProviderPermanentError(msg)

            if resp.status_code == 429 or resp.status_code >= 500:
                msg = f"Transient HTTP {resp.status_code}"
                log_provider_health(provider, endpoint, resp.status_code, False, False, latency_ms, msg)
                raise httpx.HTTPStatusError(msg, request=resp.request, response=resp)

            resp.raise_for_status()
            payload = resp.json()
            circuit_breaker.record_success(provider)
            log_provider_health(provider, endpoint, resp.status_code, True, False, latency_ms)
            return payload

        except ProviderPermanentError:
            raise
        except Exception as exc:
            latency_ms = (time.perf_counter() - t0) * 1000.0
            last_exc = exc
            log_provider_health(provider, endpoint, None, False, False, latency_ms, str(exc))
            if attempt < max_retries:
                backoff = (0.4 * (2 ** attempt)) + random.uniform(0.05, 0.25)
                await asyncio.sleep(backoff)

    circuit_breaker.record_failure(provider)
    raise RuntimeError(f"{provider} failed after retries: {last_exc}")
