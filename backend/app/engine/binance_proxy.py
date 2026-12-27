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
BINANCE_REST_KLINES_URLS = (
    "https://data-api.binance.vision/api/v3/klines",
    "https://api.binance.com/api/v3/klines",
)
SUPPORTED_KLINE_INTERVALS = ("1m", "5m", "15m", "1h", "4h", "1d")
INTERVAL_CACHE_TTL_SEC: Dict[str, float] = {
    "1m": 10.0,
    "5m": 25.0,
    "15m": 30.0,
    "1h": 45.0,
    "4h": 60.0,
    "1d": 120.0,
}

# Normalization mapping for standard platform symbols
SYMBOL_MAP = {
    "BTCUSDT": "BTCUSD",
    "ETHUSDT": "ETHUSD",
}
REVERSE_SYMBOL_MAP = {v: k for k, v in SYMBOL_MAP.items()}

# In-memory latest snapshots for instant client hydration on connect
latest_ticks: Dict[str, Dict[str, Any]] = {}
latest_candles: Dict[str, Dict[str, Any]] = {}
# symbol -> interval -> {"candles": List[Dict], "fetched_at": float}
historical_candles: Dict[str, Dict[str, Dict[str, Any]]] = {}


def normalize_kline_interval(interval: str) -> str:
    """Normalizes UI timeframe labels (e.g. '1D' -> '1d') for Binance REST."""
    lower = interval.strip().lower()
    return lower if lower in SUPPORTED_KLINE_INTERVALS else "1m"


def get_latest_snapshot(symbol: str) -> Optional[Dict[str, Any]]:
    """Returns the latest normalized tick snapshot for a symbol."""
    sym = symbol.upper()
    return latest_ticks.get(sym)


def get_cached_candles(symbol: str, limit: int = 100, interval: str = "1m") -> List[Dict[str, Any]]:
    """Returns the cached historical Binance candles for `(symbol, interval)`."""
    sym = symbol.upper()
    tf = normalize_kline_interval(interval)
    entry = historical_candles.get(sym, {}).get(tf)
    if not entry:
        return []
    return list(entry.get("candles", []))[-limit:]


async def fetch_historical_klines(
    symbol: str = "BTCUSD",
    interval: str = "1m",
    limit: int = 200,
) -> Optional[List[Dict[str, Any]]]:
    """
    Fetches real historical klines from Binance REST API for any supported timeframe
    (1m, 5m, 15m, 1h, 4h, 1d) and caches them cleanly per `(symbol, interval)`.
    Returns cached real Binance candles if still fresh (or on transient error), or None
    if no real Binance candles are available.
    """
    clean_sym = symbol.upper()
    binance_symbol = REVERSE_SYMBOL_MAP.get(clean_sym, clean_sym)
    normalized_sym = SYMBOL_MAP.get(binance_symbol, clean_sym)
    tf = normalize_kline_interval(interval)
    ttl = INTERVAL_CACHE_TTL_SEC.get(tf, 20.0)

    sym_cache = historical_candles.setdefault(normalized_sym, {})
    cached_entry = sym_cache.get(tf)
    now_mono = time.monotonic()
    if (
        cached_entry
        and len(cached_entry.get("candles", [])) >= limit
        and (now_mono - float(cached_entry.get("fetched_at", 0.0))) < ttl
    ):
        return list(cached_entry["candles"])[-limit:]

    async with httpx.AsyncClient(timeout=5.0) as client:
        for base_url in BINANCE_REST_KLINES_URLS:
            try:
                resp = await client.get(
                    base_url,
                    params={"symbol": binance_symbol, "interval": tf, "limit": min(limit, 1000)},
                )
                if resp.status_code == 200:
                    raw_data = resp.json()
                    if isinstance(raw_data, list) and len(raw_data) > 0:
                        candles: List[Dict[str, Any]] = []
                        for entry in raw_data:
                            # entry format: [open_time, open, high, low, close, volume, ...]
                            candles.append({
                                "time": int(entry[0] // 1000),
                                "open": float(entry[1]),
                                "high": float(entry[2]),
                                "low": float(entry[3]),
                                "close": float(entry[4]),
                                "volume": float(entry[5]),
                            })
                        sym_cache[tf] = {
                            "candles": candles,
                            "fetched_at": time.monotonic(),
                        }
                        logger.info(
                            f"Cached {len(candles)} real Binance klines for {normalized_sym} ({tf}) via {base_url}."
                        )
                        return candles[-limit:]
            except Exception as exc:
                logger.warning(
                    f"Binance REST klines error for {binance_symbol} ({tf}) via {base_url}: {exc}"
                )

    # If fresh fetch failed, return stale real Binance cache only (never synthetic data)
    if cached_entry and cached_entry.get("candles"):
        return list(cached_entry["candles"])[-limit:]
    return None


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

        # Update 1m historical cache cleanly
        sym_cache = historical_candles.setdefault(normalized_sym, {})
        bucket_entry = sym_cache.setdefault("1m", {"candles": [], "fetched_at": 0.0})
        history = bucket_entry["candles"]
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

    # Pre-warm historical candles for primary timeframes on boot
    for warm_sym in ("BTCUSD", "ETHUSD"):
        for warm_tf in ("1m", "5m"):
            asyncio.create_task(fetch_historical_klines(warm_sym, interval=warm_tf, limit=200))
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
