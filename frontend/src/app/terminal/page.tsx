"use client";

/**
 * Zyntra Trading Desk — Institutional Multi-Asset Paper Terminal.
 *
 * Uses the unified Zyntra dark design tokens (#09090B canvas, #111113 panels,
 * #18181B hover, #222226 1px hairlines, #FCD535 gold, #0ECB81 buy, #F6465D sell,
 * Plus Jakarta Sans UI + JetBrains Mono tabular-nums figures).
 */
import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { SignOutButton, UserButton, useAuth } from "@clerk/nextjs";
import { useMarketStream } from "@/hooks/use-market-stream";
import { useBackendHealth } from "@/hooks/use-backend-health";
import { useMarketStore, PositionItem } from "@/store/market-store";
import { API_BASE_URL } from "@/lib/api";
import type { ChartDataSource, Timeframe } from "@/components/candle-chart";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { motion } from "motion/react";

const CandleChart = dynamic(() => import("@/components/candle-chart"), {
  ssr: false,
  loading: () => (
    <div className="h-full min-h-[380px] w-full bg-[#09090B] flex items-center justify-center">
      <span className="font-mono text-xs uppercase tracking-wider text-[#71717A]">
        Initializing Chart...
      </span>
    </div>
  ),
});

const ACTIVE_SYMBOLS = ["BTCUSD", "ETHUSD", "XAUUSD", "EURUSD", "US500"] as const;

const SYMBOL_META: Record<
  string,
  { label: string; name: string; digits: number; sourceLabel: string }
> = {
  BTCUSD: { label: "BTC/USD", name: "Bitcoin Spot", digits: 2, sourceLabel: "Binance" },
  ETHUSD: { label: "ETH/USD", name: "Ethereum Spot", digits: 2, sourceLabel: "Binance" },
  XAUUSD: { label: "XAU/USD", name: "Gold Spot", digits: 2, sourceLabel: "Simulated" },
  EURUSD: { label: "EUR/USD", name: "Euro / US Dollar", digits: 5, sourceLabel: "Simulated" },
  US500: { label: "US500", name: "S&P 500 Index", digits: 2, sourceLabel: "Simulated" },
};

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

function formatPrice(value: number, symbol: string): string {
  const digits = SYMBOL_META[symbol.toUpperCase()]?.digits ?? 2;
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function SymbolParamWatcher() {
  const searchParams = useSearchParams();
  const setActiveSymbol = useMarketStore((s) => s.setActiveSymbol);

  React.useEffect(() => {
    const raw = (searchParams.get("symbol") || "BTCUSD").toUpperCase();
    const valid = (ACTIVE_SYMBOLS as readonly string[]).includes(raw) ? raw : "BTCUSD";
    setActiveSymbol(valid);
  }, [searchParams, setActiveSymbol]);

  return null;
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
    position.stopLoss !== undefined && position.stopLoss !== null
      ? String(position.stopLoss)
      : ""
  );
  const [takeProfit, setTakeProfit] = React.useState<string>(
    position.takeProfit !== undefined && position.takeProfit !== null
      ? String(position.takeProfit)
      : ""
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const slNum = stopLoss.trim() !== "" ? parseFloat(stopLoss) : null;
  const tpNum = takeProfit.trim() !== "" ? parseFloat(takeProfit) : null;
  const mult = getMultiplier(position.symbol);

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
          ? `Stop Loss must be below entry ($${formatPrice(position.entryPrice, position.symbol)})`
          : `Stop Loss must be above entry ($${formatPrice(position.entryPrice, position.symbol)})`
      );
      return;
    }
    if (tpInvalid) {
      setError(
        position.side === "buy"
          ? `Take Profit must be above entry ($${formatPrice(position.entryPrice, position.symbol)})`
          : `Take Profit must be below entry ($${formatPrice(position.entryPrice, position.symbol)})`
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
          stopLoss:
            updated.stop_loss !== null && updated.stop_loss !== undefined
              ? updated.stop_loss
              : undefined,
          takeProfit:
            updated.take_profit !== null && updated.take_profit !== undefined
              ? updated.take_profit
              : undefined,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090B]/80 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-xl border border-[#222226] bg-[#111113] p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#222226]">
          <div>
            <h3 className="text-sm font-semibold text-white tracking-tight">
              Modify Risk Parameters
            </h3>
            <p className="font-mono text-[11px] text-[#71717A] tabular-nums">
              #{position.orderId || position.id} · {position.symbol} ·{" "}
              <span className={position.side === "buy" ? "text-[#0ECB81]" : "text-[#F6465D]"}>
                {position.side.toUpperCase()} {position.lots.toFixed(2)}
              </span>{" "}
              @ ${formatPrice(position.entryPrice, position.symbol)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#71717A] hover:text-white transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-[#F6465D]/30 bg-[#F6465D]/10 px-3 py-2 text-xs text-[#F6465D] flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="modal-sl" className="font-medium text-[#A1A1AA]">
              Stop Loss
            </label>
            {stopLoss && (
              <button
                type="button"
                onClick={() => setStopLoss("")}
                className="font-mono text-[11px] text-[#71717A] hover:text-[#F6465D] cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <input
            id="modal-sl"
            type="number"
            step="0.10"
            value={stopLoss}
            onChange={(e) => setStopLoss(e.target.value)}
            placeholder={
              position.side === "buy"
                ? `< ${formatPrice(position.entryPrice, position.symbol)}`
                : `> ${formatPrice(position.entryPrice, position.symbol)}`
            }
            className={`h-9 w-full rounded-lg bg-[#09090B] border ${
              slInvalid ? "border-[#F6465D]" : "border-[#222226] focus:border-[#FCD535]"
            } px-3 text-sm text-[#F4F4F5] font-mono tabular-nums focus:outline-none transition-colors`}
          />
          <div className="flex justify-between text-[11px] text-[#71717A]">
            <span>{position.side === "buy" ? "Below entry price" : "Above entry price"}</span>
            {slNum !== null && !isNaN(slNum) && (
              <span className={`font-mono tabular-nums ${slInvalid ? "text-[#F6465D]" : "text-[#A1A1AA]"}`}>
                {slInvalid
                  ? "Invalid trigger"
                  : `Est. -$${Math.abs(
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

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="modal-tp" className="font-medium text-[#A1A1AA]">
              Take Profit
            </label>
            {takeProfit && (
              <button
                type="button"
                onClick={() => setTakeProfit("")}
                className="font-mono text-[11px] text-[#71717A] hover:text-[#0ECB81] cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <input
            id="modal-tp"
            type="number"
            step="0.10"
            value={takeProfit}
            onChange={(e) => setTakeProfit(e.target.value)}
            placeholder={
              position.side === "buy"
                ? `> ${formatPrice(position.entryPrice, position.symbol)}`
                : `< ${formatPrice(position.entryPrice, position.symbol)}`
            }
            className={`h-9 w-full rounded-lg bg-[#09090B] border ${
              tpInvalid ? "border-[#F6465D]" : "border-[#222226] focus:border-[#FCD535]"
            } px-3 text-sm text-[#F4F4F5] font-mono tabular-nums focus:outline-none transition-colors`}
          />
          <div className="flex justify-between text-[11px] text-[#71717A]">
            <span>{position.side === "buy" ? "Above entry price" : "Below entry price"}</span>
            {tpNum !== null && !isNaN(tpNum) && (
              <span className={`font-mono tabular-nums ${tpInvalid ? "text-[#F6465D]" : "text-[#A1A1AA]"}`}>
                {tpInvalid
                  ? "Invalid trigger"
                  : `Est. +$${Math.abs(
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

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#222226]">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.12 }}
            onClick={onClose}
            className="rounded-lg border border-[#222226] bg-[#18181B] px-3.5 py-2 text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
          >
            Cancel
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.12 }}
            disabled={saving || slInvalid || tpInvalid}
            onClick={handleSave}
            className="rounded-lg bg-[#FCD535] hover:bg-[#E5BE2B] px-4 py-2 text-xs font-semibold text-[#09090B] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {saving ? "Saving..." : "Save Risk"}
          </motion.button>
        </div>
      </div>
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

  const numericLots = parseFloat(lots) || 0;
  const fallbackMid = activeSymbol === "BTCUSD" ? 69420.5 : 2510.5;
  const currentPrice = tick ? tick.mid : fallbackMid;

  const mult = getMultiplier(activeSymbol);
  const effectivePrice =
    orderType === "limit" && parseFloat(limitPrice) > 0
      ? parseFloat(limitPrice)
      : tick
      ? selectedSide === "buy"
        ? tick.ask
        : tick.bid
      : currentPrice;
  const estimatedMargin = (numericLots * effectivePrice * mult) / account.leverage;

  const slNum = enableSL && stopLoss.trim() !== "" ? parseFloat(stopLoss) : undefined;
  const tpNum = enableTP && takeProfit.trim() !== "" ? parseFloat(takeProfit) : undefined;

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

  const handlePercentagePreset = (pct: number) => {
    if (effectivePrice <= 0 || account.freeMargin <= 0) return;
    const rawLots =
      (account.freeMargin * account.leverage * pct) / (effectivePrice * mult);
    const clamped = Math.min(100, Math.max(0.01, Math.floor(rawLots * 100) / 100));
    setLots(clamped.toFixed(2));
  };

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
            ? `Stop Loss for BUY must be below $${formatPrice(effectivePrice, activeSymbol)}.`
            : `Stop Loss for SELL must be above $${formatPrice(effectivePrice, activeSymbol)}.`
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
            ? `Take Profit for BUY must be above $${formatPrice(effectivePrice, activeSymbol)}.`
            : `Take Profit for SELL must be below $${formatPrice(effectivePrice, activeSymbol)}.`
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
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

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
        rejectOptimisticOrder(clientOrderId, message);
        setErrorMsg(message);
      } else {
        const serverData = await res.json();
        confirmOrderFill(clientOrderId, serverData);
        if ((serverData.status || "").toLowerCase() === "pending") {
          const reqPx = Number(serverData.requested_price ?? requestedPriceNum ?? 0);
          setSuccessNotice(
            `Limit #${serverData.id} resting: ${selectedSide.toUpperCase()} ${numericLots.toFixed(2)} ${activeSymbol} @ $${formatPrice(reqPx, activeSymbol)}`
          );
        } else {
          const fillPx = Number(serverData.fill_price ?? 0);
          setSuccessNotice(
            `Filled ${selectedSide.toUpperCase()} ${numericLots.toFixed(2)} ${activeSymbol} @ $${formatPrice(fillPx, activeSymbol)}`
          );
        }

        try {
          const [acctRes, posRes] = await Promise.all([
            fetch(`${API_BASE_URL}/api/v1/orders/account`, { headers }),
            fetch(`${API_BASE_URL}/api/v1/positions`, { headers }),
          ]);
          if (acctRes.ok) useMarketStore.getState().syncAccount(await acctRes.json());
          if (posRes.ok) useMarketStore.getState().setOpenPositions(await posRes.json());
        } catch (syncErr) {
          console.error("[OrderTicket] Post-order sync error:", syncErr);
        }
      }
    } catch (err: unknown) {
      const message =
        err instanceof DOMException && err.name === "AbortError"
          ? "Order execution timed out (5s)."
          : err instanceof Error
          ? err.message
          : "Network error executing order.";
      rejectOptimisticOrder(clientOrderId, message);
      setErrorMsg(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-full justify-between gap-4">
      <div className="flex flex-col gap-4">
        {/* Order Type Tabs + Leverage Indicator */}
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center rounded-lg bg-[#09090B] border border-[#222226] p-0.5">
            {(["market", "limit"] as const).map((type) => (
              <motion.button
                key={type}
                type="button"
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.12 }}
                onClick={() => setOrderType(type)}
                className={`relative px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                  orderType === type
                    ? "text-white"
                    : "text-[#71717A] hover:text-[#A1A1AA]"
                }`}
              >
                {orderType === type && (
                  <motion.span
                    layoutId="order-type-pill"
                    transition={{ type: "spring", stiffness: 500, damping: 38 }}
                    className="absolute inset-0 rounded-md bg-[#18181B]"
                  />
                )}
                <span className="relative z-10">{type}</span>
              </motion.button>
            ))}
          </div>
          <span className="font-mono text-[11px] text-[#71717A] tabular-nums">
            1:{account.leverage}
          </span>
        </div>

        {/* Buy / Sell Segmented Toggle */}
        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#09090B] border border-[#222226] p-1">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.12 }}
            onClick={() => setSelectedSide("sell")}
            className={`relative flex flex-col items-start px-3 py-2 rounded-md transition-colors cursor-pointer ${
              selectedSide === "sell"
                ? "text-[#F6465D]"
                : "text-[#A1A1AA] hover:text-white"
            }`}
          >
            {selectedSide === "sell" && (
              <motion.span
                layoutId="order-side-pill"
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
                className="absolute inset-0 rounded-md border border-[#F6465D]/60 bg-[#18181B]"
              />
            )}
            <span className="relative z-10 text-[10px] font-mono uppercase tracking-wider text-[#71717A]">
              Sell · Bid
            </span>
            <span className="relative z-10 font-mono text-sm font-semibold tabular-nums mt-0.5">
              {tick ? `$${formatPrice(tick.bid, activeSymbol)}` : "—"}
            </span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.12 }}
            onClick={() => setSelectedSide("buy")}
            className={`relative flex flex-col items-start px-3 py-2 rounded-md transition-colors cursor-pointer ${
              selectedSide === "buy"
                ? "text-[#0ECB81]"
                : "text-[#A1A1AA] hover:text-white"
            }`}
          >
            {selectedSide === "buy" && (
              <motion.span
                layoutId="order-side-pill"
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
                className="absolute inset-0 rounded-md border border-[#0ECB81]/60 bg-[#18181B]"
              />
            )}
            <span className="relative z-10 text-[10px] font-mono uppercase tracking-wider text-[#71717A]">
              Buy · Ask
            </span>
            <span className="relative z-10 font-mono text-sm font-semibold tabular-nums mt-0.5">
              {tick ? `$${formatPrice(tick.ask, activeSymbol)}` : "—"}
            </span>
          </motion.button>
        </div>

        {/* Notifications */}
        {errorMsg && (
          <div className="rounded-lg border border-[#F6465D]/30 bg-[#F6465D]/10 px-3 py-2 text-xs text-[#F6465D] flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span className="leading-snug">{errorMsg}</span>
          </div>
        )}
        {successNotice && (
          <div className="rounded-lg border border-[#0ECB81]/30 bg-[#0ECB81]/10 px-3 py-2 text-xs text-[#0ECB81] flex items-start gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span className="leading-snug font-mono tabular-nums">{successNotice}</span>
          </div>
        )}

        {/* Amount (Lots) + Percentage Pills */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="order-lots" className="text-[#A1A1AA] font-medium">
              Amount (Lots)
            </label>
            <span className="font-mono text-[11px] text-[#71717A] tabular-nums">
              Max 100.00
            </span>
          </div>
          <input
            id="order-lots"
            type="number"
            step="0.01"
            min="0.01"
            max="100"
            value={lots}
            onChange={(e) => setLots(e.target.value)}
            placeholder="0.10"
            className="h-9 w-full rounded-lg bg-[#09090B] border border-[#222226] focus:border-[#FCD535] px-3 text-sm text-[#F4F4F5] font-mono tabular-nums focus:outline-none transition-colors"
          />
          <div className="grid grid-cols-4 gap-1.5">
            {[
              { label: "10%", pct: 0.1 },
              { label: "25%", pct: 0.25 },
              { label: "50%", pct: 0.5 },
              { label: "Max", pct: 0.95 },
            ].map((item) => (
              <motion.button
                key={item.label}
                type="button"
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.12 }}
                onClick={() => handlePercentagePreset(item.pct)}
                className="py-1 rounded-md border border-[#222226] bg-[#09090B] hover:border-[#3F3F46] hover:bg-[#18181B] font-mono text-[11px] text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
              >
                {item.label}
              </motion.button>
            ))}
          </div>
        </div>

        {/* Limit Price Input */}
        {orderType === "limit" && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="limit-price" className="text-[#A1A1AA] font-medium">
                Limit Price
              </label>
              <span className="font-mono text-[11px] text-[#71717A] tabular-nums">
                Mkt ${formatPrice(currentPrice, activeSymbol)}
              </span>
            </div>
            <input
              id="limit-price"
              type="number"
              step="0.10"
              value={limitPrice}
              onChange={(e) => setLimitPrice(e.target.value)}
              placeholder={formatPrice(currentPrice, activeSymbol)}
              className="h-9 w-full rounded-lg bg-[#09090B] border border-[#222226] focus:border-[#FCD535] px-3 text-sm text-[#F4F4F5] font-mono tabular-nums focus:outline-none transition-colors"
            />
          </div>
        )}

        {/* Bracket Risk Controls (SL & TP) */}
        <div className="flex flex-col gap-2.5 pt-2 border-t border-[#222226]">
          {/* SL */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={enableSL}
                  onChange={(e) => {
                    setEnableSL(e.target.checked);
                    if (e.target.checked && !stopLoss) {
                      const defSL =
                        selectedSide === "buy"
                          ? effectivePrice * 0.99
                          : effectivePrice * 1.01;
                      setStopLoss(
                        defSL.toFixed(SYMBOL_META[activeSymbol]?.digits ?? 2)
                      );
                    }
                  }}
                  className="w-3.5 h-3.5 accent-[#F6465D] rounded-xs cursor-pointer"
                />
                <span className="font-medium text-[#A1A1AA]">Stop Loss</span>
              </label>
              {enableSL && slEstLoss !== null && (
                <span className="font-mono text-[11px] text-[#F6465D] tabular-nums">
                  -${Math.abs(slEstLoss).toFixed(2)}
                </span>
              )}
            </div>
            {enableSL && (
              <input
                type="number"
                step="0.10"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                placeholder={
                  selectedSide === "buy"
                    ? `< ${formatPrice(effectivePrice, activeSymbol)}`
                    : `> ${formatPrice(effectivePrice, activeSymbol)}`
                }
                className={`h-8 w-full rounded-lg bg-[#09090B] border ${
                  slInvalid ? "border-[#F6465D]" : "border-[#222226] focus:border-[#FCD535]"
                } px-3 text-xs text-[#F4F4F5] font-mono tabular-nums focus:outline-none transition-colors`}
              />
            )}
          </div>

          {/* TP */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={enableTP}
                  onChange={(e) => {
                    setEnableTP(e.target.checked);
                    if (e.target.checked && !takeProfit) {
                      const defTP =
                        selectedSide === "buy"
                          ? effectivePrice * 1.02
                          : effectivePrice * 0.98;
                      setTakeProfit(
                        defTP.toFixed(SYMBOL_META[activeSymbol]?.digits ?? 2)
                      );
                    }
                  }}
                  className="w-3.5 h-3.5 accent-[#0ECB81] rounded-xs cursor-pointer"
                />
                <span className="font-medium text-[#A1A1AA]">Take Profit</span>
              </label>
              {enableTP && tpEstProfit !== null && (
                <span className="font-mono text-[11px] text-[#0ECB81] tabular-nums">
                  +${tpEstProfit.toFixed(2)}
                </span>
              )}
            </div>
            {enableTP && (
              <input
                type="number"
                step="0.10"
                value={takeProfit}
                onChange={(e) => setTakeProfit(e.target.value)}
                placeholder={
                  selectedSide === "buy"
                    ? `> ${formatPrice(effectivePrice, activeSymbol)}`
                    : `< ${formatPrice(effectivePrice, activeSymbol)}`
                }
                className={`h-8 w-full rounded-lg bg-[#09090B] border ${
                  tpInvalid ? "border-[#F6465D]" : "border-[#222226] focus:border-[#FCD535]"
                } px-3 text-xs text-[#F4F4F5] font-mono tabular-nums focus:outline-none transition-colors`}
              />
            )}
          </div>
        </div>

        {/* Margin Summary + Submit CTA */}
        <div className="flex flex-col gap-3 pt-2 border-t border-[#222226]">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#71717A]">Margin Required</span>
            <span className="font-mono font-semibold text-[#F4F4F5] tabular-nums">
              ${estimatedMargin.toFixed(2)}
            </span>
          </div>

          <motion.button
            id="btn-execute-order"
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.12 }}
            disabled={submitting}
            onClick={handleExecute}
            className={`h-10 w-full rounded-lg text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50 ${
              selectedSide === "buy"
                ? "bg-[#0ECB81] hover:bg-[#0CA96C] text-[#09090B]"
                : "bg-[#F6465D] hover:bg-[#D8384E] text-white"
            }`}
          >
            {submitting
              ? "Submitting..."
              : `${selectedSide === "buy" ? "Buy" : "Sell"} ${numericLots.toFixed(2)} ${activeSymbol.replace("USD", "")}`}
          </motion.button>
        </div>
      </div>

      {/* Quiet Account Summary Ledger */}
      <div className="pt-3 border-t border-[#222226] flex flex-col gap-1.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[#71717A]">Demo Balance</span>
          <span className="font-mono text-[#F4F4F5] font-medium tabular-nums">
            ${account.balance.toLocaleString("en-US", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#71717A]">Free Margin</span>
          <span className="font-mono text-[#0ECB81] font-medium tabular-nums">
            ${account.freeMargin.toLocaleString("en-US", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#71717A]">Used Margin</span>
          <span className="font-mono text-[#A1A1AA] tabular-nums">
            ${account.usedMargin.toLocaleString("en-US", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </span>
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

  const [activeTab, setActiveTab] = React.useState<"positions" | "orders" | "history">(
    "positions"
  );
  const [closingId, setClosingId] = React.useState<number | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = React.useState<number | null>(null);
  const [statusMsg, setStatusMsg] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [editingRiskPos, setEditingRiskPos] = React.useState<PositionItem | null>(null);

  const pendingOrdersCount = React.useMemo(
    () => orders.filter((o) => o.status === "pending").length,
    [orders]
  );

  const livePositions = React.useMemo(() => {
    return openPositions.map((pos) => {
      const sym = pos.symbol.toUpperCase();
      const mult = getMultiplier(sym);
      const tick = ticks[sym];

      let liveExit = pos.entryPrice;
      if (tick) {
        liveExit = pos.side === "buy" ? tick.bid : tick.ask;
      }

      const pnl =
        pos.side === "buy"
          ? (liveExit - pos.entryPrice) * pos.lots * mult
          : (pos.entryPrice - liveExit) * pos.lots * mult;

      const pnlPct = pos.marginUsed > 0 ? (pnl / pos.marginUsed) * 100 : 0;

      return { ...pos, liveExit, pnl, pnlPct };
    });
  }, [openPositions, ticks]);

  const totalUnrealizedPnL = React.useMemo(
    () => livePositions.reduce((sum, p) => sum + p.pnl, 0),
    [livePositions]
  );
  const totalEquity = (account.balance || 0) + totalUnrealizedPnL;
  const marginLevel =
    account.usedMargin > 0 ? (totalEquity / account.usedMargin) * 100 : null;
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
        setStatusMsg({ type: "error", text: err.detail || `Close failed (${res.status})` });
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
          text: `Closed #${positionId} (${data.symbol}) @ $${formatPrice(data.close_price, data.symbol)} | PnL: ${data.realized_pnl >= 0 ? "+" : ""}$${data.realized_pnl.toFixed(2)}`,
        });

        try {
          const [acctRes, posRes, histRes] = await Promise.all([
            fetch(`${API_BASE_URL}/api/v1/orders/account`, { headers }),
            fetch(`${API_BASE_URL}/api/v1/positions`, { headers }),
            fetch(`${API_BASE_URL}/api/v1/positions/history`, { headers }),
          ]);
          if (acctRes.ok) useMarketStore.getState().syncAccount(await acctRes.json());
          if (posRes.ok) useMarketStore.getState().setOpenPositions(await posRes.json());
          if (histRes.ok) useMarketStore.getState().setClosedPositions(await histRes.json());
        } catch (syncErr) {
          console.error("[TerminalBottomDock] Post-close sync error:", syncErr);
        }
      }
    } catch (err: unknown) {
      setStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Error closing position",
      });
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
          text: `Cancelled limit order #${serverOrderId} (${data.symbol})`,
        });
      }
    } catch (err: unknown) {
      setStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Error cancelling order",
      });
    } finally {
      setCancellingOrderId(null);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Dock Header */}
      <div className="h-9 px-4 border-b border-[#222226] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-5 h-full text-xs">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.12 }}
            onClick={() => setActiveTab("positions")}
            className={`relative h-full flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === "positions"
                ? "text-white font-semibold"
                : "text-[#71717A] hover:text-[#F4F4F5]"
            }`}
          >
            <span>Positions</span>
            <span className="font-mono text-[11px] text-[#71717A] tabular-nums">
              {openPositions.length}
            </span>
            {activeTab === "positions" && (
              <motion.span
                layoutId="dock-tab-underline"
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
                className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#FCD535]"
              />
            )}
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.12 }}
            onClick={() => setActiveTab("orders")}
            className={`relative h-full flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === "orders"
                ? "text-white font-semibold"
                : "text-[#71717A] hover:text-[#F4F4F5]"
            }`}
          >
            <span>Open Orders</span>
            <span className="font-mono text-[11px] text-[#71717A] tabular-nums">
              {pendingOrdersCount > 0 ? pendingOrdersCount : orders.length}
            </span>
            {activeTab === "orders" && (
              <motion.span
                layoutId="dock-tab-underline"
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
                className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#FCD535]"
              />
            )}
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.12 }}
            onClick={() => setActiveTab("history")}
            className={`relative h-full flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === "history"
                ? "text-white font-semibold"
                : "text-[#71717A] hover:text-[#F4F4F5]"
            }`}
          >
            <span>History</span>
            <span className="font-mono text-[11px] text-[#71717A] tabular-nums">
              {closedPositions.length}
            </span>
            {activeTab === "history" && (
              <motion.span
                layoutId="dock-tab-underline"
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
                className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#FCD535]"
              />
            )}
          </motion.button>
        </div>

        {/* Live Account Telemetry */}
        <div className="flex items-center gap-4 text-[11px]">
          {marginLevel !== null && (
            <div className="hidden lg:flex items-center gap-1.5">
              <span className="text-[#71717A]">Margin Lvl</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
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
                <span className="font-mono text-[10px] text-[#F6465D] uppercase">
                  Stop-Out
                </span>
              )}
              {isMarginCall && (
                <span className="font-mono text-[10px] text-[#FCD535] uppercase">
                  Margin Call
                </span>
              )}
            </div>
          )}

          <div className="hidden sm:flex items-center gap-1.5">
            <span className="text-[#71717A]">Equity</span>
            <span className="font-mono font-medium text-[#F4F4F5] tabular-nums">
              ${totalEquity.toLocaleString("en-US", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[#71717A]">Unrealized PnL</span>
            <span
              className={`font-mono font-semibold tabular-nums ${
                totalUnrealizedPnL >= 0 ? "text-[#0ECB81]" : "text-[#F6465D]"
              }`}
            >
              {totalUnrealizedPnL >= 0 ? "+" : ""}${totalUnrealizedPnL.toFixed(2)}
            </span>
          </div>
        </div>
      </div>

      {/* Inline Push / Status Notifications */}
      {liveNotification && (
        <div
          className={`px-4 py-1.5 border-b border-[#222226] text-xs flex items-center justify-between shrink-0 ${
            liveNotification.kind === "sl" || liveNotification.kind === "stop_out"
              ? "bg-[#F6465D]/10 text-[#F6465D]"
              : liveNotification.kind === "tp"
              ? "bg-[#0ECB81]/10 text-[#0ECB81]"
              : "bg-[#FCD535]/10 text-[#FCD535]"
          }`}
        >
          <span className="font-mono text-[11px] tabular-nums">{liveNotification.text}</span>
          <button
            type="button"
            onClick={clearLiveNotification}
            className="font-mono text-[10px] uppercase text-[#A1A1AA] hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {statusMsg && (
        <div
          className={`px-4 py-1.5 border-b border-[#222226] text-xs flex items-center justify-between shrink-0 ${
            statusMsg.type === "success"
              ? "bg-[#0ECB81]/10 text-[#0ECB81]"
              : "bg-[#F6465D]/10 text-[#F6465D]"
          }`}
        >
          <span className="font-mono text-[11px] tabular-nums">{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="font-mono text-[10px] uppercase text-[#A1A1AA] hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: POSITIONS */}
      {activeTab === "positions" && (
        <div className="flex-1 overflow-auto">
          {livePositions.length === 0 ? (
            <div className="h-full min-h-[120px] flex items-center justify-center text-xs text-[#71717A]">
              No open positions
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-[#111113] border-b border-[#222226] font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                <tr>
                  <th className="py-2 px-4 font-medium">Pair</th>
                  <th className="py-2 px-3 font-medium">Side</th>
                  <th className="py-2 px-3 font-medium text-right">Size</th>
                  <th className="py-2 px-3 font-medium text-right">Entry</th>
                  <th className="py-2 px-3 font-medium text-right">Mark</th>
                  <th className="py-2 px-3 font-medium text-right">SL</th>
                  <th className="py-2 px-3 font-medium text-right">TP</th>
                  <th className="py-2 px-3 font-medium text-right">Margin</th>
                  <th className="py-2 px-3 font-medium text-right">PnL</th>
                  <th className="py-2 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222226]">
                {livePositions.map((pos) => (
                  <tr key={pos.id} className="hover:bg-[#18181B] transition-colors">
                    <td className="py-2.5 px-4 font-medium text-[#F4F4F5]">
                      {pos.symbol}{" "}
                      <span className="font-mono text-[10px] text-[#71717A] tabular-nums">
                        #{pos.orderId || pos.id}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`font-mono text-[11px] font-semibold uppercase ${
                          pos.side === "buy" ? "text-[#0ECB81]" : "text-[#F6465D]"
                        }`}
                      >
                        {pos.side}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#F4F4F5] tabular-nums">
                      {pos.lots.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#A1A1AA] tabular-nums">
                      ${formatPrice(pos.entryPrice, pos.symbol)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#F4F4F5] font-medium tabular-nums">
                      ${formatPrice(pos.liveExit, pos.symbol)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <button
                        type="button"
                        onClick={() => setEditingRiskPos(pos)}
                        className="hover:underline cursor-pointer"
                      >
                        <span className={pos.stopLoss ? "text-[#F6465D]" : "text-[#52525B]"}>
                          {pos.stopLoss ? `$${formatPrice(pos.stopLoss, pos.symbol)}` : "—"}
                        </span>
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <button
                        type="button"
                        onClick={() => setEditingRiskPos(pos)}
                        className="hover:underline cursor-pointer"
                      >
                        <span className={pos.takeProfit ? "text-[#0ECB81]" : "text-[#52525B]"}>
                          {pos.takeProfit ? `$${formatPrice(pos.takeProfit, pos.symbol)}` : "—"}
                        </span>
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#71717A] tabular-nums">
                      ${pos.marginUsed.toFixed(2)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums ${
                        pos.pnl >= 0 ? "text-[#0ECB81]" : "text-[#F6465D]"
                      }`}
                    >
                      {pos.pnl >= 0 ? "+" : ""}${pos.pnl.toFixed(2)}{" "}
                      <span className="text-[10px] font-normal opacity-80">
                        ({pos.pnlPct >= 0 ? "+" : ""}
                        {pos.pnlPct.toFixed(1)}%)
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          transition={{ duration: 0.12 }}
                          onClick={() => setEditingRiskPos(pos)}
                          className="rounded-md border border-[#222226] bg-[#09090B] hover:bg-[#18181B] px-2 py-1 text-[11px] font-medium text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                        >
                          SL/TP
                        </motion.button>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          transition={{ duration: 0.12 }}
                          onClick={() => handleClose(pos.id)}
                          disabled={closingId === pos.id}
                          className="rounded-md border border-[#F6465D]/30 bg-[#F6465D]/10 hover:bg-[#F6465D] px-2.5 py-1 text-[11px] font-medium text-[#F6465D] hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {closingId === pos.id ? "Closing..." : "Close"}
                        </motion.button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 2: OPEN ORDERS */}
      {activeTab === "orders" && (
        <div className="flex-1 overflow-auto">
          {orders.length === 0 ? (
            <div className="h-full min-h-[120px] flex items-center justify-center text-xs text-[#71717A]">
              No orders recorded
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-[#111113] border-b border-[#222226] font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                <tr>
                  <th className="py-2 px-4 font-medium">Pair</th>
                  <th className="py-2 px-3 font-medium">Side</th>
                  <th className="py-2 px-3 font-medium">Type</th>
                  <th className="py-2 px-3 font-medium text-right">Size</th>
                  <th className="py-2 px-3 font-medium text-right">Req / Fill Price</th>
                  <th className="py-2 px-3 font-medium text-right">SL / TP</th>
                  <th className="py-2 px-3 font-medium text-right">Margin</th>
                  <th className="py-2 px-3 font-medium text-right">Status</th>
                  <th className="py-2 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222226]">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-[#18181B] transition-colors">
                    <td className="py-2.5 px-4 font-medium text-[#F4F4F5]">{o.symbol}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`font-mono text-[11px] font-semibold uppercase ${
                          o.side === "buy" ? "text-[#0ECB81]" : "text-[#F6465D]"
                        }`}
                      >
                        {o.side}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] uppercase text-[#71717A]">
                      {o.orderType}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#F4F4F5] tabular-nums">
                      {o.lots.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#F4F4F5] tabular-nums">
                      {o.fillPrice
                        ? `$${formatPrice(o.fillPrice, o.symbol)}`
                        : o.requestedPrice
                        ? `$${formatPrice(o.requestedPrice, o.symbol)}`
                        : "Market"}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[11px] text-[#71717A] tabular-nums">
                      {o.stopLoss || o.takeProfit
                        ? `${o.stopLoss ? `SL ${formatPrice(o.stopLoss, o.symbol)}` : ""}${
                            o.stopLoss && o.takeProfit ? " / " : ""
                          }${o.takeProfit ? `TP ${formatPrice(o.takeProfit, o.symbol)}` : ""}`
                        : "—"}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#71717A] tabular-nums">
                      ${o.marginUsed.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[11px] uppercase">
                      {o.status === "pending" && (
                        <span className="text-[#FCD535]">Pending</span>
                      )}
                      {o.status === "filled" && (
                        <span className="text-[#0ECB81]">Filled</span>
                      )}
                      {o.status === "cancelled" && (
                        <span className="text-[#71717A]">Cancelled</span>
                      )}
                      {o.status === "rejected" && (
                        <span className="text-[#F6465D]" title={o.errorMessage}>
                          Rejected
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {o.status === "pending" && o.serverId ? (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          transition={{ duration: 0.12 }}
                          onClick={() => handleCancelOrder(o.serverId!)}
                          disabled={cancellingOrderId === o.serverId}
                          className="rounded-md border border-[#222226] bg-[#09090B] hover:border-[#F6465D]/40 hover:text-[#F6465D] px-2.5 py-1 text-[11px] font-medium text-[#A1A1AA] transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {cancellingOrderId === o.serverId ? "Cancelling..." : "Cancel"}
                        </motion.button>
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

      {/* TAB 3: HISTORY */}
      {activeTab === "history" && (
        <div className="flex-1 overflow-auto">
          {closedPositions.length === 0 ? (
            <div className="h-full min-h-[120px] flex items-center justify-center text-xs text-[#71717A]">
              No closed trades
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-[#111113] border-b border-[#222226] font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                <tr>
                  <th className="py-2 px-4 font-medium">Pair</th>
                  <th className="py-2 px-3 font-medium">Side</th>
                  <th className="py-2 px-3 font-medium text-right">Size</th>
                  <th className="py-2 px-3 font-medium text-right">Entry</th>
                  <th className="py-2 px-3 font-medium text-right">Exit</th>
                  <th className="py-2 px-3 font-medium text-right">Realized PnL</th>
                  <th className="py-2 px-3 font-medium text-center">Trigger</th>
                  <th className="py-2 px-4 font-medium text-right">Closed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222226]">
                {closedPositions.map((pos) => {
                  const pnl = pos.realizedPnl ?? 0;
                  return (
                    <tr key={pos.id} className="hover:bg-[#18181B] transition-colors">
                      <td className="py-2.5 px-4 font-medium text-[#F4F4F5]">{pos.symbol}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`font-mono text-[11px] font-semibold uppercase ${
                            pos.side === "buy" ? "text-[#0ECB81]" : "text-[#F6465D]"
                          }`}
                        >
                          {pos.side}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#F4F4F5] tabular-nums">
                        {pos.lots.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#A1A1AA] tabular-nums">
                        ${formatPrice(pos.entryPrice, pos.symbol)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[#F4F4F5] tabular-nums">
                        ${formatPrice(pos.closePrice || pos.currentPrice, pos.symbol)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums ${
                          pnl >= 0 ? "text-[#0ECB81]" : "text-[#F6465D]"
                        }`}
                      >
                        {pnl >= 0 ? "+" : ""}${pnl.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-[10px] uppercase">
                        {pos.closedReason === "sl" || pos.closedReason === "sl_hit" ? (
                          <span className="text-[#F6465D]">SL Hit</span>
                        ) : pos.closedReason === "tp" || pos.closedReason === "tp_hit" ? (
                          <span className="text-[#0ECB81]">TP Hit</span>
                        ) : pos.closedReason === "stop_out" ? (
                          <span className="text-[#F6465D]">Stop-Out</span>
                        ) : (
                          <span className="text-[#71717A]">Manual</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-[11px] text-[#71717A] tabular-nums">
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
  const router = useRouter();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const activeSymbol = useMarketStore((s) => s.activeSymbol);
  const setActiveSymbol = useMarketStore((s) => s.setActiveSymbol);
  const ticks = useMarketStore((s) => s.ticks);
  const activeTick = ticks[activeSymbol];
  const wsStatus = useMarketStore((s) => s.wsStatus);
  const wsLatency = useMarketStore((s) => s.wsLatency);
  const syncAccount = useMarketStore((s) => s.syncAccount);
  const setOpenPositions = useMarketStore((s) => s.setOpenPositions);
  const setClosedPositions = useMarketStore((s) => s.setClosedPositions);
  const setOrdersHistory = useMarketStore((s) => s.setOrdersHistory);
  const health = useBackendHealth();

  const [timeframe, setTimeframe] = React.useState<Timeframe>("1m");
  const [chartDataSource, setChartDataSource] =
    React.useState<ChartDataSource>("loading");

  useMarketStream();

  React.useEffect(() => {
    let isMounted = true;
    async function loadData() {
      if (!isLoaded) return;
      try {
        const token = await getToken();
        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const [acctRes, posRes, histRes, ordRes] = await Promise.allSettled([
          fetch(`${API_BASE_URL}/api/v1/orders/account`, { headers }),
          fetch(`${API_BASE_URL}/api/v1/positions`, { headers }),
          fetch(`${API_BASE_URL}/api/v1/positions/history`, { headers }),
          fetch(`${API_BASE_URL}/api/v1/orders/history`, { headers }),
        ]);

        if (!isMounted) return;

        if (acctRes.status === "fulfilled" && acctRes.value.ok) {
          const acct = await acctRes.value.json();
          syncAccount({
            balance: acct.balance,
            equity: acct.equity,
            usedMargin: acct.used_margin,
            freeMargin: acct.free_margin,
            leverage: acct.leverage,
          });
        }
        if (posRes.status === "fulfilled" && posRes.value.ok) {
          setOpenPositions(await posRes.value.json());
        }
        if (histRes.status === "fulfilled" && histRes.value.ok) {
          setClosedPositions(await histRes.value.json());
        }
        if (ordRes.status === "fulfilled" && ordRes.value.ok) {
          setOrdersHistory(await ordRes.value.json());
        }
      } catch (err) {
        console.error("[Terminal] Initial state hydration error:", err);
      }
    }

    void loadData();
    return () => {
      isMounted = false;
    };
  }, [
    isLoaded,
    isSignedIn,
    getToken,
    syncAccount,
    setOpenPositions,
    setClosedPositions,
    setOrdersHistory,
  ]);

  const activeMeta = SYMBOL_META[activeSymbol] || {
    label: activeSymbol,
    name: activeSymbol,
    digits: 2,
    sourceLabel: "Market",
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#09090B] text-[#F4F4F5] overflow-hidden font-sans antialiased">
      <React.Suspense fallback={null}>
        <SymbolParamWatcher />
      </React.Suspense>

      {/* ── Compact Top Bar (48px) ── */}
      <header className="h-12 border-b border-[#222226] bg-[#111113] px-4 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <span className="inline-block h-2.5 w-2.5 bg-[#FCD535]" />
            <span className="text-sm font-bold tracking-tight text-white">ZYNTRA</span>
          </Link>

          <div className="h-4 w-px bg-[#222226] shrink-0" />

          {/* Symbol Switcher */}
          <nav
            aria-label="Symbol switcher"
            className="flex items-center gap-1 overflow-x-auto"
          >
            {ACTIVE_SYMBOLS.map((sym) => {
              const isSelected = sym === activeSymbol;
              const symTick = ticks[sym];
              const meta = SYMBOL_META[sym];
              return (
                <motion.button
                  key={sym}
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  transition={{ duration: 0.12 }}
                  onClick={() => {
                    setActiveSymbol(sym);
                    router.replace(`/terminal?symbol=${sym}`, { scroll: false });
                  }}
                  className={`relative flex items-center gap-2 px-2.5 py-1 rounded-md text-xs transition-colors shrink-0 cursor-pointer ${
                    isSelected
                      ? "text-white"
                      : "text-[#71717A] hover:text-[#F4F4F5]"
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="terminal-symbol-pill"
                      transition={{ type: "spring", stiffness: 500, damping: 38 }}
                      className="absolute inset-0 rounded-md bg-[#18181B] border border-[#222226]"
                    />
                  )}
                  <span className="relative z-10 font-medium">{meta.label}</span>
                  {symTick && (
                    <span className="relative z-10 hidden md:inline font-mono text-[11px] text-[#A1A1AA] tabular-nums">
                      {formatPrice(symTick.bid, sym)}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </nav>
        </div>

        {/* Live Price Strip + Minimal Nav + UserButton */}
        <div className="flex items-center gap-5 shrink-0">
          {activeTick && (
            <div className="hidden xl:flex items-center gap-4 text-xs">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[11px] text-[#71717A]">Mark</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  ${formatPrice(activeTick.mid, activeSymbol)}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-[11px] text-[#71717A]">Spread</span>
                <span className="font-mono text-[#A1A1AA] tabular-nums">
                  {formatPrice(activeTick.spread, activeSymbol)}
                </span>
              </div>
            </div>
          )}

          <div className="h-4 w-px bg-[#222226] hidden xl:block" />

          <motion.div whileTap={{ scale: 0.97 }} transition={{ duration: 0.12 }} className="inline-flex">
            <Link
              href="/portfolio"
              className="text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors"
            >
              Portfolio
            </Link>
          </motion.div>

          {isSignedIn ? (
            <div className="flex items-center gap-3">
              <SignOutButton redirectUrl="/">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  transition={{ duration: 0.12 }}
                  className="text-xs font-medium text-[#71717A] hover:text-white transition-colors cursor-pointer"
                >
                  Sign out
                </motion.button>
              </SignOutButton>
              <UserButton />
            </div>
          ) : (
            <motion.div whileTap={{ scale: 0.97 }} transition={{ duration: 0.12 }} className="inline-flex">
              <Link
                href="/sign-in"
                prefetch={false}
                className="rounded-md border border-[#222226] bg-[#18181B] px-2.5 py-1 text-xs font-medium text-[#F4F4F5] hover:border-[#3F3F46] transition-colors"
              >
                Sign in
              </Link>
            </motion.div>
          )}
        </div>
      </header>

      {/* ── Main CSS Grid Workspace ── */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] bg-[#09090B]">
        {/* Left: Dominant Chart + Bottom Positions/Orders Dock */}
        <div className="flex flex-col min-w-0 min-h-0 lg:border-r border-[#222226]">
          {/* Chart Sub-Toolbar */}
          <div className="h-10 px-4 border-b border-[#222226] bg-[#09090B] flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-semibold text-white">
                  {activeMeta.label}
                </span>
                <span className="hidden sm:inline text-[11px] text-[#71717A]">
                  {activeMeta.name}
                </span>
              </div>

              <div className="h-3.5 w-px bg-[#222226]" />

              <div className="flex items-center gap-0.5">
                {(["1m", "5m", "15m", "1h", "4h", "1D"] as const).map((tf) => (
                  <motion.button
                    key={tf}
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    transition={{ duration: 0.12 }}
                    onClick={() => setTimeframe(tf)}
                    className={`relative px-2 py-1 rounded-md font-mono text-[11px] transition-colors cursor-pointer ${
                      timeframe === tf
                        ? "text-[#FCD535] font-semibold"
                        : "text-[#71717A] hover:text-[#F4F4F5]"
                    }`}
                  >
                    {timeframe === tf && (
                      <motion.span
                        layoutId="timeframe-pill"
                        transition={{ type: "spring", stiffness: 500, damping: 38 }}
                        className="absolute inset-0 rounded-md bg-[#18181B]"
                      />
                    )}
                    <span className="relative z-10">{tf}</span>
                  </motion.button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 font-mono text-[11px]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  chartDataSource === "binance"
                    ? "bg-[#0ECB81]"
                    : chartDataSource === "loading"
                    ? "bg-[#71717A]"
                    : "bg-[#FCD535]"
                }`}
              />
              <span
                className={
                  chartDataSource === "binance"
                    ? "text-[#A1A1AA]"
                    : chartDataSource === "loading"
                    ? "text-[#71717A]"
                    : "text-[#FCD535]"
                }
              >
                {chartDataSource === "binance"
                  ? `Binance Live (${timeframe})`
                  : chartDataSource === "fallback"
                  ? `Mock Fallback (${timeframe})`
                  : chartDataSource === "simulated"
                  ? `Simulated (${timeframe})`
                  : `Loading (${timeframe})`}
              </span>
            </div>
          </div>

          {/* Dominant Full-Height CandleChart */}
          <div className="flex-1 min-h-[380px] w-full bg-[#09090B] relative">
            <CandleChart
              symbol={activeSymbol}
              timeframe={timeframe}
              height={460}
              onDataSourceChange={setChartDataSource}
            />
          </div>

          {/* Bottom Positions / Open Orders / History Dock */}
          <div className="h-[236px] border-t border-[#222226] bg-[#111113] shrink-0 flex flex-col min-h-0">
            <TerminalBottomDock />
          </div>
        </div>

        {/* Right: Streamlined Order Ticket (320px fixed on desktop) */}
        <aside className="bg-[#111113] p-4 overflow-y-auto border-t lg:border-t-0 border-[#222226] shrink-0">
          <OrderTicket />
        </aside>
      </div>

      {/* ── Subtle Single-Line Status Footer ── */}
      <footer className="h-7 border-t border-[#222226] bg-[#09090B] px-4 flex items-center justify-between text-[11px] text-[#71717A] shrink-0">
        <div className="flex items-center gap-3 font-mono tabular-nums">
          <span>
            API:{" "}
            {health.apiStatus === "online"
              ? "Online"
              : health.apiStatus === "degraded"
              ? "Degraded"
              : health.apiStatus === "checking"
              ? "Checking"
              : "Offline"}
          </span>
          <span className="text-[#222226]">/</span>
          <span title={health.dbDetail}>
            DB:{" "}
            {health.dbStatus === "connected"
              ? "Connected"
              : health.dbStatus === "mock"
              ? "Mock"
              : health.dbStatus === "checking"
              ? "Checking"
              : "Degraded"}
          </span>
          <span className="text-[#222226]">/</span>
          <span>
            WS:{" "}
            {wsStatus === "connected"
              ? `Live${wsLatency !== null ? ` (${wsLatency}ms)` : ""}`
              : wsStatus === "connecting"
              ? "Connecting"
              : "Offline"}
          </span>
        </div>

        <span className="hidden sm:inline font-mono">
          Zyntra Paper Engine · 1:500
        </span>
      </footer>
    </div>
  );
}
