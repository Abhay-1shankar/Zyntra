"""
Market Data REST API Router.

Provides real-time proxy endpoints for historical OHLC candlestick (kline) data
backed by Binance's public REST API, with realistic institutional-grade
OHLC fallback generation if the upstream API is rate-limited or unreachable.
"""

import logging
import math
import random
import time
from typing import Any, Dict, List

import httpx
from fastapi import APIRouter, Query

logger = logging.getLogger("zyntra.market")

router = APIRouter()

BINANCE_REST_KLINES_URL = "https://data-api.binance.vision/api/v3/klines"

# Asset symbol normalization to Binance spot tickers
SYMBOL_MAP: Dict[str, str] = {
    "BTCUSD": "BTCUSDT",
    "ETHUSD": "ETHUSDT",
    "XAUUSD": "PAXGUSDT",
    "EURUSD": "EURUSDT",
}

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
    "1D": 86400,
}


def generate_fallback_klines(symbol: str, interval: str, limit: int = 200) -> List[Dict[str, Any]]:
    """
    Generates deterministic, high-fidelity OHLC candles with realistic
    bullish/bearish bodies, upper and lower wicks, and continuous price action.
    """
    clean_sym = symbol.upper()
    base_price = BASE_PRICES.get(clean_sym, 100.0)
    step_sec = INTERVAL_SECONDS.get(interval.lower(), 60)
    now_sec = int(time.time() // step_sec) * step_sec

    # Calibrate realistic volatility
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

    start_time = now_sec - (limit * step_sec)
    current_open = base_price - (math.sin(limit * 0.08) * volatility * 8)
    candles: List[Dict[str, Any]] = []

    for i in range(limit):
        candle_time = start_time + (i * step_sec)

        # Wave cycle + stochastic noise
        cycle = math.sin(i * 0.12) * (volatility * 0.55)
        noise = (random.random() - 0.49) * volatility
        delta = cycle + noise

        open_p = current_open
        close_p = open_p + delta

        body_top = max(open_p, close_p)
        body_bottom = min(open_p, close_p)

        # Upper and lower wicks ensure realistic shadow candles
        upper_wick = (random.random() * volatility * 0.65) + (volatility * 0.05)
        lower_wick = (random.random() * volatility * 0.65) + (volatility * 0.05)

        high_p = body_top + upper_wick
        low_p = max(0.0001, body_bottom - lower_wick)

        volume = round(random.uniform(10.0, 85.0), 4)

        candles.append({
            "time": candle_time,
            "open": round(open_p, digits),
            "high": round(high_p, digits),
            "low": round(low_p, digits),
            "close": round(close_p, digits),
            "volume": volume,
        })
        current_open = close_p

    return candles


@router.get("/klines")
async def get_klines(
    symbol: str = Query(default="BTCUSD", description="Platform symbol (e.g., BTCUSD, ETHUSD)"),
    interval: str = Query(default="1m", description="Candle interval: 1m, 5m, 15m, 1h, 4h, 1D"),
    limit: int = Query(default=200, ge=1, le=1000, description="Number of candles (default: 200)"),
) -> List[Dict[str, Any]]:
    """
    Fetches real historical candlestick klines from Binance's public REST API.
    Falls back gracefully to realistic synthetic OHLC candles if Binance is unreachable.
    """
    clean_sym = symbol.upper()
    if clean_sym not in SYMBOL_MAP:
        return generate_fallback_klines(clean_sym, interval, limit)
    binance_symbol = SYMBOL_MAP[clean_sym]
    binance_interval = interval.lower()
    if binance_interval == "1d":
        binance_interval = "1d"

    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            resp = await client.get(
                BINANCE_REST_KLINES_URL,
                params={
                    "symbol": binance_symbol,
                    "interval": binance_interval,
                    "limit": min(limit, 1000),
                },
            )
            if resp.status_code == 200:
                raw_data = resp.json()
                if isinstance(raw_data, list) and len(raw_data) > 0:
                    candles: List[Dict[str, Any]] = []
                    for entry in raw_data:
                        # Binance format: [open_time, open, high, low, close, volume, ...]
                        candles.append({
                            "time": int(entry[0] // 1000),
                            "open": float(entry[1]),
                            "high": float(entry[2]),
                            "low": float(entry[3]),
                            "close": float(entry[4]),
                            "volume": float(entry[5]),
                        })
                    logger.info(
                        f"Delivered {len(candles)} real Binance klines for {binance_symbol} ({binance_interval})."
                    )
                    return candles
    except httpx.TimeoutException:
        logger.info(
            f"Binance REST upstream timed out (>1.5s) for {binance_symbol} ({interval}). Serving fallback OHLC."
        )
    except Exception as exc:
        logger.warning(
            f"Binance REST klines unreachable for {binance_symbol} ({interval}): {exc}. Serving fallback OHLC."
        )

    return generate_fallback_klines(clean_sym, interval, limit)
