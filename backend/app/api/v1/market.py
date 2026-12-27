"""
Market Data REST API Router.

Provides historical OHLC candlestick (kline) data:
  - BTCUSD / ETHUSD: fetched from Binance REST API across all supported intervals
    (1m, 5m, 15m, 1h, 4h, 1D) and cached per `(symbol, interval)`.
  - Simulated instruments (XAUUSD, EURUSD, US500): synthetic OHLC anchored to the
    live simulated feed price (`X-Data-Source: simulated`).
"""

import logging
import math
import random
import time
from typing import Any, Dict, List

from fastapi import APIRouter, Query, Response

from app.engine.binance_proxy import (
    fetch_historical_klines,
    get_latest_snapshot,
    normalize_kline_interval,
)

logger = logging.getLogger("zyntra.market")

router = APIRouter()

# Symbols backed by live Binance WebSocket + REST klines
BINANCE_LIVE_SYMBOLS = {"BTCUSD", "ETHUSD"}

BASE_PRICES: Dict[str, float] = {
    "BTCUSD": 69420.50,
    "ETHUSD": 2510.40,
    "XAUUSD": 2684.20,
    "EURUSD": 1.0542,
    "US500": 5980.10,
}

INTERVAL_SECONDS: Dict[str, int] = {
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "1h": 3600,
    "4h": 14400,
    "1d": 86400,
}


def generate_fallback_klines(symbol: str, interval: str, limit: int = 200) -> List[Dict[str, Any]]:
    """
    Generates synthetic OHLC candles anchored to the latest tick snapshot
    (working backwards from the current quote so historical bars meet live ticks cleanly).
    """
    clean_sym = symbol.upper()
    snap = get_latest_snapshot(clean_sym)
    anchor_close = float(snap["mid"]) if snap and snap.get("mid") else BASE_PRICES.get(clean_sym, 100.0)
    tf = normalize_kline_interval(interval)
    step_sec = INTERVAL_SECONDS.get(tf, 60)
    now_sec = int(time.time() // step_sec) * step_sec

    if clean_sym == "EURUSD":
        volatility = 0.00035
        digits = 5
    elif clean_sym == "XAUUSD":
        volatility = 1.80
        digits = 2
    elif clean_sym == "ETHUSD":
        volatility = 3.50
        digits = 2
    elif clean_sym == "US500":
        volatility = 4.20
        digits = 2
    else:  # BTCUSD
        volatility = 55.0
        digits = 2

    # Build backwards from anchor_close so the latest bar ends at anchor_close
    reversed_candles: List[Dict[str, Any]] = []
    current_close = anchor_close

    for i in range(limit):
        candle_time = now_sec - (i * step_sec)
        cycle = math.sin(i * 0.12) * (volatility * 0.55)
        noise = (random.random() - 0.5) * volatility
        delta = cycle + noise

        close_p = current_close
        open_p = max(0.0001, close_p - delta)

        body_top = max(open_p, close_p)
        body_bottom = min(open_p, close_p)
        upper_wick = (random.random() * volatility * 0.65) + (volatility * 0.05)
        lower_wick = (random.random() * volatility * 0.65) + (volatility * 0.05)

        high_p = body_top + upper_wick
        low_p = max(0.0001, body_bottom - lower_wick)
        volume = round(random.uniform(10.0, 85.0), 4)

        reversed_candles.append({
            "time": candle_time,
            "open": round(open_p, digits),
            "high": round(high_p, digits),
            "low": round(low_p, digits),
            "close": round(close_p, digits),
            "volume": volume,
        })
        current_close = open_p

    reversed_candles.reverse()
    return reversed_candles


@router.get("/klines")
async def get_klines(
    response: Response,
    symbol: str = Query(default="BTCUSD", description="Platform symbol (e.g., BTCUSD, ETHUSD)"),
    interval: str = Query(default="1m", description="Candle interval: 1m, 5m, 15m, 1h, 4h, 1D"),
    limit: int = Query(default=200, ge=1, le=1000, description="Number of candles (default: 200)"),
) -> List[Dict[str, Any]]:
    """
    Returns historical candlestick klines with explicit `X-Data-Source` header
    (`binance`, `simulated`, or `fallback`).
    """
    clean_sym = symbol.upper()
    tf = normalize_kline_interval(interval)

    if clean_sym not in BINANCE_LIVE_SYMBOLS:
        response.headers["X-Data-Source"] = "simulated"
        return generate_fallback_klines(clean_sym, tf, limit)

    candles = await fetch_historical_klines(clean_sym, interval=tf, limit=limit)
    if candles:
        response.headers["X-Data-Source"] = "binance"
        return candles

    logger.warning(f"All Binance REST klines endpoints unreachable for {clean_sym} ({tf}). Returning fallback.")
    response.headers["X-Data-Source"] = "fallback"
    return generate_fallback_klines(clean_sym, tf, limit)
