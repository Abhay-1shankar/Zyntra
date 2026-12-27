"use client";

/**
 * Zyntra Portfolio & Positions Dashboard.
 *
 * Institutional Portfolio Management modeled after Exness & TradingView:
 * - Live Unrealized PnL calculated dynamically from active WebSocket price ticks.
 * - Dynamic Account Equity = Balance + Total Unrealized PnL.
 * - Atomic Position Close with instant balance settlement and margin release.
 * - Full Trade History showing finalized realized PnL per closed trade.
 * - Flat charcoal #0B0B0C / #121214 / #222226 styling with zero-gap docked grid.
 */
import * as React from "react";
import Link from "next/link";
import { SignOutButton, UserButton, useAuth } from "@clerk/nextjs";
import { ThemeToggle } from "@/components/theme-toggle";
import { useMarketStream } from "@/hooks/use-market-stream";
import { useBackendHealth } from "@/hooks/use-backend-health";
import { useMarketStore, PositionItem } from "@/store/market-store";
import { API_BASE_URL } from "@/lib/api";
import {
  CheckCircle2,
  AlertCircle,
  Clock,
  Layers,
  XCircle,
  SlidersHorizontal,
} from "lucide-react";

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

export default function PortfolioPage() {
  const { isSignedIn, getToken } = useAuth();

  // Initialize live market data stream & backend health polling
  useMarketStream();
  const health = useBackendHealth();

  const ticks = useMarketStore((s) => s.ticks);
  const wsStatus = useMarketStore((s) => s.wsStatus);
  const wsLatency = useMarketStore((s) => s.wsLatency);
  const account = useMarketStore((s) => s.account);
  const syncAccount = useMarketStore((s) => s.syncAccount);
  const openPositions = useMarketStore((s) => s.openPositions);
  const closedPositions = useMarketStore((s) => s.closedPositions);
  const setOpenPositions = useMarketStore((s) => s.setOpenPositions);
  const setClosedPositions = useMarketStore((s) => s.setClosedPositions);
  const closePositionLocally = useMarketStore((s) => s.closePositionLocally);
  const liveNotification = useMarketStore((s) => s.liveNotification);
  const clearLiveNotification = useMarketStore((s) => s.clearLiveNotification);

  const [activeTab, setActiveTab] = React.useState<"open" | "history">("open");
  const [closingId, setClosingId] = React.useState<number | null>(null);
  const [editingRiskPos, setEditingRiskPos] = React.useState<PositionItem | null>(null);
  const [errorNotice, setErrorNotice] = React.useState<string | null>(null);
  const [successNotice, setSuccessNotice] = React.useState<string | null>(null);

  // Live UTC Clock
  const [utcTime, setUtcTime] = React.useState<string>("");
  React.useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setUtcTime(now.toTimeString().split(" ")[0] + " UTC");
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Hydrate account and positions on mount
  React.useEffect(() => {
    let isMounted = true;
    async function hydrate() {
      try {
        const token = await getToken();
        if (!token) return;

        const headers = { Authorization: `Bearer ${token}` };

        // 1. Account sync
        const acctRes = await fetch(`${API_BASE_URL}/api/v1/orders/account`, { headers });
        if (acctRes.ok && isMounted) {
          const acct = await acctRes.json();
          syncAccount({
            balance: acct.balance,
            equity: acct.equity,
            usedMargin: acct.used_margin,
            freeMargin: acct.free_margin,
            leverage: acct.leverage,
          });
        }

        // 2. Open positions sync
        const posRes = await fetch(`${API_BASE_URL}/api/v1/positions`, { headers });
        if (posRes.ok && isMounted) {
          const posData: PositionItem[] = await posRes.json();
          setOpenPositions(posData);
        }

        // 3. Closed history sync
        const histRes = await fetch(`${API_BASE_URL}/api/v1/positions/history`, { headers });
        if (histRes.ok && isMounted) {
          const histData: PositionItem[] = await histRes.json();
          setClosedPositions(histData);
        }
      } catch {
        // Fall back to demo store
      }
    }

    hydrate();
    return () => {
      isMounted = false;
    };
  }, [getToken, syncAccount, setOpenPositions, setClosedPositions]);

  // Compute live unrealized PnL per open position
  const positionsWithLivePnL = React.useMemo(() => {
    return openPositions.map((pos) => {
      const sym = pos.symbol.toUpperCase();
      const mult = getMultiplier(sym);
      const tick = ticks[sym];

      let liveExitPrice = pos.entryPrice;
      if (tick) {
        liveExitPrice = pos.side === "buy" ? tick.bid : tick.ask;
      } else {
        liveExitPrice = pos.entryPrice;
      }

      let liveUnrealized = 0;
      if (pos.side === "buy") {
        liveUnrealized = (liveExitPrice - pos.entryPrice) * pos.lots * mult;
      } else {
        liveUnrealized = (pos.entryPrice - liveExitPrice) * pos.lots * mult;
      }

      const pnlPercentage =
        pos.marginUsed > 0 ? (liveUnrealized / pos.marginUsed) * 100 : 0;

      return {
        ...pos,
        liveExitPrice,
        liveUnrealized,
        pnlPercentage,
      };
    });
  }, [openPositions, ticks]);

  // Total Portfolio Metrics
  const totalUnrealizedPnL = React.useMemo(() => {
    return positionsWithLivePnL.reduce((sum, p) => sum + p.liveUnrealized, 0);
  }, [positionsWithLivePnL]);

  const liveEquity = account.balance + totalUnrealizedPnL;
  const marginLevel =
    account.usedMargin > 0
      ? (liveEquity / account.usedMargin) * 100
      : 0;

  // Handle Close Position
  const handleClosePosition = async (positionId: number) => {
    setErrorNotice(null);
    setSuccessNotice(null);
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
        const errData = await res.json().catch(() => ({}));
        setErrorNotice(errData.detail || `Failed to close position (HTTP ${res.status})`);
      } else {
        const closeData = await res.json();
        closePositionLocally(positionId, {
          closePrice: closeData.close_price,
          realizedPnl: closeData.realized_pnl,
          marginReleased: closeData.margin_released,
          newBalance: closeData.new_balance,
          newEquity: closeData.new_equity,
          newUsedMargin: closeData.new_used_margin,
          newFreeMargin: closeData.new_free_margin,
          closedAt: closeData.closed_at,
        });

        const pnlStr =
          closeData.realized_pnl >= 0
            ? `+$${closeData.realized_pnl.toFixed(2)}`
            : `-$${Math.abs(closeData.realized_pnl).toFixed(2)}`;

        setSuccessNotice(
          `Closed position #${positionId} (${closeData.symbol}) at $${closeData.close_price.toLocaleString("en-US", { minimumFractionDigits: 2 })} with Realized PnL: ${pnlStr}`
        );

        // Background reconciliation
        try {
          const [acctRes, posRes, histRes] = await Promise.all([
            fetch(`${API_BASE_URL}/api/v1/orders/account`, { headers }),
            fetch(`${API_BASE_URL}/api/v1/positions`, { headers }),
            fetch(`${API_BASE_URL}/api/v1/positions/history`, { headers }),
          ]);
          if (acctRes.ok) syncAccount(await acctRes.json());
          if (posRes.ok) setOpenPositions(await posRes.json());
          if (histRes.ok) setClosedPositions(await histRes.json());
        } catch {}
      }
    } catch (err: unknown) {
      setErrorNotice(err instanceof Error ? err.message : "Error closing position.");
    } finally {
      setClosingId(null);
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0B0C] text-[#F4F4F5] overflow-hidden select-none font-sans">
      {/* ── ZONE 1: TOP BAR (h-12) ─────────────────────────────────── */}
      <header className="h-12 border-b border-[#222226] bg-[#121214] px-4 flex items-center justify-between shrink-0 z-30">
        <div className="flex items-center gap-6 h-full">
          {/* Brand Mark */}
          <Link href="/" className="flex items-center gap-2 font-bold text-sm tracking-wider text-[#FFFFFF]">
            <div className="w-2.5 h-2.5 bg-[#FCD535] rounded-none shrink-0" />
            <span className="font-serif font-bold text-base tracking-tight text-[#FFFFFF]">ZYNTRA</span>
            <span className="text-[10px] text-[#71717A] font-mono px-1 py-0.5 bg-[#1C1C1F] border border-[#222226] rounded-none">
              PORTFOLIO
            </span>
          </Link>

          {/* Navigation Tabs */}
          <nav className="flex items-center gap-1 h-full">
            <Link
              href="/"
              className="h-12 flex items-center px-3.5 text-xs font-medium text-[#71717A] hover:text-[#F4F4F5] border-b-2 border-transparent hover:border-[#222226] transition-colors"
            >
              Markets
            </Link>
            <Link
              href="/terminal"
              className="h-12 flex items-center px-3.5 text-xs font-medium text-[#71717A] hover:text-[#F4F4F5] border-b-2 border-transparent hover:border-[#222226] transition-colors"
            >
              Terminal
            </Link>
            <Link
              href="/portfolio"
              className="h-12 flex items-center px-3.5 text-xs font-semibold text-[#FFFFFF] border-b-2 border-[#FCD535] transition-colors"
            >
              Portfolio
            </Link>
          </nav>
        </div>

        {/* Right Header Controls */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1 bg-[#1C1C1F] border border-[#222226] rounded-sm text-xs">
            <span className="text-[#71717A] font-sans">Demo Balance:</span>
            <span className="font-mono tabular-nums text-xs font-semibold text-[#F4F4F5]">
              ${account.balance.toLocaleString("en-US", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{" "}
              USD
            </span>
          </div>

          <ThemeToggle />
          {isSignedIn ? (
            <div className="flex items-center gap-3">
              <SignOutButton redirectUrl="/">
                <button
                  type="button"
                  className="text-xs font-medium text-[#71717A] hover:text-white transition-colors cursor-pointer"
                >
                  Sign out
                </button>
              </SignOutButton>
              <UserButton />
            </div>
          ) : (
            <Link
              href="/sign-in"
              prefetch={false}
              className="rounded-md border border-[#222226] bg-[#18181B] px-2.5 py-1 text-xs font-medium text-[#F4F4F5] hover:border-[#3F3F46] transition-colors"
            >
              Sign in
            </Link>
          )}
        </div>
      </header>

      {/* ── ZONE 2: PORTFOLIO METRICS SUMMARY STRIP (h-20) ─────────── */}
      <section className="h-20 border-b border-[#222226] bg-[#121214] px-4 py-2.5 grid grid-cols-4 gap-4 shrink-0">
        {/* Metric 1: Account Equity */}
        <div className="flex flex-col justify-center px-3 border-r border-[#222226]">
          <span className="text-[10px] uppercase font-sans text-[#71717A] font-medium tracking-wider">
            Account Equity (Live)
          </span>
          <div className="text-xl font-bold font-mono tabular-nums text-[#FFFFFF]">
            ${liveEquity.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <span className="text-[10px] text-[#71717A]">
            Balance + Unrealized PnL
          </span>
        </div>

        {/* Metric 2: Cash Balance */}
        <div className="flex flex-col justify-center px-3 border-r border-[#222226]">
          <span className="text-[10px] uppercase font-sans text-[#71717A] font-medium tracking-wider">
            Settled Balance
          </span>
          <div className="text-xl font-bold font-mono tabular-nums text-[#F4F4F5]">
            ${account.balance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <span className="text-[10px] text-[#71717A]">
            Realized Capital
          </span>
        </div>

        {/* Metric 3: Total Unrealized PnL */}
        <div className="flex flex-col justify-center px-3 border-r border-[#222226]">
          <span className="text-[10px] uppercase font-sans text-[#71717A] font-medium tracking-wider">
            Total Floating PnL
          </span>
          <div
            className={`text-xl font-bold font-mono tabular-nums ${
              totalUnrealizedPnL >= 0 ? "text-[#0ECB81]" : "text-[#F6465D]"
            }`}
          >
            {totalUnrealizedPnL >= 0 ? "+" : ""}
            ${totalUnrealizedPnL.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <span className="text-[10px] text-[#71717A]">
            {openPositions.length} Open Positions
          </span>
        </div>

        {/* Metric 4: Margin Level & Free Margin */}
        <div className="flex flex-col justify-center px-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase font-sans text-[#71717A] font-medium tracking-wider">
              Free Margin
            </span>
            <span
              className={`text-[10px] font-mono tabular-nums font-semibold ${
                account.usedMargin > 0 && marginLevel <= 50
                  ? "text-[#F6465D]"
                  : account.usedMargin > 0 && marginLevel <= 100
                  ? "text-[#FCD535]"
                  : "text-[#A1A1AA]"
              }`}
            >
              {account.usedMargin > 0
                ? `${marginLevel.toFixed(1)}%${
                    marginLevel <= 50
                      ? " · STOP-OUT"
                      : marginLevel <= 100
                      ? " · MARGIN CALL"
                      : " Level"
                  }`
                : "100% Free"}
            </span>
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#0ECB81]">
            ${account.freeMargin.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <span className="text-[10px] text-[#71717A]">
            Used Margin: ${account.usedMargin.toFixed(2)} (1:500 Leverage)
          </span>
        </div>
      </section>

      {/* ── Notification Banner (if any) ───────────────────────────── */}
      {liveNotification && (
        <div
          className={`px-4 py-2 border-b text-xs flex items-center justify-between shrink-0 ${
            liveNotification.kind === "sl" || liveNotification.kind === "stop_out"
              ? "bg-[#F6465D]/10 border-[#F6465D]/30 text-[#F6465D]"
              : liveNotification.kind === "tp"
              ? "bg-[#0ECB81]/10 border-[#0ECB81]/30 text-[#0ECB81]"
              : "bg-[#FCD535]/10 border-[#FCD535]/30 text-[#FCD535]"
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{liveNotification.text}</span>
          </div>
          <button onClick={clearLiveNotification} className="cursor-pointer">
            <XCircle className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorNotice && (
        <div className="px-4 py-2 bg-[#F6465D]/10 border-b border-[#F6465D]/30 text-[#F6465D] text-xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorNotice}</span>
          </div>
          <button onClick={() => setErrorNotice(null)} className="cursor-pointer text-[#F6465D]">
            <XCircle className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {successNotice && (
        <div className="px-4 py-2 bg-[#0ECB81]/10 border-b border-[#0ECB81]/30 text-[#0ECB81] text-xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successNotice}</span>
          </div>
          <button onClick={() => setSuccessNotice(null)} className="cursor-pointer text-[#0ECB81]">
            <XCircle className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ── ZONE 3: MAIN DOCKED TABLE WORKSPACE ─────────────────────── */}
      <main className="flex-1 flex flex-col overflow-hidden bg-[#0B0B0C]">
        {/* Table Subheader & Tab Switcher */}
        <div className="h-10 border-b border-[#222226] bg-[#121214] px-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-4 text-xs font-medium h-full">
            <button
              onClick={() => setActiveTab("open")}
              className={`h-10 flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                activeTab === "open"
                  ? "border-[#FCD535] text-[#FFFFFF] font-semibold"
                  : "border-transparent text-[#71717A] hover:text-[#F4F4F5]"
              }`}
            >
              <span>Open Positions</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 bg-[#1C1C1F] border border-[#222226] text-[#A1A1AA]">
                {openPositions.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab("history")}
              className={`h-10 flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                activeTab === "history"
                  ? "border-[#FCD535] text-[#FFFFFF] font-semibold"
                  : "border-transparent text-[#71717A] hover:text-[#F4F4F5]"
              }`}
            >
              <span>Trade History</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 bg-[#1C1C1F] border border-[#222226] text-[#A1A1AA]">
                {closedPositions.length}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#71717A]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0ECB81]" />
            <span>WebSocket Top-of-Book Pricing</span>
          </div>
        </div>

        {/* TAB 1: OPEN POSITIONS TABLE */}
        {activeTab === "open" && (
          <div className="flex-1 overflow-y-auto bg-[#121214]">
            {openPositions.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center gap-2 text-[#71717A] text-xs">
                <Layers className="w-6 h-6 text-[#222226]" />
                <span className="font-medium text-[#F4F4F5]">No open positions found.</span>
                <span className="text-[#71717A]">
                  Open positions by executing a market trade in the{" "}
                  <Link href="/terminal" className="text-[#FCD535] hover:underline">
                    Terminal
                  </Link>{" "}
                  or{" "}
                  <Link href="/" className="text-[#FCD535] hover:underline">
                    Markets Overview
                  </Link>
                  .
                </span>
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-[#121214] z-10 border-b border-[#222226] text-[11px] font-sans font-medium text-[#71717A] uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Position</th>
                    <th className="py-2.5 px-3 font-medium">Side</th>
                    <th className="py-2.5 px-3 font-medium text-right">Volume</th>
                    <th className="py-2.5 px-3 font-medium text-right">Entry Price</th>
                    <th className="py-2.5 px-3 font-medium text-right">Current Price</th>
                    <th className="py-2.5 px-3 font-medium text-right">SL</th>
                    <th className="py-2.5 px-3 font-medium text-right">TP</th>
                    <th className="py-2.5 px-3 font-medium text-right">Margin</th>
                    <th className="py-2.5 px-3 font-medium text-right">Floating PnL</th>
                    <th className="py-2.5 px-3 font-medium text-right">Return %</th>
                    <th className="py-2.5 px-4 font-medium text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222226]">
                  {positionsWithLivePnL.map((pos) => (
                    <tr key={pos.id} className="hover:bg-[#1C1C1F] transition-colors">
                      {/* Symbol & ID */}
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-xs text-[#FFFFFF]">
                            {pos.symbol}
                          </span>
                          <span className="text-[10px] text-[#71717A] font-mono">
                            #{pos.id}
                          </span>
                        </div>
                      </td>

                      {/* Side */}
                      <td className="py-2.5 px-3">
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

                      {/* Volume */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F4F4F5]">
                        {pos.lots.toFixed(2)} Lots
                      </td>

                      {/* Entry Price */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A1A1AA]">
                        ${pos.entryPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </td>

                      {/* Current Exit Price */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#F4F4F5]">
                        ${pos.liveExitPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </td>

                      {/* SL */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                        <button
                          onClick={() => setEditingRiskPos(pos)}
                          className="hover:underline cursor-pointer inline-flex items-center gap-1 justify-end"
                          title="Modify Stop Loss & Take Profit"
                        >
                          <span className={pos.stopLoss ? "text-[#F6465D] font-medium" : "text-[#71717A]"}>
                            {pos.stopLoss ? `$${pos.stopLoss.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                          </span>
                        </button>
                      </td>

                      {/* TP */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                        <button
                          onClick={() => setEditingRiskPos(pos)}
                          className="hover:underline cursor-pointer inline-flex items-center gap-1 justify-end"
                          title="Modify Stop Loss & Take Profit"
                        >
                          <span className={pos.takeProfit ? "text-[#0ECB81] font-medium" : "text-[#71717A]"}>
                            {pos.takeProfit ? `$${pos.takeProfit.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                          </span>
                        </button>
                      </td>

                      {/* Margin */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#71717A]">
                        ${pos.marginUsed.toFixed(2)}
                      </td>

                      {/* Live Floating PnL */}
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                          pos.liveUnrealized >= 0 ? "text-[#0ECB81]" : "text-[#F6465D]"
                        }`}
                      >
                        {pos.liveUnrealized >= 0 ? "+" : ""}
                        ${pos.liveUnrealized.toFixed(2)}
                      </td>

                      {/* PnL % */}
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                          pos.pnlPercentage >= 0 ? "text-[#0ECB81]" : "text-[#F6465D]"
                        }`}
                      >
                        {pos.pnlPercentage >= 0 ? "+" : ""}
                        {pos.pnlPercentage.toFixed(2)}%
                      </td>

                      {/* Action */}
                      <td className="py-2.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => setEditingRiskPos(pos)}
                            className="px-2 py-1 text-xs font-sans font-medium rounded-none bg-[#1C1C1F] hover:bg-[#222226] text-[#A1A1AA] hover:text-[#FFFFFF] border border-[#222226] transition-colors cursor-pointer"
                            title="Modify Stop Loss & Take Profit"
                          >
                            TP/SL
                          </button>
                          <button
                            onClick={() => handleClosePosition(pos.id)}
                            disabled={closingId === pos.id}
                            className="px-2.5 py-1 text-xs font-sans font-medium rounded-none bg-[#F6465D]/15 hover:bg-[#F6465D] text-[#F6465D] hover:text-white border border-[#F6465D]/30 transition-colors disabled:opacity-50 cursor-pointer"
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

        {/* TAB 2: TRADE HISTORY TABLE */}
        {activeTab === "history" && (
          <div className="flex-1 overflow-y-auto bg-[#121214]">
            {closedPositions.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center gap-2 text-[#71717A] text-xs">
                <Clock className="w-6 h-6 text-[#222226]" />
                <span className="font-medium text-[#F4F4F5]">No closed trades found.</span>
                <span className="text-[#71717A]">
                  When you close an active position, the trade record and settled realized PnL appear here.
                </span>
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-[#121214] z-10 border-b border-[#222226] text-[11px] font-sans font-medium text-[#71717A] uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Position</th>
                    <th className="py-2.5 px-3 font-medium">Side</th>
                    <th className="py-2.5 px-3 font-medium text-right">Volume</th>
                    <th className="py-2.5 px-3 font-medium text-right">Entry Price</th>
                    <th className="py-2.5 px-3 font-medium text-right">Exit Price</th>
                    <th className="py-2.5 px-3 font-medium text-right">SL</th>
                    <th className="py-2.5 px-3 font-medium text-right">TP</th>
                    <th className="py-2.5 px-3 font-medium text-right">Realized PnL</th>
                    <th className="py-2.5 px-3 font-medium text-center">Trigger</th>
                    <th className="py-2.5 px-4 font-medium text-right">Closed At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222226]">
                  {closedPositions.map((pos) => {
                    const pnl = pos.realizedPnl ?? 0;
                    return (
                      <tr key={pos.id} className="hover:bg-[#1C1C1F] transition-colors">
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-xs text-[#FFFFFF]">
                              {pos.symbol}
                            </span>
                            <span className="text-[10px] text-[#71717A] font-mono">
                              #{pos.id}
                            </span>
                          </div>
                        </td>

                        <td className="py-2.5 px-3">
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

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F4F4F5]">
                          {pos.lots.toFixed(2)} Lots
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A1A1AA]">
                          ${pos.entryPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F4F4F5] font-semibold">
                          ${(pos.closePrice || pos.currentPrice).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#71717A]">
                          {pos.stopLoss ? `$${pos.stopLoss.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#71717A]">
                          {pos.takeProfit ? `$${pos.takeProfit.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                        </td>

                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                            pnl >= 0 ? "text-[#0ECB81]" : "text-[#F6465D]"
                          }`}
                        >
                          {pnl >= 0 ? "+" : ""}
                          ${pnl.toFixed(2)}
                        </td>

                        <td className="py-2.5 px-3 text-center">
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

                        <td className="py-2.5 px-4 text-right font-mono text-[11px] text-[#71717A]">
                          {pos.closedAt ? new Date(pos.closedAt).toLocaleString() : "Recently"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </main>

      {/* Inline Risk Management Modal */}
      {editingRiskPos && (
        <RiskEditModal
          position={editingRiskPos}
          onClose={() => setEditingRiskPos(null)}
        />
      )}

      {/* ── ZONE 4: BOTTOM STATUS BAR (h-7) ─────────────────────────── */}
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
                ? "Connected"
                : wsStatus === "connecting"
                ? "Connecting..."
                : "Reconnecting"}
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
          <span>Paper Session · 1:500 Leverage</span>
          <div className="h-3 w-px bg-[#222226]" />
          <span className="font-mono tabular-nums text-[#A1A1AA]">
            {utcTime || "00:00:00 UTC"}
          </span>
        </div>
      </footer>
    </div>
  );
}
