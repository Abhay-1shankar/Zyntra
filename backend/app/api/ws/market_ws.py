"""
WebSocket handler for the real-time market data stream.

Clients connect to /ws/market-data and can subscribe to live market feeds:
  { "action": "subscribe",   "symbols": ["BTCUSD", "ETHUSD"] }
  { "action": "unsubscribe", "symbols": ["BTCUSD"] }
  { "action": "ping" }

When a client subscribes, the server returns:
  1. A `subscribed` confirmation containing the latest cached tick snapshots.
  2. If available, recent 1-minute historical candles to instantly seed the chart canvas.
  3. Ongoing real-time tick & candle broadcasts received from our Binance proxy.
"""

import json
import logging
import time
from typing import Optional
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.core.security import verify_clerk_jwt_string
from app.engine.binance_proxy import (
    get_cached_candles,
    get_latest_snapshot,
    latest_ticks,
)
from app.engine.connection_mgr import connection_manager

logger = logging.getLogger("zyntra.market_ws")
router = APIRouter()

# Default fallback quote if upstream hasn't ticked yet
FALLBACK_SNAPSHOTS = {
    "BTCUSD": {"symbol": "BTCUSD", "bid": 69420.00, "ask": 69420.50, "spread": 0.5, "digits": 2, "asset_class": "crypto"},
    "ETHUSD": {"symbol": "ETHUSD", "bid": 2510.00, "ask": 2510.40, "spread": 0.4, "digits": 2, "asset_class": "crypto"},
    "XAUUSD": {"symbol": "XAUUSD", "bid": 2684.00, "ask": 2684.35, "spread": 0.35, "digits": 2, "asset_class": "commodities"},
    "EURUSD": {"symbol": "EURUSD", "bid": 1.05420, "ask": 1.05432, "spread": 0.00012, "digits": 5, "asset_class": "forex"},
    "US500": {"symbol": "US500", "bid": 5980.00, "ask": 5980.50, "spread": 0.5, "digits": 2, "asset_class": "indices"},
}


def _build_snapshots(symbols: list[str]) -> list[dict]:
    snaps = []
    now_ms = int(time.time() * 1000)
    for sym in symbols:
        clean_sym = sym.upper()
        snap = get_latest_snapshot(clean_sym)
        if snap:
            snaps.append(snap)
        elif clean_sym in FALLBACK_SNAPSHOTS:
            fallback = dict(FALLBACK_SNAPSHOTS[clean_sym])
            fallback["mid"] = round((fallback["bid"] + fallback["ask"]) / 2, 2)
            fallback["timestamp"] = now_ms
            snaps.append(fallback)
    return snaps


@router.websocket("/ws/market-data")
async def market_data_websocket(websocket: WebSocket) -> None:
    await connection_manager.connect(websocket)
    authenticated_user_id: Optional[str] = None
    try:
        await websocket.send_json({
            "type": "connection_ack",
            "message": "Connected to Zyntra Live Market Proxy",
            "available_assets": ["BTCUSD", "ETHUSD", "XAUUSD", "EURUSD", "US500"],
            "timestamp": int(time.time() * 1000),
        })

        while True:
            raw = await websocket.receive_text()
            try:
                payload = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_json({"type": "error", "message": "Invalid JSON format"})
                continue

            action = payload.get("action")

            if action == "ping":
                await websocket.send_json({"type": "pong", "timestamp": int(time.time() * 1000)})

            elif action == "auth":
                token = payload.get("token")
                if isinstance(token, str) and token.strip():
                    try:
                        claims = await verify_clerk_jwt_string(token.strip())
                        authenticated_user_id = claims["sub"]
                        await connection_manager.register_user(authenticated_user_id, websocket)
                        await websocket.send_json({
                            "type": "authenticated",
                            "user_id": authenticated_user_id,
                        })
                    except Exception as exc:
                        logger.warning(f"WebSocket user auth failed: {exc}")
                        await websocket.send_json({
                            "type": "auth_error",
                            "message": "Authentication failed",
                        })

            elif action == "subscribe":
                symbols: list[str] = payload.get("symbols", [])
                if isinstance(symbols, list):
                    clean = [s.upper() for s in symbols]
                    await connection_manager.subscribe(websocket, clean)

                    # Gather snapshots and initial historical candles for subscribed symbols
                    snapshots = _build_snapshots(clean)
                    initial_candles: dict[str, list] = {}
                    for sym in clean:
                        candles = get_cached_candles(sym, limit=120)
                        if candles:
                            initial_candles[sym] = candles

                    await websocket.send_json({
                        "type": "subscribed",
                        "symbols": clean,
                        "snapshots": snapshots,
                        "candles": initial_candles,
                    })

            elif action == "unsubscribe":
                symbols = payload.get("symbols", [])
                if isinstance(symbols, list):
                    clean = [s.upper() for s in symbols]
                    await connection_manager.unsubscribe(websocket, clean)
                    await websocket.send_json({"type": "unsubscribed", "symbols": clean})

    except WebSocketDisconnect:
        await connection_manager.disconnect(websocket, user_id=authenticated_user_id)
    except Exception:
        await connection_manager.disconnect(websocket, user_id=authenticated_user_id)
