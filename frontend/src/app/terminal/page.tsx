"use client";

/**
 * Zyntra Pro Terminal — Institutional Multi-Asset Trading Platform.
 *
 * Inspired by Exness Web Terminal and TradingView:
 * - High-density workspace with crisp 1px borders (#222226) and flat charcoal surfaces (#121214).
 * - Multi-Tab Bottom Dock: Live Open Positions (with floating PnL & Close action), Trade History, Orders.
 * - Strict typography discipline: Newsreader serif for titles, Geist Sans for UI, Geist Mono for numbers.
 * - Live PnL formulas:
 *     Long:  (Current Bid - Entry Price) * Lots * Multiplier
 *     Short: (Entry Price - Current Ask) * Lots * Multiplier
 */
import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useUser, UserButton, useAuth } from "@clerk/nextjs";
import { ThemeToggle } from "@/components/theme-toggle";
import { useMarketStream } from "@/hooks/use-market-stream";
import { useBackendHealth } from "@/hooks/use-backend-health";
import { useMarketStore, PositionItem } from "@/store/market-store";
import { API_BASE_URL } from "@/lib/api";
import {
  ArrowUpRight,
  ArrowDownRight,
  Activity,
  Layers,
  ShieldCheck,
  TrendingUp,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Wallet,
  SlidersHorizontal,
} from "lucide-react";

// Dynamic import for Lightweight Charts (CSR-only canvas rendering with dark placeholder)
const CandleChart = dynamic(
  () => import("@/components/candle-chart"),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[520px] bg-[#0B0B0C] rounded-none flex flex-col items-center justify-center gap-3 text-[#71717A]">
        <div className="w-9 h-9 rounded-none bg-[#1C1C1F] border border-[#222226] flex items-center justify-center">
          <Activity className="w-4 h-4 text-[#0ECB81] animate-spin" />
        </div>
        <span className="text-xs font-sans tracking-wide uppercase text-[#71717A]">
          Initializing Candlestick Feed...
        </span>
      </div>
    ),
  }
);

const ACTIVE_SYMBOLS = ["BTCUSD", "ETHUSD", "XAUUSD", "EURUSD", "US500"];

const SYMBOL_LABELS: Record<string, { name: string; subtitle: string; tag: string }> = {
  BTCUSD: { name: "BTC / USD", subtitle: "Bitcoin Spot", tag: "Binance L2" },
  ETHUSD: { name: "ETH / USD", subtitle: "Ethereum Spot", tag: "Binance L2" },
  XAUUSD: { name: "XAU / USD", subtitle: "Gold Spot", tag: "Simulated" },
  EURUSD: { name: "EUR / USD", subtitle: "Euro / US Dollar", tag: "Simulated" },
  US500: { name: "US500", subtitle: "S&P 500 Index", tag: "Simulated" },
};

function SymbolParamWatcher() {
  const searchParams = useSearchParams();
  const setActiveSymbol = useMarketStore((s) => s.setActiveSymbol);

  React.useEffect(() => {
    const symbol = searchParams.get("symbol") || "BTCUSD";
    const upper = symbol.toUpperCase();
    if (ACTIVE_SYMBOLS.includes(upper)) {
      setActiveSymbol(upper);
    } else {
      setActiveSymbol("BTCUSD");
    }
  }, [searchParams, setActiveSymbol]);

  return null;
}

const CONTRACT_MULTIPLIERS: Record<string, number> = {
  BTCUSD: 1.0,
  ETHUSD: 1.0,
  XAUUSD: 1.0,
  EURUSD: 100000.0,
  US500: 1.0,
};

function getMultiplier(symbol: string): number {
  return CONTRACT_MULTIPLIERS[symbol.toUpperCase()] || 1.0;
}

function StreamStatusPill() {
  const status = useMarketStore((s) => s.wsStatus);
  const latency = useMarketStore((s) => s.wsLatency);

  if (status === "connected") {
    return (
      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-[#1C1C1F] border border-[#222226] text-xs text-[#0ECB81]">
        <span className="w-1.5 h-1.5 rounded-full bg-[#0ECB81] animate-pulse" />
        <span className="font-sans font-medium text-[11px]">Live</span>
        {latency !== null && (
          <span className="font-mono tabular-nums text-[11px] text-[#71717A] pl-1.5 border-l border-[#222226]">
            {latency}ms
          </span>
        )}
      </div>
    );
  }

  if (status === "connecting") {
    return (
      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-[#1C1C1F] border border-[#222226] text-xs text-[#FCD535]">
        <span className="w-1.5 h-1.5 rounded-full bg-[#FCD535] animate-pulse" />
        <span className="font-sans font-medium text-[11px]">Connecting...</span>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-[#1C1C1F] border border-[#222226] text-xs text-[#F6465D]">
      <span className="w-1.5 h-1.5 rounded-full bg-[#F6465D]" />
      <span className="font-sans font-medium text-[11px]">Offline</span>
    </div>
  );
}

function MarketWatchItem({ symbol }: { symbol: string }) {
  const router = useRouter();
  const tick = useMarketStore((s) => s.ticks[symbol]);
  const activeSymbol = useMarketStore((s) => s.activeSymbol);
  const setActiveSymbol = useMarketStore((s) => s.setActiveSymbol);
  const isActive = activeSymbol === symbol;
  const meta = SYMBOL_LABELS[symbol] || { name: symbol, subtitle: "Crypto", tag: "Live" };

  return (
    <button
      onClick={() => {
        setActiveSymbol(symbol);
        router.replace(`/terminal?symbol=${symbol}`, { scroll: false });
      }}
      className={`w-full text-left p-3 rounded-none border transition-colors cursor-pointer ${
        isActive
          ? "bg-[#1C1C1F] border-l-2 border-l-[#FCD535] border-t-transparent border-r-transparent border-b-transparent"
          : "bg-[#0B0B0C] border-transparent hover:bg-[#1C1C1F]"
      }`}
    >
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-2">
          <span className={`text-xs font-semibold font-sans ${isActive ? "text-[#FFFFFF]" : "text-[#A1A1AA]"}`}>
            {meta.name}
          </span>
          <span className="text-[10px] text-[#71717A] font-sans uppercase">
            {meta.subtitle}
          </span>
        </div>
        <span className="text-[10px] font-sans font-medium px-1 py-0.5 rounded-none bg-[#1C1C1F] border border-[#222226] text-[#71717A]">
          {meta.tag}
        </span>
      </div>

      <div className="flex items-baseline justify-between pt-1.5 border-t border-[#222226]">
        <div className="text-sm font-semibold text-[#F4F4F5] font-mono tabular-nums">
          {tick ? `$${tick.bid.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—"}
        </div>
        <div className="text-[11px] font-sans text-[#71717A]">
          Spr: <span className="font-mono tabular-nums text-[#0ECB81] font-medium">{tick ? tick.spread.toFixed(2) : "—"}</span>
        </div>
      </div>
    </button>
  );
}

function TerminalHeaderTicker() {
  const activeSymbol = useMarketStore((s) => s.activeSymbol);
  const tick = useMarketStore((s) => s.ticks[activeSymbol]);
  const meta = SYMBOL_LABELS[activeSymbol] || { name: activeSymbol, subtitle: "Spot", tag: "Live" };

  return (
    <div className="flex items-center justify-between gap-6 flex-wrap">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-none bg-[#1C1C1F] border border-[#222226] flex items-center justify-center font-bold text-[#FCD535] text-xs font-sans">
          {activeSymbol.slice(0, 3)}
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-serif font-bold text-base text-[#FFFFFF] tracking-tight">{meta.name}</h1>
            <span className="text-[10px] font-sans font-medium px-1.5 py-0.5 rounded-none bg-[#1C1C1F] text-[#71717A] border border-[#222226]">
              {meta.tag}
            </span>
          </div>
          <p className="text-xs text-[#71717A] font-sans">
            {meta.subtitle} · Institutional Paper Contract · 1:500 Leverage
          </p>
        </div>
      </div>

      {tick && (
        <div className="flex items-center gap-5 text-xs">
          <div className="flex flex-col">
            <span className="text-[10px] uppercase font-sans text-[#71717A] font-medium">Last Price</span>
            <span className="text-lg font-bold text-[#F4F4F5] font-mono tabular-nums">
              ${tick.mid.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>

          <div className="h-7 w-px bg-[#222226] hidden sm:block" />

          <div className="flex flex-col">
            <span className="text-[10px] uppercase font-sans text-[#71717A] font-medium">Spread</span>
            <span className="text-sm font-semibold text-[#0ECB81] font-mono tabular-nums">
              ${tick.spread.toFixed(2)}
            </span>
          </div>

          <div className="h-7 w-px bg-[#222226] hidden md:block" />

          <div className="hidden md:flex flex-col">
            <span className="text-[10px] uppercase font-sans text-[#71717A] font-medium">Best Bid</span>
            <span className="text-sm font-semibold text-[#F6465D] font-mono tabular-nums">
              ${tick.bid.toFixed(2)}
            </span>
          </div>

          <div className="h-7 w-px bg-[#222226] hidden md:block" />

          <div className="hidden md:flex flex-col">
            <span className="text-[10px] uppercase font-sans text-[#71717A] font-medium">Best Ask</span>
            <span className="text-sm font-semibold text-[#0ECB81] font-mono tabular-nums">
              ${tick.ask.toFixed(2)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function OrderTicket() {
  const activeSymbol = useMarketStore((s) => s.activeSymbol);
  const tick = useMarketStore((s) => s.ticks[activeSymbol]);
  const account = useMarketStore((s) => s.account);
  const placeOptimisticOrder = useMarketStore((s) => s.placeOptimisticOrder);
  const confirmOrderFill = useMarketStore((s) => s.confirmOrderFill);
  const rejectOptimisticOrder = useMarketStore((s) => s.rejectOptimisticOrder);

  const { getToken } = useAuth();

  const [orderType, setOrderType] = React.useState<"market" | "limit">("market");
  const [selectedSide, setSelectedSide] = React.useState<"buy" | "sell">("buy");
  const [lots, setLots] = React.useState<string>("0.10");
  const [limitPrice, setLimitPrice] = React.useState<string>("");
  const [enableSL, setEnableSL] = React.useState<boolean>(false);
  const [stopLoss, setStopLoss] = React.useState<string>("");
  const [enableTP, setEnableTP] = React.useState<boolean>(false);
  const [takeProfit, setTakeProfit] = React.useState<string>("");
  const [submitting, setSubmitting] = React.useState<boolean>(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successNotice, setSuccessNotice] = React.useState<string | null>(null);

  const numericLots = parseFloat(lots) || 0.01;
  const currentPrice = tick
    ? tick.mid
    : activeSymbol === "BTCUSD"
    ? 69420.5
    : 2510.5;

  const displayBid = tick
    ? `$${tick.bid.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : "—";
  const displayAsk = tick
    ? `$${tick.ask.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : "—";

  const mult = getMultiplier(activeSymbol);
  const effectivePrice = orderType === "limit" && parseFloat(limitPrice) > 0
    ? parseFloat(limitPrice)
    : tick
    ? (selectedSide === "buy" ? tick.ask : tick.bid)
    : currentPrice;
  const estimatedMargin = (numericLots * effectivePrice * mult) / account.leverage;
  const slNum = enableSL && stopLoss.trim() !== "" ? parseFloat(stopLoss) : undefined;
  const tpNum = enableTP && takeProfit.trim() !== "" ? parseFloat(takeProfit) : undefined;

  // Real-time boundary validation
  let slInvalid = false;
  let slEstLoss: number | null = null;
  if (slNum !== undefined && !isNaN(slNum)) {
    if (selectedSide === "buy") {
      if (slNum >= effectivePrice) slInvalid = true;
      else slEstLoss = (slNum - effectivePrice) * numericLots * mult;
    } else {
      if (slNum <= effectivePrice) slInvalid = true;
      else slEstLoss = (effectivePrice - slNum) * numericLots * mult;
    }
  }

  let tpInvalid = false;
  let tpEstProfit: number | null = null;
  if (tpNum !== undefined && !isNaN(tpNum)) {
    if (selectedSide === "buy") {
      if (tpNum <= effectivePrice) tpInvalid = true;
      else tpEstProfit = (tpNum - effectivePrice) * numericLots * mult;
    } else {
      if (tpNum >= effectivePrice) tpInvalid = true;
      else tpEstProfit = (effectivePrice - tpNum) * numericLots * mult;
    }
  }

  const handleExecute = async () => {
    setErrorMsg(null);
    setSuccessNotice(null);
    if (numericLots <= 0) {
      setErrorMsg("Please enter a valid volume.");
      return;
    }

    if (orderType === "limit" && (!limitPrice || parseFloat(limitPrice) <= 0)) {
      setErrorMsg("Please enter a valid limit price.");
      return;
    }

    if (enableSL && slNum !== undefined) {
      if (isNaN(slNum) || slNum <= 0) {
        setErrorMsg("Please enter a valid Stop Loss price.");
        return;
      }
      if (slInvalid) {
        setErrorMsg(
          selectedSide === "buy"
            ? `Stop Loss for BUY ($${slNum.toFixed(2)}) must be strictly below execution price ($${effectivePrice.toFixed(2)}).`
            : `Stop Loss for SELL ($${slNum.toFixed(2)}) must be strictly above execution price ($${effectivePrice.toFixed(2)}).`
        );
        return;
      }
    }

    if (enableTP && tpNum !== undefined) {
      if (isNaN(tpNum) || tpNum <= 0) {
        setErrorMsg("Please enter a valid Take Profit price.");
        return;
      }
      if (tpInvalid) {
        setErrorMsg(
          selectedSide === "buy"
            ? `Take Profit for BUY ($${tpNum.toFixed(2)}) must be strictly above execution price ($${effectivePrice.toFixed(2)}).`
            : `Take Profit for SELL ($${tpNum.toFixed(2)}) must be strictly below execution price ($${effectivePrice.toFixed(2)}).`
        );
        return;
      }
    }

    const requestedPriceNum = orderType === "limit" ? parseFloat(limitPrice) : undefined;

    const optimisticResult = placeOptimisticOrder({
      symbol: activeSymbol,
      side: selectedSide,
      orderType,
      lots: numericLots,
      requestedPrice: requestedPriceNum,
      stopLoss: enableSL && slNum !== undefined && !isNaN(slNum) ? slNum : undefined,
      takeProfit: enableTP && tpNum !== undefined && !isNaN(tpNum) ? tpNum : undefined,
    });

    if (!optimisticResult.success) {
      setErrorMsg(optimisticResult.error);
      return;
    }

    const { clientOrderId } = optimisticResult;
    setSubmitting(true);

    try {
      const token = await getToken();

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      // 5-second abort timeout to prevent stuck EXECUTING... state
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const res = await fetch(`${API_BASE_URL}/api/v1/orders/execute`, {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          symbol: activeSymbol,
          side: selectedSide,
          order_type: orderType,
          lots: numericLots,
          requested_price: requestedPriceNum,
          stop_loss: enableSL && slNum !== undefined && !isNaN(slNum) ? slNum : null,
          take_profit: enableTP && tpNum !== undefined && !isNaN(tpNum) ? tpNum : null,
          client_order_id: clientOrderId,
        }),
      });
      clearTimeout(timeout);

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const message = errData.detail || `Server returned code ${res.status}`;
        console.error(`[OrderTicket] Order execution failed (${res.status}):`, errData);
        rejectOptimisticOrder(clientOrderId, message);
        setErrorMsg(message);
      } else {
        const serverData = await res.json();
        confirmOrderFill(clientOrderId, serverData);
        if ((serverData.status || "").toLowerCase() === "pending") {
          const reqPx = Number(serverData.requested_price ?? requestedPriceNum ?? 0);
          setSuccessNotice(
            `Limit Order #${serverData.id} resting: ${selectedSide.toUpperCase()} ${numericLots.toFixed(2)} ${activeSymbol} @ $${reqPx.toLocaleString("en-US", { minimumFractionDigits: 2 })}`
          );
        } else {
          const fillPx = Number(serverData.fill_price ?? 0);
          setSuccessNotice(
            `Filled ${selectedSide.toUpperCase()} ${numericLots.toFixed(2)} ${activeSymbol} at $${fillPx.toLocaleString("en-US", { minimumFractionDigits: 2 })} (Order #${serverData.id})`
          );
        }

        // Immediate state synchronization after mutation
        try {
          const [acctRes, posRes] = await Promise.all([
            fetch(`${API_BASE_URL}/api/v1/orders/account`, { headers }),
            fetch(`${API_BASE_URL}/api/v1/positions`, { headers }),
          ]);
          if (acctRes.ok) {
            const acct = await acctRes.json();
            useMarketStore.getState().syncAccount(acct);
          } else {
            console.error(`[OrderTicket] Post-order account sync failed (${acctRes.status})`);
          }
          if (posRes.ok) {
            const posData = await posRes.json();
            useMarketStore.getState().setOpenPositions(posData);
          } else {
            console.error(`[OrderTicket] Post-order positions sync failed (${posRes.status})`);
          }
        } catch (syncErr) {
          console.error("[OrderTicket] Post-order background sync error:", syncErr);
        }
      }
    } catch (err: unknown) {
      const message =
        err instanceof DOMException && err.name === "AbortError"
          ? "Order execution timed out (5s). Please retry."
          : err instanceof Error
          ? err.message
          : "Network error executing order.";
      console.error("Order execution error:", err);
      rejectOptimisticOrder(clientOrderId, message);
      setErrorMsg(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-2.5 border-b border-[#222226]">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#FCD535]" />
          <span className="font-serif font-bold text-xs uppercase tracking-wider text-[#FFFFFF]">
            Quick Execution
          </span>
        </div>

        {/* Order Type Tabs */}
        <div className="flex items-center p-0.5 rounded-none bg-[#0B0B0C] border border-[#222226]">
          <button
            onClick={() => setOrderType("market")}
            className={`px-2.5 py-0.5 text-xs font-medium font-sans transition-colors cursor-pointer ${
              orderType === "market"
                ? "bg-[#1C1C1F] text-[#FFFFFF]"
                : "text-[#71717A] hover:text-[#A1A1AA]"
            }`}
          >
            Market
          </button>
          <button
            onClick={() => setOrderType("limit")}
            className={`px-2.5 py-0.5 text-xs font-medium font-sans transition-colors cursor-pointer ${
              orderType === "limit"
                ? "bg-[#1C1C1F] text-[#FFFFFF]"
                : "text-[#71717A] hover:text-[#A1A1AA]"
            }`}
          >
            Limit
          </button>
        </div>
      </div>

      {/* Error alert banner */}
      {errorMsg && (
        <div className="p-2.5 rounded-none bg-[#F6465D]/10 border border-[#F6465D]/30 text-[#F6465D] text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="font-sans leading-tight">{errorMsg}</span>
        </div>
      )}

      {/* Inline Success Confirmation Banner */}
      {successNotice && (
        <div className="p-2.5 rounded-none bg-[#0ECB81]/10 border border-[#0ECB81]/30 text-[#0ECB81] text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="font-sans leading-tight">{successNotice}</span>
        </div>
      )}

      {/* Side-by-Side SELL & BUY Price Boxes */}
      <div className="grid grid-cols-2 gap-2">
        <div
          onClick={() => setSelectedSide("sell")}
          className={`p-2.5 rounded-none border transition-colors cursor-pointer flex flex-col gap-0.5 ${
            selectedSide === "sell"
              ? "border-[#F6465D] bg-[#F6465D]/10"
              : "border-[#222226] bg-[#0B0B0C] hover:border-[#F6465D]/40"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-[#F6465D]">
            <span className="flex items-center gap-1">
              <ArrowDownRight className="w-3.5 h-3.5" /> SELL
            </span>
            <span className="text-[10px] text-[#71717A] font-sans uppercase">Bid</span>
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-[#F6465D]">
            {displayBid}
          </div>
        </div>

        <div
          onClick={() => setSelectedSide("buy")}
          className={`p-2.5 rounded-none border transition-colors cursor-pointer flex flex-col gap-0.5 ${
            selectedSide === "buy"
              ? "border-[#0ECB81] bg-[#0ECB81]/10"
              : "border-[#222226] bg-[#0B0B0C] hover:border-[#0ECB81]/40"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-[#0ECB81]">
            <span className="flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5" /> BUY
            </span>
            <span className="text-[10px] text-[#71717A] font-sans uppercase">Ask</span>
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-[#0ECB81]">
            {displayAsk}
          </div>
        </div>
      </div>

      {/* Volume Input & Lot Presets */}
      <div className="flex flex-col gap-1.5">
        <div className="flex justify-between items-center text-xs">
          <span className="text-[#71717A] font-medium text-xs">Volume (Lots)</span>
          <span className="font-sans text-xs text-[#71717A] font-medium">1:500 Leverage</span>
        </div>

        <input
          type="number"
          step="0.01"
          min="0.01"
          max="100"
          value={lots}
          onChange={(e) => setLots(e.target.value)}
          className="h-8.5 w-full bg-[#0B0B0C] border border-[#222226] focus:border-[#FCD535] rounded-none px-3 text-[#F4F4F5] font-mono tabular-nums text-sm focus:outline-none transition-colors"
          placeholder="0.10"
        />

        {/* Quick Lot Presets */}
        <div className="grid grid-cols-4 gap-1 pt-0.5">
          {["0.01", "0.05", "0.10", "0.50"].map((qty) => (
            <button
              key={qty}
              onClick={() => setLots(qty)}
              className={`py-1 text-center text-xs font-mono tabular-nums font-medium rounded-none border transition-colors cursor-pointer ${
                lots === qty
                  ? "bg-[#1C1C1F] text-[#FFFFFF] border-[#FCD535]/70"
                  : "bg-[#0B0B0C] border-[#222226] text-[#71717A] hover:border-[#2E2E33] hover:text-[#F4F4F5]"
              }`}
            >
              {qty}
            </button>
          ))}
        </div>
      </div>

      {/* Limit Price Input (if limit order type) */}
      {orderType === "limit" && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between items-center text-xs">
            <span className="text-[#71717A] font-medium text-xs">Limit Execution Price</span>
            <span className="font-sans text-[11px] text-[#71717A]">
              Ref: <span className="font-mono tabular-nums">${currentPrice.toFixed(2)}</span>
            </span>
          </div>
          <input
            type="number"
            step="0.10"
            value={limitPrice}
            onChange={(e) => setLimitPrice(e.target.value)}
            placeholder={currentPrice.toFixed(2)}
            className="h-8.5 w-full bg-[#0B0B0C] border border-[#222226] focus:border-[#FCD535] rounded-none px-3 text-[#F4F4F5] font-mono tabular-nums text-sm focus:outline-none transition-colors"
          />
        </div>
      )}

      {/* Stop Loss & Take Profit (Bracket Risk Controls) */}
      <div className="p-2.5 rounded-none bg-[#0B0B0C] border border-[#222226] flex flex-col gap-2.5 text-xs">
        {/* SL Row */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={enableSL}
                onChange={(e) => {
                  setEnableSL(e.target.checked);
                  if (e.target.checked && !stopLoss) {
                    const defSL = selectedSide === "buy" ? effectivePrice * 0.99 : effectivePrice * 1.01;
                    setStopLoss(defSL.toFixed(2));
                  }
                }}
                className="w-3.5 h-3.5 accent-[#F6465D] bg-[#121214] border-[#222226] rounded-none cursor-pointer"
              />
              <span className="font-sans font-semibold text-[#F6465D] text-[11px] uppercase tracking-wider">
                Stop Loss
              </span>
            </label>
            {enableSL && slEstLoss !== null && (
              <span className="font-mono tabular-nums text-[11px] text-[#F6465D] font-medium">
                Est: -${Math.abs(slEstLoss).toFixed(2)}
              </span>
            )}
          </div>
          {enableSL && (
            <div className="flex flex-col gap-0.5">
              <input
                type="number"
                step="0.10"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                placeholder={selectedSide === "buy" ? `< ${effectivePrice.toFixed(2)}` : `> ${effectivePrice.toFixed(2)}`}
                className={`h-7.5 w-full bg-[#121214] border ${
                  slInvalid ? "border-[#F6465D]" : "border-[#222226] focus:border-[#F6465D]"
                } rounded-none px-2.5 text-[#F4F4F5] font-mono tabular-nums text-xs focus:outline-none transition-colors`}
              />
              {slInvalid && (
                <span className="text-[10px] text-[#F6465D] font-sans">
                  {selectedSide === "buy" ? "Must be below entry price" : "Must be above entry price"}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="h-px bg-[#222226]" />

        {/* TP Row */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={enableTP}
                onChange={(e) => {
                  setEnableTP(e.target.checked);
                  if (e.target.checked && !takeProfit) {
                    const defTP = selectedSide === "buy" ? effectivePrice * 1.02 : effectivePrice * 0.98;
                    setTakeProfit(defTP.toFixed(2));
                  }
                }}
                className="w-3.5 h-3.5 accent-[#0ECB81] bg-[#121214] border-[#222226] rounded-none cursor-pointer"
              />
              <span className="font-sans font-semibold text-[#0ECB81] text-[11px] uppercase tracking-wider">
                Take Profit
              </span>
            </label>
            {enableTP && tpEstProfit !== null && (
              <span className="font-mono tabular-nums text-[11px] text-[#0ECB81] font-medium">
                Est: +${tpEstProfit.toFixed(2)}
              </span>
            )}
          </div>
          {enableTP && (
            <div className="flex flex-col gap-0.5">
              <input
                type="number"
                step="0.10"
                value={takeProfit}
                onChange={(e) => setTakeProfit(e.target.value)}
                placeholder={selectedSide === "buy" ? `> ${effectivePrice.toFixed(2)}` : `< ${effectivePrice.toFixed(2)}`}
                className={`h-7.5 w-full bg-[#121214] border ${
                  tpInvalid ? "border-[#F6465D]" : "border-[#222226] focus:border-[#0ECB81]"
                } rounded-none px-2.5 text-[#F4F4F5] font-mono tabular-nums text-xs focus:outline-none transition-colors`}
              />
              {tpInvalid && (
                <span className="text-[10px] text-[#F6465D] font-sans">
                  {selectedSide === "buy" ? "Must be above entry price" : "Must be below entry price"}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Margin Preview */}
      <div className="p-2.5 rounded-none bg-[#0B0B0C] border border-[#222226] flex items-center justify-between text-xs">
        <span className="text-[#71717A] font-sans font-medium">Estimated Margin:</span>
        <span className="text-[#F4F4F5] font-mono tabular-nums font-semibold">
          ${estimatedMargin.toFixed(2)} USD
        </span>
      </div>

      {/* Single Solid Execution CTA Button */}
      <button
        id="btn-execute-order"
        disabled={submitting}
        onClick={handleExecute}
        className={`h-9.5 w-full rounded-none font-sans font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer text-center disabled:opacity-50 ${
          selectedSide === "buy"
            ? "bg-[#0ECB81] hover:bg-[#0CA96C] text-black"
            : "bg-[#F6465D] hover:bg-[#D8384E] text-white"
        }`}
      >
        {submitting
          ? "EXECUTING..."
          : `${selectedSide.toUpperCase()} ${numericLots.toFixed(2)} ${activeSymbol.replace("USD", "")}`}
      </button>

      {/* Account Balance Ledger */}
      <div className="p-3 rounded-none bg-[#0B0B0C] border border-[#222226] flex flex-col gap-2 text-xs">
        <div className="flex justify-between items-center">
          <span className="font-sans text-[#71717A] flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-[#FCD535]" /> Demo Balance
          </span>
          <span className="text-[#F4F4F5] font-semibold font-mono tabular-nums">
            ${account.balance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
        <div className="flex justify-between items-center">
          <span className="font-sans text-[#71717A]">Free Margin</span>
          <span className="text-[#0ECB81] font-semibold font-mono tabular-nums">
            ${account.freeMargin.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
        <div className="flex justify-between items-center">
          <span className="font-sans text-[#71717A]">Used Margin</span>
          <span className="text-[#71717A] font-mono tabular-nums">
            ${account.usedMargin.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
      </div>
    </div>
  );
}

function RiskEditModal({
  position,
  onClose,
}: {
  position: PositionItem;
  onClose: () => void;
}) {
  const { getToken } = useAuth();
  const updatePositionRiskLocally = useMarketStore((s) => s.updatePositionRiskLocally);
  const [stopLoss, setStopLoss] = React.useState<string>(
    position.stopLoss !== undefined && position.stopLoss !== null ? String(position.stopLoss) : ""
  );
  const [takeProfit, setTakeProfit] = React.useState<string>(
    position.takeProfit !== undefined && position.takeProfit !== null ? String(position.takeProfit) : ""
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const slNum = stopLoss.trim() !== "" ? parseFloat(stopLoss) : null;
  const tpNum = takeProfit.trim() !== "" ? parseFloat(takeProfit) : null;
  const mult = getMultiplier(position.symbol);

  // Validation against entry price
  let slInvalid = false;
  let tpInvalid = false;
  if (slNum !== null && !isNaN(slNum)) {
    if (position.side === "buy" && slNum >= position.entryPrice) slInvalid = true;
    if (position.side === "sell" && slNum <= position.entryPrice) slInvalid = true;
  }
  if (tpNum !== null && !isNaN(tpNum)) {
    if (position.side === "buy" && tpNum <= position.entryPrice) tpInvalid = true;
    if (position.side === "sell" && tpNum >= position.entryPrice) tpInvalid = true;
  }

  const handleSave = async () => {
    setError(null);
    if (slInvalid) {
      setError(
        position.side === "buy"
          ? `Stop Loss must be strictly below Entry Price ($${position.entryPrice.toFixed(2)})`
          : `Stop Loss must be strictly above Entry Price ($${position.entryPrice.toFixed(2)})`
      );
      return;
    }
    if (tpInvalid) {
      setError(
        position.side === "buy"
          ? `Take Profit must be strictly above Entry Price ($${position.entryPrice.toFixed(2)})`
          : `Take Profit must be strictly below Entry Price ($${position.entryPrice.toFixed(2)})`
      );
      return;
    }

    setSaving(true);
    try {
      const token = await getToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`${API_BASE_URL}/api/v1/positions/${position.id}/risk`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          stop_loss: slNum !== null && !isNaN(slNum) ? slNum : null,
          take_profit: tpNum !== null && !isNaN(tpNum) ? tpNum : null,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setError(errData.detail || `Failed to update risk (${res.status})`);
      } else {
        const updated = await res.json();
        updatePositionRiskLocally(position.id, {
          stopLoss: updated.stop_loss !== null && updated.stop_loss !== undefined ? updated.stop_loss : undefined,
          takeProfit: updated.take_profit !== null && updated.take_profit !== undefined ? updated.take_profit : undefined,
        });
        onClose();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error updating position risk");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div className="w-full max-w-md bg-[#121214] border border-[#222226] shadow-2xl p-5 flex flex-col gap-4">
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#222226]">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#FCD535]" />
            <h3 className="font-serif font-bold text-sm text-[#FFFFFF] tracking-tight">
              Modify Position Risk #{position.orderId || position.id}
            </h3>
          </div>
          <button onClick={onClose} className="text-[#71717A] hover:text-[#FFFFFF] cursor-pointer text-sm">
            ✕
          </button>
        </div>

        {/* Position Context */}
        <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#0B0B0C] border border-[#222226] text-xs">
          <div>
            <span className="text-[10px] text-[#71717A] uppercase font-sans">Instrument</span>
            <div className="font-semibold text-[#FFFFFF] font-sans">
              {position.symbol} · <span className={position.side === "buy" ? "text-[#0ECB81]" : "text-[#F6465D]"}>{position.side.toUpperCase()}</span>
            </div>
          </div>
          <div>
            <span className="text-[10px] text-[#71717A] uppercase font-sans">Volume</span>
            <div className="font-mono text-[#F4F4F5] tabular-nums">{position.lots.toFixed(2)} Lots</div>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-[#71717A] uppercase font-sans">Entry Price</span>
            <div className="font-mono text-[#FCD535] tabular-nums font-semibold">${position.entryPrice.toFixed(2)}</div>
          </div>
        </div>

        {error && (
          <div className="p-2 bg-[#F6465D]/10 border border-[#F6465D]/30 text-[#F6465D] text-xs flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="font-sans leading-tight">{error}</span>
          </div>
        )}

        {/* Stop Loss Field */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-sans font-semibold text-[#F6465D]">Stop Loss (SL)</span>
            {stopLoss && (
              <button
                type="button"
                onClick={() => setStopLoss("")}
                className="text-[10px] text-[#71717A] hover:text-[#F6465D] cursor-pointer"
              >
                Clear SL
              </button>
            )}
          </div>
          <input
            type="number"
            step="0.10"
            value={stopLoss}
            onChange={(e) => setStopLoss(e.target.value)}
            placeholder={position.side === "buy" ? `< ${position.entryPrice.toFixed(2)}` : `> ${position.entryPrice.toFixed(2)}`}
            className={`h-8 w-full bg-[#0B0B0C] border ${
              slInvalid ? "border-[#F6465D]" : "border-[#222226] focus:border-[#F6465D]"
            } rounded-none px-3 text-[#F4F4F5] font-mono tabular-nums text-xs focus:outline-none transition-colors`}
          />
          <div className="flex justify-between text-[10px] text-[#71717A]">
            <span>{position.side === "buy" ? "Must be below entry price" : "Must be above entry price"}</span>
            {slNum !== null && !isNaN(slNum) && (
              <span className={slInvalid ? "text-[#F6465D]" : "text-[#71717A]"}>
                {slInvalid
                  ? "Invalid trigger"
                  : `Est: -$${Math.abs(
                      (position.side === "buy"
                        ? slNum - position.entryPrice
                        : position.entryPrice - slNum) *
                        position.lots *
                        mult
                    ).toFixed(2)}`}
              </span>
            )}
          </div>
        </div>

        {/* Take Profit Field */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-sans font-semibold text-[#0ECB81]">Take Profit (TP)</span>
            {takeProfit && (
              <button
                type="button"
                onClick={() => setTakeProfit("")}
                className="text-[10px] text-[#71717A] hover:text-[#0ECB81] cursor-pointer"
              >
                Clear TP
              </button>
            )}
          </div>
          <input
            type="number"
            step="0.10"
            value={takeProfit}
            onChange={(e) => setTakeProfit(e.target.value)}
            placeholder={position.side === "buy" ? `> ${position.entryPrice.toFixed(2)}` : `< ${position.entryPrice.toFixed(2)}`}
            className={`h-8 w-full bg-[#0B0B0C] border ${
              tpInvalid ? "border-[#F6465D]" : "border-[#222226] focus:border-[#0ECB81]"
            } rounded-none px-3 text-[#F4F4F5] font-mono tabular-nums text-xs focus:outline-none transition-colors`}
          />
          <div className="flex justify-between text-[10px] text-[#71717A]">
            <span>{position.side === "buy" ? "Must be above entry price" : "Must be below entry price"}</span>
            {tpNum !== null && !isNaN(tpNum) && (
              <span className={tpInvalid ? "text-[#F6465D]" : "text-[#71717A]"}>
                {tpInvalid
                  ? "Invalid trigger"
                  : `Est: +$${Math.abs(
                      (position.side === "buy"
                        ? tpNum - position.entryPrice
                        : position.entryPrice - tpNum) *
                        position.lots *
                        mult
                    ).toFixed(2)}`}
              </span>
            )}
          </div>
        </div>

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#222226]">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-sans text-[#A1A1AA] hover:text-[#FFFFFF] bg-[#1C1C1F] border border-[#222226] rounded-none cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || slInvalid || tpInvalid}
            onClick={handleSave}
            className="px-4 py-1.5 text-xs font-sans font-bold uppercase tracking-wider text-black bg-[#FCD535] hover:bg-[#E5C02B] disabled:opacity-50 rounded-none cursor-pointer"
          >
            {saving ? "Updating..." : "Save Risk Parameters"}
          </button>
        </div>
      </div>
    </div>
  );
}

function TerminalBottomDock() {
  const { getToken } = useAuth();
  const ticks = useMarketStore((s) => s.ticks);
  const account = useMarketStore((s) => s.account);
  const orders = useMarketStore((s) => s.orders);
  const openPositions = useMarketStore((s) => s.openPositions);
  const closedPositions = useMarketStore((s) => s.closedPositions);
  const closePositionLocally = useMarketStore((s) => s.closePositionLocally);
  const cancelOrderLocally = useMarketStore((s) => s.cancelOrderLocally);
  const liveNotification = useMarketStore((s) => s.liveNotification);
  const clearLiveNotification = useMarketStore((s) => s.clearLiveNotification);

  const [activeTab, setActiveTab] = React.useState<"positions" | "history" | "orders">("positions");
  const [closingId, setClosingId] = React.useState<number | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = React.useState<number | null>(null);
  const [statusMsg, setStatusMsg] = React.useState<{ type: "success" | "error"; text: string } | null>(null);
  const [editingRiskPos, setEditingRiskPos] = React.useState<PositionItem | null>(null);

  // Compute live unrealized PnL per position
  const livePositions = React.useMemo(() => {
    return openPositions.map((pos) => {
      const sym = pos.symbol.toUpperCase();
      const mult = getMultiplier(sym);
      const tick = ticks[sym];

      let liveExit = pos.entryPrice;
      if (tick) {
        liveExit = pos.side === "buy" ? tick.bid : tick.ask;
      }

      let pnl = 0;
      if (pos.side === "buy") {
        pnl = (liveExit - pos.entryPrice) * pos.lots * mult;
      } else {
        pnl = (pos.entryPrice - liveExit) * pos.lots * mult;
      }

      const pnlPct = pos.marginUsed > 0 ? (pnl / pos.marginUsed) * 100 : 0;

      return {
        ...pos,
        liveExit,
        pnl,
        pnlPct,
      };
    });
  }, [openPositions, ticks]);

  const totalUnrealizedPnL = React.useMemo(() => {
    return livePositions.reduce((sum, p) => sum + p.pnl, 0);
  }, [livePositions]);
  const totalEquity = (account.balance || 0) + totalUnrealizedPnL;
  const marginLevel = account.usedMargin > 0 ? (totalEquity / account.usedMargin) * 100 : null;
  const isMarginCall = marginLevel !== null && marginLevel <= 100 && marginLevel > 50;
  const isStopOutZone = marginLevel !== null && marginLevel <= 50;

  const handleClose = async (positionId: number) => {
    setStatusMsg(null);
    setClosingId(positionId);

    try {
      const token = await getToken();
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`${API_BASE_URL}/api/v1/positions/${positionId}/close`, {
        method: "POST",
        headers,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = err.detail || `Close failed (${res.status})`;
        console.error(`[TerminalBottomDock] Close position #${positionId} failed (${res.status}):`, err);
        setStatusMsg({ type: "error", text: msg });
      } else {
        const data = await res.json();
        closePositionLocally(positionId, {
          closePrice: data.close_price,
          realizedPnl: data.realized_pnl,
          marginReleased: data.margin_released,
          newBalance: data.new_balance,
          newEquity: data.new_equity,
          newUsedMargin: data.new_used_margin,
          newFreeMargin: data.new_free_margin,
          closedAt: data.closed_at,
        });
        setStatusMsg({
          type: "success",
          text: `Closed #${positionId} (${data.symbol}) at $${data.close_price.toFixed(2)} | Realized: ${data.realized_pnl >= 0 ? "+" : ""}$${data.realized_pnl.toFixed(2)}`,
        });

        // Background reconciliation
        try {
          const [acctRes, posRes, histRes] = await Promise.all([
            fetch(`${API_BASE_URL}/api/v1/orders/account`, { headers }),
            fetch(`${API_BASE_URL}/api/v1/positions`, { headers }),
            fetch(`${API_BASE_URL}/api/v1/positions/history`, { headers }),
          ]);
          if (acctRes.ok) useMarketStore.getState().syncAccount(await acctRes.json());
          else console.error(`[TerminalBottomDock] Reconciliation account sync failed (${acctRes.status})`);
          if (posRes.ok) useMarketStore.getState().setOpenPositions(await posRes.json());
          else console.error(`[TerminalBottomDock] Reconciliation positions sync failed (${posRes.status})`);
          if (histRes.ok) useMarketStore.getState().setClosedPositions(await histRes.json());
          else console.error(`[TerminalBottomDock] Reconciliation history sync failed (${histRes.status})`);
        } catch (syncErr) {
          console.error("[TerminalBottomDock] Post-close background sync error:", syncErr);
        }
      }
    } catch (err: unknown) {
      console.error(`[TerminalBottomDock] Network error closing position #${positionId}:`, err);
      setStatusMsg({ type: "error", text: err instanceof Error ? err.message : "Error closing position" });
    } finally {
      setClosingId(null);
    }
  };

  const handleCancelOrder = async (serverOrderId: number) => {
    setStatusMsg(null);
    setCancellingOrderId(serverOrderId);
    try {
      const token = await getToken();
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`${API_BASE_URL}/api/v1/orders/${serverOrderId}/cancel`, {
        method: "POST",
        headers,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setStatusMsg({ type: "error", text: err.detail || `Cancel failed (${res.status})` });
      } else {
        const data = await res.json();
        cancelOrderLocally(serverOrderId, {
          balance: data.balance,
          equity: data.equity,
          used_margin: data.used_margin,
          free_margin: data.free_margin,
        });
        setStatusMsg({
          type: "success",
          text: `Cancelled pending limit order #${serverOrderId} (${data.symbol}) and released $${Number(data.margin_used).toFixed(2)} margin.`,
        });
      }
    } catch (err: unknown) {
      setStatusMsg({ type: "error", text: err instanceof Error ? err.message : "Error cancelling order" });
    } finally {
      setCancellingOrderId(null);
    }
  };

  return (
    <div className="flex flex-col h-full gap-2">
      {/* Dock Tabs Header */}
      <div className="flex items-center justify-between pb-2 border-b border-[#222226] shrink-0">
        <div className="flex items-center gap-4 text-xs font-sans">
          <button
            onClick={() => setActiveTab("positions")}
            className={`flex items-center gap-1.5 pb-1 border-b-2 transition-colors cursor-pointer ${
              activeTab === "positions"
                ? "border-[#FCD535] text-[#FFFFFF] font-semibold"
                : "border-transparent text-[#71717A] hover:text-[#F4F4F5]"
            }`}
          >
            <span>Open Positions</span>
            <span className="text-[10px] font-mono px-1 py-0.2 bg-[#1C1C1F] border border-[#222226] text-[#A1A1AA]">
              {openPositions.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("history")}
            className={`flex items-center gap-1.5 pb-1 border-b-2 transition-colors cursor-pointer ${
              activeTab === "history"
                ? "border-[#FCD535] text-[#FFFFFF] font-semibold"
                : "border-transparent text-[#71717A] hover:text-[#F4F4F5]"
            }`}
          >
            <span>Trade History</span>
            <span className="text-[10px] font-mono px-1 py-0.2 bg-[#1C1C1F] border border-[#222226] text-[#A1A1AA]">
              {closedPositions.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("orders")}
            className={`flex items-center gap-1.5 pb-1 border-b-2 transition-colors cursor-pointer ${
              activeTab === "orders"
                ? "border-[#FCD535] text-[#FFFFFF] font-semibold"
                : "border-transparent text-[#71717A] hover:text-[#F4F4F5]"
            }`}
          >
            <span>Orders Audit</span>
            <span className="text-[10px] font-mono px-1 py-0.2 bg-[#1C1C1F] border border-[#222226] text-[#A1A1AA]">
              {orders.length}
            </span>
          </button>
        </div>

        {/* Live Equity, Margin Level & Free Margin Chips */}
        <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
          {marginLevel !== null && (
            <div className="hidden lg:flex items-center gap-1.5 text-[11px]">
              <span className="text-[#71717A] font-sans">Margin Lvl:</span>
              <span
                className={`font-semibold ${
                  isStopOutZone
                    ? "text-[#F6465D]"
                    : isMarginCall
                    ? "text-[#FCD535]"
                    : "text-[#A1A1AA]"
                }`}
              >
                {marginLevel.toFixed(1)}%
              </span>
              {isStopOutZone && (
                <span className="px-1 py-0.2 text-[9px] font-sans font-bold uppercase bg-[#F6465D]/15 border border-[#F6465D]/40 text-[#F6465D] animate-pulse">
                  STOP-OUT ≤50%
                </span>
              )}
              {isMarginCall && (
                <span className="px-1 py-0.2 text-[9px] font-sans font-bold uppercase bg-[#FCD535]/15 border border-[#FCD535]/40 text-[#FCD535]">
                  MARGIN CALL
                </span>
              )}
            </div>
          )}
          <div className="hidden sm:flex items-center gap-1 text-[11px]">
            <span className="text-[#71717A] font-sans">Equity:</span>
            <span className="font-semibold text-[#F4F4F5]">
              ${totalEquity.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="hidden md:flex items-center gap-1 text-[11px]">
            <span className="text-[#71717A] font-sans">Free Margin:</span>
            <span className="text-[#0ECB81] font-semibold">
              ${account.freeMargin.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex items-center gap-1 text-[11px]">
            <span className="text-[#71717A] font-sans">Unrealized PnL:</span>
            <span className={`font-bold ${totalUnrealizedPnL >= 0 ? "text-[#0ECB81]" : "text-[#F6465D]"}`}>
              {totalUnrealizedPnL >= 0 ? "+" : ""}${totalUnrealizedPnL.toFixed(2)}
            </span>
          </div>
        </div>
      </div>

      {liveNotification && (
        <div
          className={`px-2.5 py-1 text-xs font-sans border shrink-0 flex items-center justify-between ${
            liveNotification.kind === "sl" || liveNotification.kind === "stop_out"
              ? "bg-[#F6465D]/10 border-[#F6465D]/30 text-[#F6465D]"
              : liveNotification.kind === "tp"
              ? "bg-[#0ECB81]/10 border-[#0ECB81]/30 text-[#0ECB81]"
              : "bg-[#FCD535]/10 border-[#FCD535]/30 text-[#FCD535]"
          }`}
        >
          <span>{liveNotification.text}</span>
          <button onClick={clearLiveNotification} className="text-[10px] uppercase font-mono cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {statusMsg && (
        <div
          className={`px-2.5 py-1 text-xs font-sans border shrink-0 flex items-center justify-between ${
            statusMsg.type === "success"
              ? "bg-[#0ECB81]/10 border-[#0ECB81]/30 text-[#0ECB81]"
              : "bg-[#F6465D]/10 border-[#F6465D]/30 text-[#F6465D]"
          }`}
        >
          <span>{statusMsg.text}</span>
          <button onClick={() => setStatusMsg(null)} className="text-[10px] uppercase font-mono cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* DOCK TAB 1: OPEN POSITIONS */}
      {activeTab === "positions" && (
        <div className="overflow-x-auto flex-1">
          {livePositions.length === 0 ? (
            <div className="h-32 flex flex-col items-center justify-center gap-1 text-[#71717A] text-xs">
              <span>No open positions.</span>
              <span className="text-[11px] text-[#52525B]">Execute an order above to monitor live floating PnL.</span>
            </div>
          ) : (
            <table className="w-full text-left text-xs font-sans border-collapse">
              <thead>
                <tr className="border-b border-[#222226] text-[#71717A] text-[11px] uppercase tracking-wider">
                  <th className="py-2 px-3 font-medium">Position</th>
                  <th className="py-2 px-3 font-medium">Side</th>
                  <th className="py-2 px-3 font-medium">Symbol</th>
                  <th className="py-2 px-3 font-medium">Lots</th>
                  <th className="py-2 px-3 font-medium text-right">Entry</th>
                  <th className="py-2 px-3 font-medium text-right">Market Price</th>
                  <th className="py-2 px-3 font-medium text-right">SL</th>
                  <th className="py-2 px-3 font-medium text-right">TP</th>
                  <th className="py-2 px-3 font-medium text-right">Margin</th>
                  <th className="py-2 px-3 font-medium text-right">Unrealized PnL</th>
                  <th className="py-2 px-3 font-medium text-right">Return %</th>
                  <th className="py-2 px-3 font-medium text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222226]">
                {livePositions.map((pos) => (
                  <tr key={pos.id} className="hover:bg-[#1C1C1F] transition-colors">
                    <td className="py-2 px-3 font-mono text-[11px] text-[#A1A1AA]">
                      #{pos.orderId || pos.id}
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-bold uppercase rounded-none ${
                          pos.side === "buy"
                            ? "bg-[#0ECB81]/15 text-[#0ECB81] border border-[#0ECB81]/30"
                            : "bg-[#F6465D]/15 text-[#F6465D] border border-[#F6465D]/30"
                        }`}
                      >
                        {pos.side}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-medium text-[#F4F4F5] font-sans">
                      {pos.symbol}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-[#F4F4F5]">
                      {pos.lots.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-[#A1A1AA]">
                      ${pos.entryPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-[#F4F4F5] font-semibold">
                      ${pos.liveExit.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-xs">
                      <button
                        onClick={() => setEditingRiskPos(pos)}
                        className="hover:underline cursor-pointer inline-flex items-center gap-1 justify-end"
                        title="Modify Stop Loss & Take Profit"
                      >
                        <span className={pos.stopLoss ? "text-[#F6465D] font-medium" : "text-[#52525B]"}>
                          {pos.stopLoss ? `$${pos.stopLoss.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                        </span>
                      </button>
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-xs">
                      <button
                        onClick={() => setEditingRiskPos(pos)}
                        className="hover:underline cursor-pointer inline-flex items-center gap-1 justify-end"
                        title="Modify Stop Loss & Take Profit"
                      >
                        <span className={pos.takeProfit ? "text-[#0ECB81] font-medium" : "text-[#52525B]"}>
                          {pos.takeProfit ? `$${pos.takeProfit.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                        </span>
                      </button>
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-[#71717A]">
                      ${pos.marginUsed.toFixed(2)}
                    </td>
                    <td
                      className={`py-2 px-3 font-mono tabular-nums text-right font-bold ${
                        pos.pnl >= 0 ? "text-[#0ECB81]" : "text-[#F6465D]"
                      }`}
                    >
                      {pos.pnl >= 0 ? "+" : ""}
                      ${pos.pnl.toFixed(2)}
                    </td>
                    <td
                      className={`py-2 px-3 font-mono tabular-nums text-right font-medium ${
                        pos.pnlPct >= 0 ? "text-[#0ECB81]" : "text-[#F6465D]"
                      }`}
                    >
                      {pos.pnlPct >= 0 ? "+" : ""}
                      {pos.pnlPct.toFixed(2)}%
                    </td>
                    <td className="py-2 px-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setEditingRiskPos(pos)}
                          className="px-1.5 py-0.5 text-xs font-sans font-medium rounded-none bg-[#1C1C1F] hover:bg-[#222226] text-[#A1A1AA] hover:text-[#FFFFFF] border border-[#222226] transition-colors cursor-pointer"
                          title="Modify Stop Loss & Take Profit"
                        >
                          TP/SL
                        </button>
                        <button
                          onClick={() => handleClose(pos.id)}
                          disabled={closingId === pos.id}
                          className="px-2 py-0.5 text-xs font-sans font-medium rounded-none bg-[#F6465D]/15 hover:bg-[#F6465D] text-[#F6465D] hover:text-white border border-[#F6465D]/30 transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {closingId === pos.id ? "CLOSING..." : "CLOSE"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* DOCK TAB 2: TRADE HISTORY */}
      {activeTab === "history" && (
        <div className="overflow-x-auto flex-1">
          {closedPositions.length === 0 ? (
            <div className="h-32 flex flex-col items-center justify-center gap-1 text-[#71717A] text-xs">
              <span>No trade history.</span>
              <span className="text-[11px] text-[#52525B]">Closed positions and realized PnL will appear here.</span>
            </div>
          ) : (
            <table className="w-full text-left text-xs font-sans border-collapse">
              <thead>
                <tr className="border-b border-[#222226] text-[#71717A] text-[11px] uppercase tracking-wider">
                  <th className="py-2 px-3 font-medium">Side</th>
                  <th className="py-2 px-3 font-medium">Symbol</th>
                  <th className="py-2 px-3 font-medium">Lots</th>
                  <th className="py-2 px-3 font-medium text-right">Entry</th>
                  <th className="py-2 px-3 font-medium text-right">Exit Price</th>
                  <th className="py-2 px-3 font-medium text-right">SL</th>
                  <th className="py-2 px-3 font-medium text-right">TP</th>
                  <th className="py-2 px-3 font-medium text-right">Realized PnL</th>
                  <th className="py-2 px-3 font-medium text-center">Trigger</th>
                  <th className="py-2 px-3 font-medium text-right">Closed At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222226]">
                {closedPositions.map((pos) => {
                  const pnl = pos.realizedPnl ?? 0;
                  return (
                    <tr key={pos.id} className="hover:bg-[#1C1C1F] transition-colors">
                      <td className="py-2 px-3">
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-bold uppercase rounded-none ${
                            pos.side === "buy"
                              ? "bg-[#0ECB81]/15 text-[#0ECB81] border border-[#0ECB81]/30"
                              : "bg-[#F6465D]/15 text-[#F6465D] border border-[#F6465D]/30"
                          }`}
                        >
                          {pos.side}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-medium text-[#F4F4F5] font-sans">
                        {pos.symbol}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-[#F4F4F5]">
                        {pos.lots.toFixed(2)}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-[#A1A1AA]">
                        ${pos.entryPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-[#F4F4F5] font-semibold">
                        ${(pos.closePrice || pos.currentPrice).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-xs text-[#71717A]">
                        {pos.stopLoss ? `$${pos.stopLoss.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-xs text-[#71717A]">
                        {pos.takeProfit ? `$${pos.takeProfit.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                      </td>
                      <td
                        className={`py-2 px-3 font-mono tabular-nums text-right font-bold ${
                          pnl >= 0 ? "text-[#0ECB81]" : "text-[#F6465D]"
                        }`}
                      >
                        {pnl >= 0 ? "+" : ""}
                        ${pnl.toFixed(2)}
                      </td>
                      <td className="py-2 px-3 text-center">
                        {pos.closedReason === "sl" || pos.closedReason === "sl_hit" ? (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded-none bg-[#F6465D]/15 text-[#F6465D] border border-[#F6465D]/30">
                            SL Hit
                          </span>
                        ) : pos.closedReason === "tp" || pos.closedReason === "tp_hit" ? (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded-none bg-[#0ECB81]/15 text-[#0ECB81] border border-[#0ECB81]/30">
                            TP Hit
                          </span>
                        ) : pos.closedReason === "stop_out" ? (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded-none bg-[#F6465D]/20 text-[#F6465D] border border-[#F6465D]/50">
                            Stop-Out
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 text-[10px] font-medium uppercase rounded-none bg-[#1C1C1F] text-[#71717A] border border-[#222226]">
                            Manual
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-[11px] text-[#71717A]">
                        {pos.closedAt ? new Date(pos.closedAt).toLocaleTimeString() : "Recent"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* DOCK TAB 3: ORDERS AUDIT */}
      {activeTab === "orders" && (
        <div className="overflow-x-auto flex-1">
          {orders.length === 0 ? (
            <div className="h-32 flex flex-col items-center justify-center gap-1 text-[#71717A] text-xs">
              <span>No orders recorded in this session.</span>
            </div>
          ) : (
            <table className="w-full text-left text-xs font-sans border-collapse">
              <thead>
                <tr className="border-b border-[#222226] text-[#71717A] text-[11px] uppercase tracking-wider">
                  <th className="py-2 px-3 font-medium">Side</th>
                  <th className="py-2 px-3 font-medium">Symbol</th>
                  <th className="py-2 px-3 font-medium">Type</th>
                  <th className="py-2 px-3 font-medium">Volume</th>
                  <th className="py-2 px-3 font-medium text-right">Req / Fill Price</th>
                  <th className="py-2 px-3 font-medium text-right">SL / TP</th>
                  <th className="py-2 px-3 font-medium text-right">Margin</th>
                  <th className="py-2 px-3 font-medium text-right">Status</th>
                  <th className="py-2 px-3 font-medium text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222226]">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-[#1C1C1F] transition-colors">
                    <td className="py-2 px-3">
                      <span
                        className={`px-1.5 py-0.5 rounded-none text-[10px] font-sans font-bold uppercase ${
                          o.side === "buy"
                            ? "bg-[#0ECB81]/15 text-[#0ECB81] border border-[#0ECB81]/30"
                            : "bg-[#F6465D]/15 text-[#F6465D] border border-[#F6465D]/30"
                        }`}
                      >
                        {o.side}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-medium text-[#F4F4F5] font-sans">
                      {o.symbol}
                    </td>
                    <td className="py-2 px-3 text-[#71717A] font-sans uppercase text-[11px]">
                      {o.orderType}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-[#F4F4F5]">
                      {o.lots.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-[#F4F4F5] font-medium">
                      {o.fillPrice
                        ? `$${o.fillPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}`
                        : o.requestedPrice
                        ? `Limit $${o.requestedPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}`
                        : "At Market"}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-[11px] text-[#71717A]">
                      {o.stopLoss || o.takeProfit ? (
                        <span>
                          {o.stopLoss ? `SL: $${o.stopLoss.toFixed(2)}` : ""}
                          {o.stopLoss && o.takeProfit ? " · " : ""}
                          {o.takeProfit ? `TP: $${o.takeProfit.toFixed(2)}` : ""}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-[#71717A]">
                      ${o.marginUsed.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {o.status === "pending" && (
                        <span className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-none bg-[#FCD535]/15 border border-[#FCD535]/30 text-[#FCD535] text-[11px] font-sans font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#FCD535] animate-pulse" />
                          PENDING
                        </span>
                      )}
                      {o.status === "filled" && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-none bg-[#0ECB81]/15 border border-[#0ECB81]/30 text-[#0ECB81] text-[11px] font-sans font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          FILLED
                        </span>
                      )}
                      {o.status === "cancelled" && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-none bg-[#1C1C1F] border border-[#222226] text-[#71717A] text-[11px] font-sans font-medium">
                          CANCELLED
                        </span>
                      )}
                      {o.status === "rejected" && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-none bg-[#F6465D]/15 border border-[#F6465D]/30 text-[#F6465D] text-[11px] font-sans font-medium" title={o.errorMessage}>
                          <XCircle className="w-3 h-3" />
                          REJECTED
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-center">
                      {o.status === "pending" && o.serverId ? (
                        <button
                          onClick={() => handleCancelOrder(o.serverId!)}
                          disabled={cancellingOrderId === o.serverId}
                          className="px-2 py-0.5 text-[11px] font-sans font-medium rounded-none bg-[#1C1C1F] hover:bg-[#F6465D] text-[#A1A1AA] hover:text-white border border-[#222226] transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {cancellingOrderId === o.serverId ? "CANCELLING..." : "CANCEL"}
                        </button>
                      ) : (
                        <span className="text-[#52525B]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Inline Risk Management Modal */}
      {editingRiskPos && (
        <RiskEditModal
          position={editingRiskPos}
          onClose={() => setEditingRiskPos(null)}
        />
      )}
    </div>
  );
}

export default function TerminalPage() {
  const { user } = useUser();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const activeSymbol = useMarketStore((s) => s.activeSymbol);
  const wsStatus = useMarketStore((s) => s.wsStatus);
  const wsLatency = useMarketStore((s) => s.wsLatency);
  const syncAccount = useMarketStore((s) => s.syncAccount);
  const setOpenPositions = useMarketStore((s) => s.setOpenPositions);
  const setClosedPositions = useMarketStore((s) => s.setClosedPositions);
  const setOrdersHistory = useMarketStore((s) => s.setOrdersHistory);
  const health = useBackendHealth();

  const [timeframe, setTimeframe] = React.useState<"1m" | "5m" | "15m" | "1h" | "4h" | "1D">("1m");

  // Initialize live WebSocket stream
  useMarketStream();

  // Initial account, positions, and orders hydration
  React.useEffect(() => {
    let isMounted = true;
    async function loadData() {
      if (!isLoaded) return;

      try {
        const token = await getToken();
        const headers: Record<string, string> = {};
        if (token) {
          headers["Authorization"] = `Bearer ${token}`;
        }

        // 1. Account sync
        try {
          const acctRes = await fetch(`${API_BASE_URL}/api/v1/orders/account`, { headers });
          if (acctRes.ok) {
            const acct = await acctRes.json();
            if (isMounted) {
              syncAccount({
                balance: acct.balance,
                equity: acct.equity,
                usedMargin: acct.used_margin,
                freeMargin: acct.free_margin,
                leverage: acct.leverage,
              });
            }
          } else {
            console.error(
              `[Terminal] GET ${API_BASE_URL}/api/v1/orders/account failed (${acctRes.status}):`,
              await acctRes.text().catch(() => "")
            );
          }
        } catch (acctErr) {
          console.error(`[Terminal] Network error fetching ${API_BASE_URL}/api/v1/orders/account:`, acctErr);
        }

        // 2. Open positions sync
        try {
          const posRes = await fetch(`${API_BASE_URL}/api/v1/positions`, { headers });
          if (posRes.ok) {
            const posData: PositionItem[] = await posRes.json();
            if (isMounted) {
              setOpenPositions(posData);
            }
          } else {
            console.error(
              `[Terminal] GET ${API_BASE_URL}/api/v1/positions failed (${posRes.status}):`,
              await posRes.text().catch(() => "")
            );
          }
        } catch (posErr) {
          console.error(`[Terminal] Network error fetching ${API_BASE_URL}/api/v1/positions:`, posErr);
        }

        // 3. Closed history sync
        try {
          const histRes = await fetch(`${API_BASE_URL}/api/v1/positions/history`, { headers });
          if (histRes.ok) {
            const histData: PositionItem[] = await histRes.json();
            if (isMounted) {
              setClosedPositions(histData);
            }
          } else {
            console.error(
              `[Terminal] GET ${API_BASE_URL}/api/v1/positions/history failed (${histRes.status}):`,
              await histRes.text().catch(() => "")
            );
          }
        } catch (histErr) {
          console.error(`[Terminal] Network error fetching ${API_BASE_URL}/api/v1/positions/history:`, histErr);
        }

        // 4. Orders audit & pending limit orders sync
        try {
          const ordRes = await fetch(`${API_BASE_URL}/api/v1/orders/history`, { headers });
          if (ordRes.ok) {
            const ordData = await ordRes.json();
            if (isMounted) {
              setOrdersHistory(ordData);
            }
          } else {
            console.error(
              `[Terminal] GET ${API_BASE_URL}/api/v1/orders/history failed (${ordRes.status}):`,
              await ordRes.text().catch(() => "")
            );
          }
        } catch (ordErr) {
          console.error(`[Terminal] Network error fetching ${API_BASE_URL}/api/v1/orders/history:`, ordErr);
        }
      } catch (err) {
        console.error("[Terminal] Initial state hydration error:", err);
      }
    }

    loadData();
    return () => {
      isMounted = false;
    };
  }, [isLoaded, isSignedIn, getToken, syncAccount, setOpenPositions, setClosedPositions, setOrdersHistory]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0B0C] text-[#F4F4F5] overflow-hidden select-none font-sans">
      <React.Suspense fallback={null}>
        <SymbolParamWatcher />
      </React.Suspense>
      {/* ── Institutional Header Bar (h-12) ── */}
      <header className="h-12 border-b border-[#222226] bg-[#121214] px-4 flex items-center justify-between shrink-0 z-30">
        <div className="flex items-center gap-6 h-full">
          {/* Logo Mark */}
          <Link href="/" className="flex items-center gap-2 font-bold text-sm tracking-wider text-[#FFFFFF]">
            <div className="w-2.5 h-2.5 bg-[#FCD535] rounded-none shrink-0" />
            <span className="font-serif font-bold text-base tracking-tight text-[#FFFFFF]">ZYNTRA</span>
            <span className="text-[10px] text-[#71717A] font-mono px-1 py-0.5 bg-[#1C1C1F] border border-[#222226] rounded-none">
              PRO
            </span>
          </Link>

          {/* Navigation Links with Active Bottom Underline */}
          <nav className="flex items-center gap-1 h-full">
            <Link
              href="/"
              className="h-12 flex items-center px-3.5 text-xs font-medium text-[#71717A] hover:text-[#F4F4F5] border-b-2 border-transparent hover:border-[#222226] transition-colors"
            >
              Markets
            </Link>
            <Link
              href="/terminal"
              className="h-12 flex items-center px-3.5 text-xs font-semibold text-[#FFFFFF] border-b-2 border-[#FCD535] transition-colors"
            >
              Terminal
            </Link>
            <Link
              href="/portfolio"
              className="h-12 flex items-center px-3.5 text-xs font-medium text-[#71717A] hover:text-[#F4F4F5] border-b-2 border-transparent hover:border-[#222226] transition-colors"
            >
              Portfolio
            </Link>
          </nav>
        </div>

        {/* Right Header Controls */}
        <div className="flex items-center gap-3">
          <StreamStatusPill />

          {/* User Session */}
          <div className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-[#1C1C1F] border border-[#222226] text-xs">
            <ShieldCheck className="w-3.5 h-3.5 text-[#FCD535]" />
            <span className="text-[#71717A] font-sans">Trader:</span>
            <span className="font-medium text-[#F4F4F5] font-sans">
              {user?.firstName ?? user?.emailAddresses?.[0]?.emailAddress?.split("@")[0] ?? "Demo"}
            </span>
          </div>

          <ThemeToggle />
          <UserButton />
        </div>
      </header>

      {/* ── Main Workspace Grid (Zero-Gap Institutional Split) ── */}
      <div className="flex-1 grid grid-cols-12 gap-0 overflow-hidden bg-[#0B0B0C]">
        {/* Column 1: Market Watch Sidebar (3 cols) */}
        <aside className="col-span-3 border-r border-[#222226] bg-[#121214] flex flex-col overflow-hidden">
          <div className="h-10 px-4 border-b border-[#222226] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-[#FCD535]" />
              <span className="font-serif font-bold text-xs uppercase tracking-wider text-[#FFFFFF]">
                Watchlist
              </span>
            </div>
            <span className="text-[10px] font-sans font-medium px-1.5 py-0.5 rounded-none bg-[#1C1C1F] text-[#71717A] border border-[#222226]">
              {ACTIVE_SYMBOLS.length} Pairs
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#222226]">
            {ACTIVE_SYMBOLS.map((sym) => (
              <MarketWatchItem key={sym} symbol={sym} />
            ))}
          </div>

          <div className="p-3 border-t border-[#222226] bg-[#0B0B0C] flex flex-col gap-1 shrink-0">
            <div className="flex items-center gap-1.5 text-[#0ECB81] text-xs font-medium font-sans">
              <Activity className="w-3.5 h-3.5" />
              <span>Zero Slippage Matching</span>
            </div>
            <p className="text-[11px] text-[#71717A] font-sans">
              Orders match top-of-book Binance WebSocket klines.
            </p>
          </div>
        </aside>

        {/* Column 2: Candlestick Viewport & Multi-Tab Dock (6 cols) */}
        <main className="col-span-6 border-r border-[#222226] bg-[#121214] flex flex-col overflow-y-auto">
          <div className="p-4 border-b border-[#222226] shrink-0">
            <TerminalHeaderTicker />
          </div>

          {/* Timeframe Bar */}
          <div className="h-9 px-4 border-b border-[#222226] flex items-center justify-between shrink-0 bg-[#0B0B0C]">
            <div className="flex items-center gap-0.5">
              {(["1m", "5m", "15m", "1h", "4h", "1D"] as const).map((tf) => (
                <button
                  key={tf}
                  onClick={() => setTimeframe(tf)}
                  className={`px-2.5 py-1 text-xs font-sans font-medium transition-colors cursor-pointer ${
                    timeframe === tf
                      ? "bg-[#1C1C1F] text-[#FFFFFF] border-b-2 border-[#FCD535] font-semibold"
                      : "text-[#71717A] hover:text-[#A1A1AA] border-b-2 border-transparent"
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>

            <div
              className={`flex items-center gap-1.5 text-xs font-sans font-medium ${
                activeSymbol === "BTCUSD" || activeSymbol === "ETHUSD"
                  ? "text-[#0ECB81]"
                  : "text-[#FCD535]"
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>
                {activeSymbol === "BTCUSD" || activeSymbol === "ETHUSD"
                  ? `Binance L2 Candlesticks (${timeframe})`
                  : `Simulated Candlesticks (${timeframe})`}
              </span>
            </div>
          </div>

          {/* Chart Canvas */}
          <div className="h-[520px] w-full bg-[#0B0B0C] relative shrink-0">
            <CandleChart symbol={activeSymbol} timeframe={timeframe} height={520} />
          </div>

          {/* Bottom Multi-Tab Dock (Positions, History, Orders) */}
          <div className="min-h-[260px] border-t border-[#222226] p-3 bg-[#121214] shrink-0 flex flex-col">
            <TerminalBottomDock />
          </div>
        </main>

        {/* Column 3: Order Execution Ticket (3 cols) */}
        <aside className="col-span-3 bg-[#121214] flex flex-col overflow-y-auto p-4 shrink-0">
          <OrderTicket />
        </aside>
      </div>

      {/* ── Bottom Docked Status Bar (h-7, 28px) ── */}
      <footer className="h-7 border-t border-[#222226] bg-[#0B0B0C] px-3 flex items-center justify-between text-[11px] text-[#71717A] font-sans shrink-0">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                health.apiStatus === "online"
                  ? "bg-[#0ECB81]"
                  : health.apiStatus === "degraded" || health.apiStatus === "checking"
                  ? "bg-[#FCD535]"
                  : "bg-[#F6465D]"
              }`}
            />
            <span>
              FastAPI:{" "}
              {health.apiStatus === "online"
                ? "Online"
                : health.apiStatus === "degraded"
                ? "Degraded"
                : health.apiStatus === "checking"
                ? "Checking..."
                : "Offline"}
            </span>
          </div>
          <div className="h-3 w-px bg-[#222226]" />
          <div className="flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                wsStatus === "connected"
                  ? "bg-[#0ECB81]"
                  : wsStatus === "connecting"
                  ? "bg-[#FCD535]"
                  : "bg-[#F6465D]"
              }`}
            />
            <span>
              Market WS:{" "}
              {wsStatus === "connected"
                ? "Live"
                : wsStatus === "connecting"
                ? "Connecting..."
                : "Offline"}
            </span>
            {wsStatus === "connected" && wsLatency !== null && (
              <span className="font-mono tabular-nums text-[#A1A1AA]">
                ({wsLatency}ms)
              </span>
            )}
          </div>
          <div className="h-3 w-px bg-[#222226]" />
          <div className="flex items-center gap-1.5" title={health.dbDetail}>
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                health.dbStatus === "connected"
                  ? "bg-[#0ECB81]"
                  : health.dbStatus === "mock" || health.dbStatus === "checking"
                  ? "bg-[#FCD535]"
                  : "bg-[#F6465D]"
              }`}
            />
            <span>
              {health.dbStatus === "connected"
                ? "PostgreSQL: Connected"
                : health.dbStatus === "mock"
                ? "Database: In-Memory Mock"
                : health.dbStatus === "checking"
                ? "Database: Checking..."
                : health.dbStatus === "degraded"
                ? "PostgreSQL: Degraded"
                : "PostgreSQL: Unreachable"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <span>Institutional Paper Trading Core · 1:500 Leverage</span>
        </div>
      </footer>
    </div>
  );
}
