"""WebSocket connection manager for real-time order, driver location, and ETA broadcasts."""

from __future__ import annotations

import asyncio
from collections import defaultdict
from typing import Any
from fastapi import WebSocket


class OrderWebSocketManager:
    def __init__(self) -> None:
        self._connections: dict[int, set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def connect(self, order_id: int, ws: WebSocket) -> None:
        await ws.accept()
        async with self._lock:
            self._connections[order_id].add(ws)

    async def disconnect(self, order_id: int, ws: WebSocket) -> None:
        async with self._lock:
            self._connections[order_id].discard(ws)

    async def broadcast_order(self, order_id: int, payload: dict[str, Any]) -> None:
        async with self._lock:
            sockets = list(self._connections.get(order_id, set()))
        dead: list[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._connections[order_id].discard(ws)


ws_manager = OrderWebSocketManager()
