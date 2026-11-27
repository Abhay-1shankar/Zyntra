"use client";

/**
 * useMarketStream — manages the WebSocket lifecycle and routes incoming
 * live market data (Binance proxy) directly into the Zustand market store.
 *
 * Resilience Architecture:
 * - Exponential-Backoff Auto-Reconnect: 1s → 2s → max 5s cap.
 * - Both `onerror` and `onclose` trigger scheduled reconnects.
 * - `onopen` and `onmessage` immediately flip status badge to "connected" (Live).
 * - Immediate subscription to all active asset symbols on connection.
 * - Fully cleans up active socket, heartbeat interval, and reconnect timer on unmount.
 */
import { useEffect, useRef, useCallback } from "react";
import { useMarketStore, Tick, OHLCCandle } from "@/store/market-store";
import { WS_BASE_URL } from "@/lib/api";

const ACTIVE_SYMBOLS = ["BTCUSD", "ETHUSD", "XAUUSD", "EURUSD", "US500"];
const PING_INTERVAL_MS = 15_000;
const INITIAL_RETRY_DELAY_MS = 1_000;
const MAX_BACKOFF_MS = 5_000;

export function useMarketStream() {
  const setTick = useMarketStore((s) => s.setTick);
  const setHistoricalCandles = useMarketStore((s) => s.setHistoricalCandles);
  const upsertCandle = useMarketStore((s) => s.upsertCandle);
  const setWsStatus = useMarketStore((s) => s.setWsStatus);
  const setWsLatency = useMarketStore((s) => s.setWsLatency);

  const wsRef = useRef<WebSocket | null>(null);
  const pingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pingStartRef = useRef<number>(0);
  const retryCountRef = useRef<number>(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountedRef = useRef(false);

  const cleanup = useCallback(() => {
    if (pingRef.current) {
      clearInterval(pingRef.current);
      pingRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onmessage = null;
      wsRef.current.onerror = null;
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const connect = useCallback(() => {
    if (unmountedRef.current) return;
    cleanup();

    setWsStatus("connecting");

    const endpoint = `${WS_BASE_URL}/ws/market-data`;
    let ws: WebSocket;
    try {
      ws = new WebSocket(endpoint);
      wsRef.current = ws;
    } catch (err) {
      console.error(`[useMarketStream] Failed to initialize WebSocket at ${endpoint}:`, err);
      scheduleReconnect();
      return;
    }

    function scheduleReconnect() {
      if (unmountedRef.current) return;
      setWsStatus("disconnected");
      if (retryTimerRef.current) return; // avoid duplicate scheduled attempts

      // Backoff: 1s -> 2s -> 4s -> max 5s
      const delay = Math.min(
        INITIAL_RETRY_DELAY_MS * (2 ** retryCountRef.current),
        MAX_BACKOFF_MS
      );
      retryCountRef.current += 1;

      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        connect();
      }, delay);
    }

    ws.onopen = () => {
      retryCountRef.current = 0;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      setWsStatus("connected");

      // Subscribe to all platform symbols
      ws.send(JSON.stringify({ action: "subscribe", symbols: ACTIVE_SYMBOLS }));

      // Heartbeat ping
      pingRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          pingStartRef.current = performance.now();
          ws.send(JSON.stringify({ action: "ping" }));
        }
      }, PING_INTERVAL_MS);
    };

    ws.onmessage = (event: MessageEvent) => {
      let data: Record<string, unknown>;
      try {
        data = jsonSafeParse(event.data as string);
      } catch {
        return;
      }

      // Always ensure connected status on incoming stream data
      setWsStatus("connected");

      const msgType = data.type as string;

      if (msgType === "pong") {
        setWsLatency(Math.round(performance.now() - pingStartRef.current));
      } else if (msgType === "tick") {
        setTick(data as unknown as Tick);
      } else if (msgType === "candle") {
        upsertCandle(
          data.symbol as string,
          data.candle as OHLCCandle,
          (data.is_closed as boolean) ?? false
        );
      } else if (msgType === "subscribed") {
        // Ingest initial snapshots immediately
        if (Array.isArray(data.snapshots)) {
          (data.snapshots as Tick[]).forEach((snap) => setTick(snap));
        }

        // Ingest initial historical candles if provided by BFF proxy
        if (data.candles && typeof data.candles === "object") {
          const candleMap = data.candles as Record<string, OHLCCandle[]>;
          Object.entries(candleMap).forEach(([sym, candles]) => {
            if (Array.isArray(candles) && candles.length > 0) {
              setHistoricalCandles(sym, candles);
            }
          });
        }
      }
    };

    ws.onerror = (event: Event) => {
      console.error(`[useMarketStream] WebSocket connection error on ${endpoint}:`, event);
      scheduleReconnect();
    };

    ws.onclose = (event: CloseEvent) => {
      if (event.code !== 1000) {
        console.warn(
          `[useMarketStream] WebSocket closed on ${endpoint} (code: ${event.code}, reason: "${event.reason || "none"}"). Reconnecting...`
        );
      }
      scheduleReconnect();
    };
  }, [cleanup, setTick, setHistoricalCandles, upsertCandle, setWsStatus, setWsLatency]);

  useEffect(() => {
    unmountedRef.current = false;
    connect();
    return () => {
      unmountedRef.current = true;
      cleanup();
    };
  }, [connect, cleanup]);
}

function jsonSafeParse(str: string): Record<string, unknown> {
  return JSON.parse(str);
}
