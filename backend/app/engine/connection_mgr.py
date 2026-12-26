import asyncio
import json
import logging
from typing import Dict, Set, Any
from fastapi import WebSocket

logger = logging.getLogger(__name__)


class ConnectionManager:
    """
    High-throughput WebSocket manager supporting multiplexed symbol subscription 
    and authenticated user direct streams with non-blocking concurrent broadcasts.
    """
    def __init__(self) -> None:
        # All connected clients: socket -> set of subscribed symbols
        self.active_connections: Dict[WebSocket, Set[str]] = {}
        # Symbol Pub/Sub mapping: symbol -> set of subscribed WebSockets
        self.symbol_subscribers: Dict[str, Set[WebSocket]] = {}
        # Authenticated user direct stream mapping: user_id -> set of WebSockets
        self.user_connections: Dict[str, Set[WebSocket]] = {}
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self.active_connections[websocket] = set()
        logger.info(f"WebSocket client connected. Total active: {len(self.active_connections)}")

    async def disconnect(self, websocket: WebSocket, user_id: str | None = None) -> None:
        async with self._lock:
            subscribed_symbols = self.active_connections.pop(websocket, set())
            for symbol in subscribed_symbols:
                if symbol in self.symbol_subscribers:
                    self.symbol_subscribers[symbol].discard(websocket)
                    if not self.symbol_subscribers[symbol]:
                        del self.symbol_subscribers[symbol]
            
            if user_id and user_id in self.user_connections:
                self.user_connections[user_id].discard(websocket)
                if not self.user_connections[user_id]:
                    del self.user_connections[user_id]
            else:
                empty_users = []
                for uid, sockets in self.user_connections.items():
                    sockets.discard(websocket)
                    if not sockets:
                        empty_users.append(uid)
                for uid in empty_users:
                    del self.user_connections[uid]

        logger.info(f"WebSocket client disconnected. Remaining active: {len(self.active_connections)}")

    async def subscribe(self, websocket: WebSocket, symbols: list[str]) -> None:
        async with self._lock:
            if websocket not in self.active_connections:
                return
            for symbol in symbols:
                sym = symbol.upper()
                self.active_connections[websocket].add(sym)
                if sym not in self.symbol_subscribers:
                    self.symbol_subscribers[sym] = set()
                self.symbol_subscribers[sym].add(websocket)

    async def unsubscribe(self, websocket: WebSocket, symbols: list[str]) -> None:
        async with self._lock:
            if websocket not in self.active_connections:
                return
            for symbol in symbols:
                sym = symbol.upper()
                self.active_connections[websocket].discard(sym)
                if sym in self.symbol_subscribers:
                    self.symbol_subscribers[sym].discard(websocket)
                    if not self.symbol_subscribers[sym]:
                        del self.symbol_subscribers[sym]

    async def register_user(self, user_id: str, websocket: WebSocket) -> None:
        async with self._lock:
            if user_id not in self.user_connections:
                self.user_connections[user_id] = set()
            self.user_connections[user_id].add(websocket)

    async def broadcast_symbol(self, symbol: str, data: Any) -> None:
        sym = symbol.upper()
        async with self._lock:
            subscribers = list(self.symbol_subscribers.get(sym, set()))

        if not subscribers:
            return

        payload = json.dumps(data)
        # Send concurrently to all subscribers; prune any sockets that fail
        results = await asyncio.gather(
            *[s.send_text(payload) for s in subscribers],
            return_exceptions=True
        )

        for ws, res in zip(subscribers, results):
            if isinstance(res, Exception):
                logger.warning(f"Error broadcasting to socket, pruning: {res}")
                await self.disconnect(ws)

    async def send_user_message(self, user_id: str, data: Any) -> None:
        async with self._lock:
            sockets = list(self.user_connections.get(user_id, set()))

        if not sockets:
            return

        payload = json.dumps(data)
        results = await asyncio.gather(
            *[s.send_text(payload) for s in sockets],
            return_exceptions=True
        )

        for ws, res in zip(sockets, results):
            if isinstance(res, Exception):
                await self.disconnect(ws, user_id)

    def stats(self) -> dict:
        return {
            "total_connections": len(self.active_connections),
            "active_symbol_channels": len(self.symbol_subscribers),
            "subscribed_symbols": list(self.symbol_subscribers.keys()),
            "active_user_streams": len(self.user_connections)
        }


# Singleton connection manager instance
connection_manager = ConnectionManager()
