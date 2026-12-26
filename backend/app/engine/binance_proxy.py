"""
Binance WebSocket Backend-for-Frontend (BFF) Proxy.

Connects to the public Binance WebSocket combined stream, ingests real-time
Bitcoin (BTC/USDT) & Ethereum (ETH/USDT) trades, order book top (Bid/Ask),
and 1-minute OHLC candlestick updates, normalizes the payloads into standard
Zyntra trading schemas, and rebroadcasts them to connected Next.js clients.

Architectural Benefits:
  1. Shielding: Single upstream connection to Binance serves thousands of downstream users,
     preventing API rate-limits and IP throttling.
  2. Protocol Normalization: Downstream UI code stays decoupled from Binance-specific keys
     (e.g., "k", "t", "x", "o", "c") and speaks our standard domain format.
  3. Security & Control: Enables server-side entitlement checks, audit logging, and
     latency tracking before quotes ever reach client browsers.
"""

import asyncio
from decimal import Decimal
import json
import logging
import time
from typing import Any, Dict, List, Optional

import httpx
import websockets

from app.engine.connection_mgr import connection_manager
from app.services.risk_service import process_tick_triggers

logger = logging.getLogger("zyntra.binance_proxy")

# Upstream Binance Endpoints
BINANCE_WS_URL = (
    "wss://stream.binance.com:9443/stream?streams="
    "btcusdt@kline_1m/btcusdt@bookTicker/ethusdt@kline_1m/ethusdt@bookTicker"
)
BINANCE_REST_KLINES_URL = "https://data-api.binance.vision/api/v3/klines"

# Normalization mapping for standard platform symbols
SYMBOL_MAP = {
    "BTCUSDT": "BTCUSD",
    "ETHUSDT": "ETHUSD",
}
REVERSE_SYMBOL_MAP = {v: k for k, v in SYMBOL_MAP.items()}

# In-memory latest snapshots for instant client hydration on connect
latest_ticks: Dict[str, Dict[str, Any]] = {}
latest_candles: Dict[str, Dict[str, Any]] = {}
historical_candles: Dict[str, List[Dict[str, Any]]] = {}


def get_latest_snapshot(symbol: str) -> Optional[Dict[str, Any]]:
    """Returns the latest normalized tick snapshot for a symbol."""
    sym = symbol.upper()
    return latest_ticks.get(sym)


def get_cached_candles(symbol: str, limit: int = 100) -> List[Dict[str, Any]]:
    """Returns the cached historical candles for a symbol."""
    sym = symbol.upper()
    return historical_candles.get(sym, [])[-limit:]


async def fetch_historical_klines(symbol: str = "BTCUSD", limit: int = 100) -> List[Dict[str, Any]]:
    """
    Fetches recent historical 1m klines from Binance REST API to seed the chart.
    Falls back gracefully if the upstream REST API is unreachable.
    """
    binance_symbol = REVERSE_SYMBOL_MAP.get(symbol.upper(), symbol.upper())
    normalized_sym = SYMBOL_MAP.get(binance_symbol, symbol.upper())

    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.get(
                BINANCE_REST_KLINES_URL,
                params={"symbol": binance_symbol, "interval": "1m", "limit": limit},
            )
            if resp.status_code == 200:
                raw_data = resp.json()
                candles = []
                for entry in raw_data:
                    # entry format: [open_time, open, high, low, close, volume, close_time, ...]
                    candles.append({
                        "time": int(entry[0] // 1000),  # UNIX timestamp in seconds
                        "open": float(entry[1]),
                        "high": float(entry[2]),
                        "low": float(entry[3]),
                        "close": float(entry[4]),
                        "volume": float(entry[5]),
                    })
                historical_candles[normalized_sym] = candles
                logger.info(f"Seeded {len(candles)} historical candles for {normalized_sym} from Binance REST.")
                return candles
    except Exception as exc:
        logger.warning(f"Could not fetch Binance REST klines for {binance_symbol}: {exc}")

    # Return whatever in-memory cache we have or fallback
    return historical_candles.get(normalized_sym, [])


async def _process_binance_message(message_str: str) -> None:
    """Parses, normalizes, and broadcasts Binance combined stream payloads."""
    try:
        msg = json.loads(message_str)
    except json.JSONDecodeError:
        return

    stream = msg.get("stream", "")
    data = msg.get("data", {})
    raw_sym = data.get("s", "")
    normalized_sym = SYMBOL_MAP.get(raw_sym, raw_sym)

    # 1. Handle Order Book Top (Bid / Ask / Spread)
    if "bookTicker" in stream:
        bid = float(data.get("b", 0.0))
        ask = float(data.get("a", 0.0))
        spread = round(ask - bid, 2)
        mid = round((bid + ask) / 2.0, 2)

        tick_payload = {
            "type": "tick",
            "symbol": normalized_sym,
            "bid": bid,
            "ask": ask,
            "mid": mid,
            "spread": spread,
            "digits": 2,
            "asset_class": "crypto",
            "timestamp": int(time.time() * 1000),
        }
        latest_ticks[normalized_sym] = tick_payload

        # Broadcast tick to subscribers
        await connection_manager.broadcast_symbol(normalized_sym, tick_payload)
        if normalized_sym != raw_sym:
            await connection_manager.broadcast_symbol(raw_sym, tick_payload)

        # Trigger Limit Orders and Stop Loss / Take Profit evaluations
        asyncio.create_task(
            process_tick_triggers(normalized_sym, Decimal(str(bid)), Decimal(str(ask)))
        )

    # 2. Handle 1-minute Candlestick (OHLC)
    elif "kline" in stream:
        k = data.get("k", {})
        if not k:
            return

        candle_time = int(k.get("t", 0) // 1000)  # Minute bucket in seconds
        candle_payload = {
            "time": candle_time,
            "open": float(k.get("o", 0.0)),
            "high": float(k.get("h", 0.0)),
            "low": float(k.get("l", 0.0)),
            "close": float(k.get("c", 0.0)),
            "volume": float(k.get("v", 0.0)),
        }
        is_closed = bool(k.get("x", False))

        latest_candles[normalized_sym] = candle_payload

        # Update historical cache
        history = historical_candles.setdefault(normalized_sym, [])
        if history and history[-1]["time"] == candle_time:
            history[-1] = candle_payload
        else:
            history.append(candle_payload)
            if len(history) > 300:
                history.pop(0)

        broadcast_msg = {
            "type": "candle",
            "symbol": normalized_sym,
            "candle": candle_payload,
            "is_closed": is_closed,
        }

        await connection_manager.broadcast_symbol(normalized_sym, broadcast_msg)
        if normalized_sym != raw_sym:
            await connection_manager.broadcast_symbol(raw_sym, broadcast_msg)


async def _broadcast_auxiliary_feed() -> None:
    """Continuously streams ticks for auxiliary pairs (XAUUSD, EURUSD, US500)."""
    import random
    aux_pairs = {
        "XAUUSD": {"price": 2684.20, "spread": 0.35, "digits": 2, "vol": 0.25, "class": "commodities"},
        "EURUSD": {"price": 1.05420, "spread": 0.00012, "digits": 5, "vol": 0.00008, "class": "forex"},
        "US500": {"price": 5980.10, "spread": 0.50, "digits": 2, "vol": 0.60, "class": "indices"},
    }
    while True:
        await asyncio.sleep(1.0)
        now_ms = int(time.time() * 1000)
        for sym, cfg in aux_pairs.items():
            delta = (random.random() - 0.495) * cfg["vol"]
            cfg["price"] = round(cfg["price"] + delta, cfg["digits"])
            half_spr = cfg["spread"] / 2.0
            bid = round(cfg["price"] - half_spr, cfg["digits"])
            ask = round(cfg["price"] + half_spr, cfg["digits"])
            tick_payload = {
                "type": "tick",
                "symbol": sym,
                "bid": bid,
                "ask": ask,
                "mid": cfg["price"],
                "spread": cfg["spread"],
                "digits": cfg["digits"],
                "asset_class": cfg["class"],
                "timestamp": now_ms,
            }
            latest_ticks[sym] = tick_payload
            await connection_manager.broadcast_symbol(sym, tick_payload)

            # Trigger Limit Orders and Stop Loss / Take Profit evaluations
            asyncio.create_task(
                process_tick_triggers(sym, Decimal(str(bid)), Decimal(str(ask)))
            )


async def start_binance_proxy() -> None:
    """
    Main background task: maintains a resilient, auto-reconnecting WebSocket
    connection to the upstream Binance stream with exponential backoff.
    """
    logger.info("Initializing Binance WebSocket Proxy Engine...")

    # Fetch initial historical candles asynchronously so clients have data on boot
    asyncio.create_task(fetch_historical_klines("BTCUSD", limit=120))
    asyncio.create_task(fetch_historical_klines("ETHUSD", limit=120))
    asyncio.create_task(_broadcast_auxiliary_feed())

    retry_delay = 1.0
    max_delay = 30.0

    while True:
        try:
            logger.info(f"Connecting to Binance upstream: {BINANCE_WS_URL} ...")
            async with websockets.connect(
                BINANCE_WS_URL,
                ping_interval=20,
                ping_timeout=10,
                close_timeout=5,
            ) as ws:
                logger.info("Connected to Binance live WebSocket feed successfully.")
                retry_delay = 1.0  # Reset on successful connection

                while True:
                    msg = await ws.recv()
                    await _process_binance_message(msg)

        except (websockets.ConnectionClosed, asyncio.CancelledError) as err:
            logger.warning(f"Binance connection closed: {err}. Reconnecting in {retry_delay:.1f}s...")
        except Exception as exc:
            logger.error(f"Error in Binance proxy loop: {exc}. Retrying in {retry_delay:.1f}s...")

        await asyncio.sleep(retry_delay)
        retry_delay = min(retry_delay * 1.5, max_delay)
