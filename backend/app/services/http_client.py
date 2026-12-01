"""Resilient HTTP client utilities: timeouts, retries, rate limiting, TTL caching, and audit logging."""

from __future__ import annotations

import logging
import time
from collections import defaultdict, deque
from threading import Lock
from typing import Any, Optional

import httpx
from sqlmodel import Session

from backend.app.core.config import settings
from backend.app.database.engine import engine
from backend.app.models.domain import ProviderRequestLog

logger = logging.getLogger("quickbite.providers")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(
        logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")
    )
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)


class ProviderPermanentError(Exception):
    """Raised on 400/401/403/404 where retrying is futile."""


class ProviderRateLimitExceeded(Exception):
    """Raised when local sliding-window quota is reached."""


class TTLCache:
    """Thread-safe in-memory TTL cache for provider deduplication."""

    def __init__(self) -> None:
        self._store: dict[str, tuple[float, Any]] = {}
        self._lock = Lock()

    def get(self, key: str) -> tuple[bool, Any, float]:
        with self._lock:
            entry = self._store.get(key)
            if not entry:
                return False, None, 0.0
            expires_at, val = entry
            now = time.time()
            if now > expires_at:
                return False, val, expires_at
            return True, val, expires_at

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


class SlidingWindowRateLimiter:
    def __init__(self, max_per_minute: int = 60) -> None:
        self.max_per_minute = max_per_minute
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def allow(self, provider: str) -> bool:
        now = time.time()
        with self._lock:
            q = self._buckets[provider]
            while q and now - q[0] > 60.0:
                q.popleft()
            if len(q) >= self.max_per_minute:
                return False
            q.append(now)
            return True


provider_cache = TTLCache()
rate_limiter = SlidingWindowRateLimiter(max_per_minute=settings.provider_rate_limit_per_min)


def log_provider_request(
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
                ProviderRequestLog(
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
    except Exception as exc:  # pragma: no cover
        logger.debug("Failed to persist ProviderRequestLog: %s", exc)


async def fetch_json_with_retry(
    provider: str,
    endpoint_label: str,
    url: str,
    params: Optional[dict[str, Any]] = None,
    headers: Optional[dict[str, str]] = None,
    timeout_seconds: float = 8.0,
    max_retries: int = 2,
) -> dict[str, Any]:
    """Perform async HTTP GET with rate limiting, timeouts, and exponential backoff on transient failures."""
    if not rate_limiter.allow(provider):
        log_provider_request(provider, endpoint_label, 429, False, False, 0.0, "Local rate limit reached")
        raise ProviderRateLimitExceeded(f"Rate limit exceeded for {provider}")

    last_exc: Exception | None = None
    for attempt in range(max_retries + 1):
        t0 = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=timeout_seconds) as client:
                resp = await client.get(url, params=params, headers=headers)
            latency_ms = (time.perf_counter() - t0) * 1000.0

            if resp.status_code in (400, 401, 403, 404):
                msg = f"{provider} HTTP {resp.status_code} on {endpoint_label}"
                log_provider_request(provider, endpoint_label, resp.status_code, False, False, latency_ms, msg)
                raise ProviderPermanentError(msg)

            if resp.status_code == 429 or resp.status_code >= 500:
                msg = f"{provider} transient HTTP {resp.status_code}"
                log_provider_request(provider, endpoint_label, resp.status_code, False, False, latency_ms, msg)
                raise httpx.HTTPStatusError(msg, request=resp.request, response=resp)

            resp.raise_for_status()
            data = resp.json()
            log_provider_request(provider, endpoint_label, resp.status_code, True, False, latency_ms)
            return data

        except ProviderPermanentError:
            raise
        except Exception as exc:
            latency_ms = (time.perf_counter() - t0) * 1000.0
            last_exc = exc
            log_provider_request(provider, endpoint_label, None, False, False, latency_ms, str(exc))
            if attempt < max_retries:
                backoff = 0.4 * (2**attempt)
                await _async_sleep(backoff)

    raise RuntimeError(f"{provider} request failed after retries: {last_exc}")


async def _async_sleep(seconds: float) -> None:
    import asyncio
    await asyncio.sleep(seconds)
