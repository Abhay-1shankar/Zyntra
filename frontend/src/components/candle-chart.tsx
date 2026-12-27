"use client";

/**
 * CandleChart — High-Performance TradingView lightweight-charts (v5 API).
 *
 * Core Capabilities:
 * 1. Timeframe-Aware Historical Seeding:
 *    - Fetches 200 candles from FastAPI proxy `GET /api/v1/market/klines?symbol=...&interval=...`
 *      (or direct Binance REST fallback) immediately upon mount or timeframe switch.
 * 2. Real-Time OHLC Tick Bucketing (Zero 1-Second Flat Bars):
 *    - Computes bucket start timestamp: `bucketTime = Math.floor(nowSec / intervalSec) * intervalSec`.
 *    - If `bucketTime === currentBarRef.current.time`, updates `high`, `low`, and `close` in place.
 *    - Only starts a new candle when `bucketTime > currentBarRef.current.time`.
 * 3. Institutional Candlestick Styling:
 *    - `upColor: '#0ECB81'`, `downColor: '#F6465D'`.
 *    - `wickUpColor: '#0ECB81'`, `wickDownColor: '#F6465D'`.
 *    - `borderVisible: false`.
 *    - `timeScale: { timeVisible: true, secondsVisible: false }` for clean HH:MM timestamps.
 * 4. Strict Mode Safe Lifecycle:
 *    - Proper cleanup with `chart.remove()` and `ResizeObserver.disconnect()`.
 */
import { useEffect, useRef } from "react";
import {
  createChart,
  IChartApi,
  ISeriesApi,
  IPriceLine,
  LineStyle,
  CandlestickSeries,
  HistogramSeries,
  ColorType,
  CrosshairMode,
  CandlestickData,
  HistogramData,
  Time,
} from "lightweight-charts";
import { useMarketStore, OrderItem, PositionItem } from "@/store/market-store";
import { API_BASE_URL } from "@/lib/api";

export type Timeframe = "1m" | "5m" | "15m" | "1h" | "4h" | "1D";
export type ChartDataSource = "loading" | "binance" | "simulated" | "fallback";

interface CandleChartProps {
  symbol: string;
  timeframe?: Timeframe;
  height?: number;
  onDataSourceChange?: (source: ChartDataSource) => void;
}

const TIMEFRAME_SECONDS: Record<string, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "1h": 3600,
  "4h": 14400,
  "1D": 86400,
  "1d": 86400,
};

const BASE_FALLBACK_PRICES: Record<string, number> = {
  BTCUSD: 69420.5,
  ETHUSD: 2510.4,
  XAUUSD: 2684.2,
  EURUSD: 1.0542,
  US500: 5980.1,
};

function generateFallbackCandles(
  symbol: string,
  timeframe: string,
  count: number = 150
): CandlestickData<Time>[] {
  const cleanSym = symbol.toUpperCase();
  const base = BASE_FALLBACK_PRICES[cleanSym] || 100.0;
  const intervalSec = TIMEFRAME_SECONDS[timeframe] || 60;
  const nowSec = Math.floor(Date.now() / 1000 / intervalSec) * intervalSec;
  const candles: CandlestickData<Time>[] = [];

  const digits = cleanSym === "EURUSD" ? 5 : 2;
  const volatility = cleanSym === "EURUSD" ? 0.00035 : base * 0.0018;

  let currentClose = base - Math.sin(count * 0.1) * volatility * 8;

  for (let i = count; i >= 0; i--) {
    const time = (nowSec - i * intervalSec) as Time;
    const cycle = Math.sin(i * 0.15) * (volatility * 0.6);
    const noise = (Math.random() - 0.49) * volatility;
    const delta = cycle + noise;

    const open = currentClose;
    const close = Number((open + delta).toFixed(digits));
    const bodyTop = Math.max(open, close);
    const bodyBottom = Math.min(open, close);

    const upperWick = Number(
      (Math.random() * volatility * 0.7 + volatility * 0.05).toFixed(digits)
    );
    const lowerWick = Number(
      (Math.random() * volatility * 0.7 + volatility * 0.05).toFixed(digits)
    );

    const high = Number((bodyTop + upperWick).toFixed(digits));
    const low = Number(Math.max(0.0001, bodyBottom - lowerWick).toFixed(digits));
    currentClose = close;

    candles.push({ time, open, high, low, close });
  }

  return candles;
}

function buildChartOptions(height: number) {
  return {
    width: 0,
    height,
    layout: {
      background: { type: ColorType.Solid, color: "#09090B" },
      textColor: "#71717A",
      fontFamily: "var(--font-mono), monospace",
      fontSize: 11,
    },
    grid: {
      vertLines: { color: "#141418", style: 1 },
      horzLines: { color: "#141418", style: 1 },
    },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: {
        color: "#2E2E35",
        width: 1 as const,
        style: 2, // Dashed
        labelBackgroundColor: "#18181B",
      },
      horzLine: {
        color: "#2E2E35",
        width: 1 as const,
        style: 2, // Dashed
        labelBackgroundColor: "#18181B",
      },
    },
    rightPriceScale: {
      borderColor: "#222226",
      textColor: "#A1A1AA",
      scaleMargins: {
        top: 0.08,
        bottom: 0.22,
      },
    },
    timeScale: {
      borderColor: "#222226",
      timeVisible: true,
      secondsVisible: false,
      fixLeftEdge: true,
      barSpacing: 8,
      rightOffset: 8,
    },
  };
}

function buildCandleSeriesOptions() {
  return {
    upColor: "#0ECB81",
    downColor: "#F6465D",
    borderVisible: false,
    wickUpColor: "#0ECB81",
    wickDownColor: "#F6465D",
  };
}

export function CandleChart({
  symbol,
  timeframe = "1m",
  height = 520,
  onDataSourceChange,
}: CandleChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const onDataSourceChangeRef = useRef(onDataSourceChange);
  const currentBarRef = useRef<{
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  } | null>(null);

  useEffect(() => {
    onDataSourceChangeRef.current = onDataSourceChange;
  }, [onDataSourceChange]);

  // 1. Mount lightweight-charts v5 canvas instance
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, buildChartOptions(height));
    chartRef.current = chart;

    // Use v5 API syntax: chart.addSeries(CandlestickSeries, options)
    const series = chart.addSeries(CandlestickSeries, buildCandleSeriesOptions());
    seriesRef.current = series;

    // Subtle bottom volume histogram series
    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });
    volumeSeriesRef.current = volumeSeries;

    if (containerRef.current.clientWidth > 0) {
      chart.applyOptions({
        width: Math.floor(containerRef.current.clientWidth),
        height:
          containerRef.current.clientHeight > 0
            ? Math.floor(containerRef.current.clientHeight)
            : height,
      });
    }

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && chartRef.current && entry.contentRect.width > 0) {
        chartRef.current.applyOptions({
          width: Math.floor(entry.contentRect.width),
          ...(entry.contentRect.height > 0
            ? { height: Math.floor(entry.contentRect.height) }
            : {}),
        });
      }
    });
    ro.observe(containerRef.current);

    return () => {
      priceLinesRef.current = [];
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      volumeSeriesRef.current = null;
      currentBarRef.current = null;
    };
  }, [height]);

  // 2. Fetch historical klines on mount or timeframe/symbol change, plot price lines, & bucket ticks
  useEffect(() => {
    const cleanSym = symbol.toUpperCase();
    const intervalSec = TIMEFRAME_SECONDS[timeframe] || 60;
    let aborted = false;

    function syncPositionPriceLines(
      openPositions: PositionItem[],
      orders: OrderItem[]
    ) {
      const series = seriesRef.current;
      if (!series) return;

      for (const line of priceLinesRef.current) {
        try {
          series.removePriceLine(line);
        } catch {}
      }
      priceLinesRef.current = [];

      const matchingPositions = openPositions.filter(
        (p) => p.symbol.toUpperCase() === cleanSym && p.isOpen
      );
      for (const pos of matchingPositions) {
        const tag = pos.orderId || pos.id;
        try {
          priceLinesRef.current.push(
            series.createPriceLine({
              price: pos.entryPrice,
              color: "#FCD535",
              lineWidth: 1,
              lineStyle: LineStyle.Dotted,
              axisLabelVisible: true,
              title: `${pos.side.toUpperCase()} ${pos.lots.toFixed(2)} #${tag}`,
            })
          );
          if (pos.stopLoss !== undefined && pos.stopLoss !== null) {
            priceLinesRef.current.push(
              series.createPriceLine({
                price: pos.stopLoss,
                color: "#F6465D",
                lineWidth: 1,
                lineStyle: LineStyle.Dashed,
                axisLabelVisible: true,
                title: `SL #${tag}`,
              })
            );
          }
          if (pos.takeProfit !== undefined && pos.takeProfit !== null) {
            priceLinesRef.current.push(
              series.createPriceLine({
                price: pos.takeProfit,
                color: "#0ECB81",
                lineWidth: 1,
                lineStyle: LineStyle.Dashed,
                axisLabelVisible: true,
                title: `TP #${tag}`,
              })
            );
          }
        } catch {}
      }

      const pendingLimits = orders.filter(
        (o) =>
          o.symbol.toUpperCase() === cleanSym &&
          o.orderType === "limit" &&
          o.status === "pending" &&
          o.requestedPrice !== undefined
      );
      for (const ord of pendingLimits) {
        if (ord.requestedPrice === undefined) continue;
        try {
          priceLinesRef.current.push(
            series.createPriceLine({
              price: ord.requestedPrice,
              color: ord.side === "buy" ? "#0ECB81" : "#F6465D",
              lineWidth: 1,
              lineStyle: LineStyle.SparseDotted,
              axisLabelVisible: true,
              title: `LIMIT ${ord.side.toUpperCase()} ${ord.lots.toFixed(2)}`,
            })
          );
        } catch {}
      }
    }

    const initialState = useMarketStore.getState();
    let prevOpenPositions = initialState.openPositions;
    let prevOrders = initialState.orders;
    syncPositionPriceLines(prevOpenPositions, prevOrders);

    // Clear previous symbol/timeframe series cleanly so synthetic bars never mix with live ticks
    let allowLiveTicks = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    currentBarRef.current = null;
    if (seriesRef.current) {
      seriesRef.current.setData([]);
    }
    if (volumeSeriesRef.current) {
      volumeSeriesRef.current.setData([]);
    }
    onDataSourceChangeRef.current?.("loading");

    const isBinanceLivePair = cleanSym === "BTCUSD" || cleanSym === "ETHUSD";

    async function loadHistoricalKlines() {
      const proxyUrl = `${API_BASE_URL}/api/v1/market/klines?symbol=${cleanSym}&interval=${timeframe}&limit=200`;

      try {
        const res = await fetch(proxyUrl, { cache: "no-store" });
        if (res.ok) {
          const raw = await res.json();
          const headerSource = res.headers.get("X-Data-Source");
          const resolvedSource: ChartDataSource =
            headerSource === "binance"
              ? "binance"
              : headerSource === "simulated"
              ? "simulated"
              : headerSource === "fallback"
              ? "fallback"
              : isBinanceLivePair
              ? "binance"
              : "simulated";

          if (Array.isArray(raw) && raw.length > 0 && !aborted && seriesRef.current) {
            interface RawKline {
              time: number;
              open: number;
              high: number;
              low: number;
              close: number;
              volume?: number;
            }
            const sorted = [...(raw as RawKline[])].sort(
              (a, b) => Number(a.time) - Number(b.time)
            );
            const deduplicatedCandles: CandlestickData<Time>[] = [];
            const deduplicatedVolumes: HistogramData<Time>[] = [];
            const seenTimes = new Set<number>();

            let lastKline: {
              time: number;
              open: number;
              high: number;
              low: number;
              close: number;
              volume: number;
            } | null = null;
            for (const k of sorted) {
              const t = Number(k.time);
              if (seenTimes.has(t)) continue;
              seenTimes.add(t);

              const open = Number(k.open);
              const high = Number(k.high);
              const low = Number(k.low);
              const close = Number(k.close);
              const volume = Number(k.volume ?? 0);

              deduplicatedCandles.push({ time: t as Time, open, high, low, close });
              deduplicatedVolumes.push({
                time: t as Time,
                value: volume,
                color:
                  close >= open
                    ? "rgba(14, 203, 129, 0.28)"
                    : "rgba(246, 70, 93, 0.28)",
              });
              lastKline = { time: t, open, high, low, close, volume };
            }

            if (deduplicatedCandles.length > 0 && lastKline) {
              seriesRef.current.setData(deduplicatedCandles);
              volumeSeriesRef.current?.setData(deduplicatedVolumes);
              chartRef.current?.timeScale().scrollToRealTime();

              currentBarRef.current = lastKline;
              // Never silently mix live WebSocket ticks onto fallback candles
              allowLiveTicks = resolvedSource === "binance" || resolvedSource === "simulated";
              onDataSourceChangeRef.current?.(resolvedSource);

              if (resolvedSource === "fallback" && !aborted) {
                retryTimer = setTimeout(() => {
                  if (!aborted) void loadHistoricalKlines();
                }, 5000);
              }
              return;
            }
          }
        }
      } catch {
        // Handled cleanly below without noisy Next.js error overlays
      }

      if (aborted || !seriesRef.current) return;

      // Offline fallback: render self-contained fallback bars and pause live tick mixing
      const fallbackCandles = generateFallbackCandles(cleanSym, timeframe, 150);
      fallbackCandles.sort((a, b) => Number(a.time) - Number(b.time));
      seriesRef.current.setData(fallbackCandles);
      volumeSeriesRef.current?.setData(
        fallbackCandles.map((c) => ({
          time: c.time,
          value: 0,
          color:
            c.close >= c.open
              ? "rgba(14, 203, 129, 0.28)"
              : "rgba(246, 70, 93, 0.28)",
        }))
      );
      chartRef.current?.timeScale().scrollToRealTime();
      allowLiveTicks = false;
      onDataSourceChangeRef.current?.("fallback");

      retryTimer = setTimeout(() => {
        if (!aborted) void loadHistoricalKlines();
      }, 5000);
    }

    void loadHistoricalKlines();

    // 3. Real-Time OHLC Tick Bucketing & Imperative Price-Line Sync
    const unsubscribe = useMarketStore.subscribe((state) => {
      if (state.openPositions !== prevOpenPositions || state.orders !== prevOrders) {
        prevOpenPositions = state.openPositions;
        prevOrders = state.orders;
        syncPositionPriceLines(prevOpenPositions, prevOrders);
      }

      if (!seriesRef.current || !allowLiveTicks) return;

      const tick = state.ticks[cleanSym];
      if (!tick) return;

      const tickPrice = tick.mid || tick.bid;
      if (!tickPrice) return;

      // Normalize millisecond or second timestamps into interval-aligned Unix seconds
      const rawTs = tick.timestamp ? Number(tick.timestamp) : Date.now();
      const nowSec = rawTs > 1e12 ? Math.floor(rawTs / 1000) : Math.floor(rawTs);
      const bucketTime = Math.floor(nowSec / intervalSec) * intervalSec;

      if (!currentBarRef.current) {
        currentBarRef.current = {
          time: bucketTime,
          open: tickPrice,
          high: tickPrice,
          low: tickPrice,
          close: tickPrice,
          volume: 0,
        };
        try {
          seriesRef.current.update({
            time: bucketTime as Time,
            open: currentBarRef.current.open,
            high: currentBarRef.current.high,
            low: currentBarRef.current.low,
            close: currentBarRef.current.close,
          });
        } catch {}
        return;
      }

      const bar = currentBarRef.current;

      if (bucketTime === bar.time) {
        // Update existing timeframe bar in place
        bar.high = Math.max(bar.high, tickPrice);
        bar.low = Math.min(bar.low, tickPrice);
        bar.close = tickPrice;

        try {
          seriesRef.current.update({
            time: bucketTime as Time,
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
          });
          volumeSeriesRef.current?.update({
            time: bucketTime as Time,
            value: bar.volume,
            color:
              bar.close >= bar.open
                ? "rgba(14, 203, 129, 0.28)"
                : "rgba(246, 70, 93, 0.28)",
          });
        } catch {}
      } else if (bucketTime > bar.time) {
        // Start a brand-new candle only when crossing into the new interval window
        const prevClose = bar.close;
        currentBarRef.current = {
          time: bucketTime,
          open: prevClose,
          high: Math.max(prevClose, tickPrice),
          low: Math.min(prevClose, tickPrice),
          close: tickPrice,
          volume: 0,
        };

        try {
          seriesRef.current.update({
            time: bucketTime as Time,
            open: currentBarRef.current.open,
            high: currentBarRef.current.high,
            low: currentBarRef.current.low,
            close: currentBarRef.current.close,
          });
          volumeSeriesRef.current?.update({
            time: bucketTime as Time,
            value: 0,
            color:
              currentBarRef.current.close >= currentBarRef.current.open
                ? "rgba(14, 203, 129, 0.28)"
                : "rgba(246, 70, 93, 0.28)",
          });
        } catch {}
      }
    });

    return () => {
      aborted = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
      }
      unsubscribe();
      syncPositionPriceLines([], []);
    };
  }, [symbol, timeframe]);

  return (
    <div
      ref={containerRef}
      className="h-full min-h-[380px] w-full relative bg-[#09090B]"
      aria-label={`${symbol} ${timeframe} real-time candlestick chart`}
    />
  );
}

export default CandleChart;
