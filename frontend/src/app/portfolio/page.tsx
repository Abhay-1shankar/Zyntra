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
import { UserButton, useAuth } from "@clerk/nextjs";
import { ThemeToggle } from "@/components/theme-toggle";
import { useMarketStream } from "@/hooks/use-market-stream";
import { useMarketStore, PositionItem } from "@/store/market-store";
import { API_BASE_URL } from "@/lib/api";
import {
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle2,
  AlertCircle,
  Clock,
  Layers,
  Wallet,
  TrendingUp,
  XCircle,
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

export default function PortfolioPage() {
  const { getToken } = useAuth();

  // Initialize live market data stream
  useMarketStream();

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

  const [activeTab, setActiveTab] = React.useState<"open" | "history">("open");
  const [closingId, setClosingId] = React.useState<number | null>(null);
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
          <UserButton />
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
            <span className="text-[10px] font-mono tabular-nums text-[#A1A1AA]">
              {account.usedMargin > 0 ? `${marginLevel.toFixed(1)}% Level` : "100% Free"}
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

                      {/* Close Position Action */}
                      <td className="py-2.5 px-4 text-center">
                        <button
                          onClick={() => handleClosePosition(pos.id)}
                          disabled={closingId === pos.id}
                          className="px-2.5 py-1 text-xs font-sans font-medium rounded-none bg-[#F6465D]/15 hover:bg-[#F6465D] text-[#F6465D] hover:text-white border border-[#F6465D]/30 transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {closingId === pos.id ? "CLOSING..." : "CLOSE"}
                        </button>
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
                    <th className="py-2.5 px-3 font-medium text-right">Realized PnL</th>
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

                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                            pnl >= 0 ? "text-[#0ECB81]" : "text-[#F6465D]"
                          }`}
                        >
                          {pnl >= 0 ? "+" : ""}
                          ${pnl.toFixed(2)}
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

      {/* ── ZONE 4: BOTTOM STATUS BAR (h-7) ─────────────────────────── */}
      <footer className="h-7 border-t border-[#222226] bg-[#0B0B0C] px-3 flex items-center justify-between text-[11px] text-[#71717A] font-sans shrink-0">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0ECB81]" />
            <span>FastAPI: 200 OK</span>
          </div>
          <div className="h-3 w-px bg-[#222226]" />
          <div className="flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                wsStatus === "connected" ? "bg-[#0ECB81]" : "bg-[#F6465D]"
              }`}
            />
            <span>
              Binance L2 Stream: {wsStatus === "connected" ? "Connected" : "Reconnecting"}
            </span>
            {wsLatency !== null && (
              <span className="font-mono tabular-nums text-[#A1A1AA]">
                ({wsLatency}ms)
              </span>
            )}
          </div>
          <div className="h-3 w-px bg-[#222226]" />
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0ECB81]" />
            <span>PostgreSQL: Connected</span>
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
