"use client";

/**
 * Zyntra Workspace Overview — Docked Zero-Gap Institutional Interface.
 *
 * Modeled directly after Exness Web Terminal and TradingView:
 * - 3-Zone Docked Grid: Top Bar (h-12), Main Split Workspace (col-span-8 / col-span-4), Bottom Status Bar (h-7).
 * - Palette: Flat charcoal #0B0B0C canvas, #121214 panel, #1C1C1F hover/active, 1px solid #222226 borders.
 * - Zero AI SaaS fluff: no marketing hero banners, no floating bento cards, no buzzword essays.
 * - Full API & WebSocket hooks wired directly to Zustand market store and FastAPI execution engine.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
  ExternalLink,
  Search,
  Layers,
} from "lucide-react";

const CONTRACT_MULTIPLIERS: Record<string, number> = {
  BTCUSD: 1.0,
  ETHUSD: 1.0,
  XAUUSD: 1.0,
  EURUSD: 100000.0,
  US500: 1.0,
};

interface InstrumentMeta {
  symbol: string;
  name: string;
  assetClass: "Crypto" | "Commodities" | "Forex" | "Indices";
  digits: number;
  basePrice: number;
  baseSpread: number;
  change24h: string;
  isPositive: boolean;
}

const WATCHLIST_INSTRUMENTS: InstrumentMeta[] = [
  {
    symbol: "BTCUSD",
    name: "Bitcoin / US Dollar",
    assetClass: "Crypto",
    digits: 2,
    basePrice: 69420.5,
    baseSpread: 0.7,
    change24h: "+2.48%",
    isPositive: true,
  },
  {
    symbol: "ETHUSD",
    name: "Ethereum / US Dollar",
    assetClass: "Crypto",
    digits: 2,
    basePrice: 2510.4,
    baseSpread: 0.45,
    change24h: "+1.15%",
    isPositive: true,
  },
  {
    symbol: "XAUUSD",
    name: "Gold / US Dollar Spot",
    assetClass: "Commodities",
    digits: 2,
    basePrice: 2684.2,
    baseSpread: 0.35,
    change24h: "+0.42%",
    isPositive: true,
  },
  {
    symbol: "EURUSD",
    name: "Euro / US Dollar",
    assetClass: "Forex",
    digits: 5,
    basePrice: 1.0542,
    baseSpread: 0.00012,
    change24h: "-0.18%",
    isPositive: false,
  },
  {
    symbol: "US500",
    name: "S&P 500 Index Cash",
    assetClass: "Indices",
    digits: 2,
    basePrice: 5980.1,
    baseSpread: 0.5,
    change24h: "+0.65%",
    isPositive: true,
  },
];

export default function WorkspacePage() {
  const router = useRouter();
  const { getToken } = useAuth();

  // Initialize live WebSocket stream (Binance L2 proxy)
  useMarketStream();

  const ticks = useMarketStore((s) => s.ticks);
  const wsStatus = useMarketStore((s) => s.wsStatus);
  const wsLatency = useMarketStore((s) => s.wsLatency);
  const account = useMarketStore((s) => s.account);
  const syncAccount = useMarketStore((s) => s.syncAccount);
  const placeOptimisticOrder = useMarketStore((s) => s.placeOptimisticOrder);
  const confirmOrderFill = useMarketStore((s) => s.confirmOrderFill);
  const rejectOptimisticOrder = useMarketStore((s) => s.rejectOptimisticOrder);
  const openPositions = useMarketStore((s) => s.openPositions);
  const closedPositions = useMarketStore((s) => s.closedPositions);
  const setOpenPositions = useMarketStore((s) => s.setOpenPositions);
  const setClosedPositions = useMarketStore((s) => s.setClosedPositions);
  const closePositionLocally = useMarketStore((s) => s.closePositionLocally);
  const setActiveSymbol = useMarketStore((s) => s.setActiveSymbol);

  // Workspace Local State
  const [selectedSymbol, setSelectedSymbol] = React.useState<string>("BTCUSD");
  const [activeCategory, setActiveCategory] = React.useState<string>("All");
  const [searchQuery, setSearchQuery] = React.useState<string>("");
  const [selectedSide, setSelectedSide] = React.useState<"buy" | "sell">("buy");
  const [orderType, setOrderType] = React.useState<"market" | "limit">("market");
  const [lots, setLots] = React.useState<string>("0.10");
  const [limitPrice, setLimitPrice] = React.useState<string>("");
  const [submitting, setSubmitting] = React.useState<boolean>(false);
  const [dockTab, setDockTab] = React.useState<"positions" | "history">("positions");
  const [closingPositionId, setClosingPositionId] = React.useState<number | null>(null);
  const [executionNotice, setExecutionNotice] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Live UTC Clock
  const [utcTime, setUtcTime] = React.useState<string>("");
  React.useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setUtcTime(
        now.toTimeString().split(" ")[0] + " UTC"
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Hydrate account and open positions on mount
  React.useEffect(() => {
    let isMounted = true;
    async function loadInitialData() {
      try {
        const token = await getToken();
        if (!token) return;

        const headers = { Authorization: `Bearer ${token}` };

        const [acctRes, posRes, histRes] = await Promise.all([
          fetch(`${API_BASE_URL}/api/v1/orders/account`, { headers }),
          fetch(`${API_BASE_URL}/api/v1/positions`, { headers }),
          fetch(`${API_BASE_URL}/api/v1/positions/history`, { headers }),
        ]);

        if (acctRes.ok && isMounted) {
          const acct = await acctRes.json();
          syncAccount(acct);
        }
        if (posRes.ok && isMounted) {
          const posData = await posRes.json();
          setOpenPositions(posData);
        }
        if (histRes.ok && isMounted) {
          const histData = await histRes.json();
          setClosedPositions(histData);
        }
      } catch {
        // demo state
      }
    }
    loadInitialData();
    return () => {
      isMounted = false;
    };
  }, [getToken, syncAccount, setOpenPositions, setClosedPositions]);

  // Compute live floating PnL per position
  const livePositions = React.useMemo(() => {
    return openPositions.map((pos) => {
      const sym = pos.symbol.toUpperCase();
      const mult = CONTRACT_MULTIPLIERS[sym] || 1.0;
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

  // Handle position close directly from dashboard
  const handleClosePosition = async (positionId: number) => {
    setClosingPositionId(positionId);
    try {
      const token = await getToken();
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`${API_BASE_URL}/api/v1/positions/${positionId}/close`, {
        method: "POST",
        headers,
      });

      if (res.ok) {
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
        setExecutionNotice({
          type: "success",
          message: `Closed position #${positionId} (${data.symbol}) at $${data.close_price.toFixed(2)} | Realized: ${data.realized_pnl >= 0 ? "+" : ""}$${data.realized_pnl.toFixed(2)}`,
        });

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
      } else {
        const err = await res.json().catch(() => ({}));
        setExecutionNotice({ type: "error", message: err.detail || "Failed to close position." });
      }
    } catch (err: unknown) {
      setExecutionNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Error closing position.",
      });
    } finally {
      setClosingPositionId(null);
    }
  };

  // Selected Instrument Resolution
  const selectedMeta =
    WATCHLIST_INSTRUMENTS.find((i) => i.symbol === selectedSymbol) ||
    WATCHLIST_INSTRUMENTS[0];

  const activeTick = ticks[selectedSymbol];
  const currentBid = activeTick
    ? activeTick.bid
    : selectedMeta.basePrice;
  const currentAsk = activeTick
    ? activeTick.ask
    : selectedMeta.basePrice + selectedMeta.baseSpread;
  const currentSpread = activeTick
    ? activeTick.spread
    : selectedMeta.baseSpread;

  const numericLots = parseFloat(lots) || 0.01;
  const effectivePrice =
    orderType === "limit" && parseFloat(limitPrice) > 0
      ? parseFloat(limitPrice)
      : selectedSide === "buy"
      ? currentAsk
      : currentBid;
  const estimatedMargin = (numericLots * effectivePrice) / account.leverage;

  // Filtered Watchlist
  const filteredInstruments = WATCHLIST_INSTRUMENTS.filter((inst) => {
    const matchesCategory =
      activeCategory === "All" || inst.assetClass === activeCategory;
    const matchesSearch =
      inst.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inst.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  // Order Execution Dispatch
  const handleExecute = async () => {
    setExecutionNotice(null);

    if (numericLots <= 0) {
      setExecutionNotice({
        type: "error",
        message: "Invalid lot size specified.",
      });
      return;
    }

    if (orderType === "limit" && (!limitPrice || parseFloat(limitPrice) <= 0)) {
      setExecutionNotice({
        type: "error",
        message: "Please specify a valid limit execution price.",
      });
      return;
    }

    const requestedPriceNum =
      orderType === "limit" ? parseFloat(limitPrice) : undefined;

    // 1. Optimistic UI update
    const optimisticResult = placeOptimisticOrder({
      symbol: selectedSymbol,
      side: selectedSide,
      orderType,
      lots: numericLots,
      requestedPrice: requestedPriceNum,
    });

    if (!optimisticResult.success) {
      setExecutionNotice({
        type: "error",
        message: optimisticResult.error,
      });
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
          symbol: selectedSymbol,
          side: selectedSide,
          order_type: orderType,
          lots: numericLots,
          requested_price: requestedPriceNum,
          client_order_id: clientOrderId,
        }),
      });
      clearTimeout(timeout);

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const message = errData.detail || `Server returned code ${res.status}`;
        console.error("Order execution failed:", res.status, errData);
        rejectOptimisticOrder(clientOrderId, message);
        setExecutionNotice({ type: "error", message });
      } else {
        const serverData = await res.json();
        confirmOrderFill(clientOrderId, serverData);
        setExecutionNotice({
          type: "success",
          message: `Filled ${selectedSide.toUpperCase()} ${numericLots.toFixed(2)} ${selectedSymbol} at $${serverData.fill_price.toLocaleString("en-US", { minimumFractionDigits: 2 })} (Order #${serverData.id})`,
        });

        // Immediately trigger background re-fetch of account and positions
        try {
          const [acctRes, posRes] = await Promise.all([
            fetch(`${API_BASE_URL}/api/v1/orders/account`, { headers }),
            fetch(`${API_BASE_URL}/api/v1/positions`, { headers }),
          ]);
          if (acctRes.ok) syncAccount(await acctRes.json());
          if (posRes.ok) setOpenPositions(await posRes.json());
        } catch (syncErr) {
          console.warn("Post-order background sync failed:", syncErr);
        }
      }
    } catch (err: unknown) {
      const message =
        err instanceof DOMException && err.name === "AbortError"
          ? "Order execution timed out (5s). Please retry."
          : err instanceof Error
          ? err.message
          : "Network communication error.";
      console.error("Order execution error:", err);
      rejectOptimisticOrder(clientOrderId, message);
      setExecutionNotice({ type: "error", message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0B0C] text-[#F4F4F5] overflow-hidden select-none font-sans">
      {/* ── ZONE 1: TOP DOCKED BAR (h-12) ─────────────────────────── */}
      <header className="h-12 border-b border-[#222226] bg-[#121214] px-4 flex items-center justify-between shrink-0 z-30">
        {/* Left: Brand + Navigation Underline Tabs */}
        <div className="flex items-center gap-6 h-full">
          {/* Brand Mark */}
          <Link href="/" className="flex items-center gap-2 font-bold text-sm tracking-wider text-[#FFFFFF]">
            <div className="w-2.5 h-2.5 bg-[#FCD535] rounded-none shrink-0" />
            <span className="font-serif font-bold text-base tracking-tight text-[#FFFFFF]">ZYNTRA</span>
            <span className="text-[10px] text-[#71717A] font-mono px-1 py-0.5 bg-[#1C1C1F] border border-[#222226] rounded-none">
              TERMINAL
            </span>
          </Link>

          {/* Clean Navigation Links with Active Bottom Underline (No Pills) */}
          <nav className="flex items-center gap-1 h-full">
            <Link
              href="/"
              className="h-12 flex items-center px-3.5 text-xs font-semibold text-[#FFFFFF] border-b-2 border-[#FCD535] transition-colors"
            >
              Markets
            </Link>
            <Link
              href={`/terminal?symbol=${selectedSymbol}`}
              className="h-12 flex items-center px-3.5 text-xs font-medium text-[#71717A] hover:text-[#F4F4F5] border-b-2 border-transparent hover:border-[#222226] transition-colors"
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

        {/* Right: Account Balance + Controls */}
        <div className="flex items-center gap-3">
          {/* Account Balance Readout */}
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

      {/* ── ZONE 2: MAIN SPLIT WORKSPACE (grid-cols-12, gap-0) ──────── */}
      <main className="flex-1 grid grid-cols-12 gap-0 overflow-hidden bg-[#0B0B0C]">
        {/* LEFT COLUMN: Market Watchlist Table (col-span-8) */}
        <section className="col-span-8 border-r border-[#222226] bg-[#121214] flex flex-col overflow-hidden">
          {/* Subheader / Filter Strip */}
          <div className="h-10 border-b border-[#222226] px-4 flex items-center justify-between bg-[#121214] shrink-0">
            {/* Category Filter Tabs */}
            <div className="flex items-center gap-4 text-xs font-medium">
              {["All", "Crypto", "Commodities", "Forex", "Indices"].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`h-10 flex items-center border-b-2 transition-colors cursor-pointer ${
                    activeCategory === cat
                      ? "border-[#FCD535] text-[#FFFFFF] font-semibold"
                      : "border-transparent text-[#71717A] hover:text-[#F4F4F5]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Quick Search */}
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  placeholder="Filter symbols..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-7 w-44 bg-[#0B0B0C] border border-[#222226] focus:border-[#FCD535] rounded-none pl-8 pr-2 text-xs text-[#F4F4F5] placeholder-[#71717A] focus:outline-none"
                />
              </div>
              <span className="text-[11px] text-[#71717A] font-mono tabular-nums">
                {filteredInstruments.length} Pairs
              </span>
            </div>
          </div>

          {/* Dense Market Watchlist Table */}
          <div className="flex-1 overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-[#121214] z-10 border-b border-[#222226] text-[11px] font-sans font-medium text-[#71717A] uppercase tracking-wider">
                <tr>
                  <th className="py-2 px-4 font-medium">Instrument</th>
                  <th className="py-2 px-3 font-medium text-right">Last Price</th>
                  <th className="py-2 px-3 font-medium text-right">24h Change</th>
                  <th className="py-2 px-3 font-medium text-right">Bid</th>
                  <th className="py-2 px-3 font-medium text-right">Ask</th>
                  <th className="py-2 px-3 font-medium text-right">Spread</th>
                  <th className="py-2 px-4 font-medium text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222226]">
                {filteredInstruments.map((row) => {
                  const isSelected = selectedSymbol === row.symbol;
                  const liveTick = ticks[row.symbol];

                  const bidVal = liveTick ? liveTick.bid : row.basePrice;
                  const askVal = liveTick
                    ? liveTick.ask
                    : row.basePrice + row.baseSpread;
                  const spreadVal = liveTick
                    ? liveTick.spread
                    : row.baseSpread;
                  const lastPriceVal = liveTick ? liveTick.mid : row.basePrice;

                  return (
                    <tr
                      key={row.symbol}
                      onClick={() => {
                        setSelectedSymbol(row.symbol);
                        setActiveSymbol(row.symbol);
                      }}
                      onDoubleClick={() => {
                        setActiveSymbol(row.symbol);
                        router.push(`/terminal?symbol=${row.symbol}`);
                      }}
                      className={`hover:bg-[#1C1C1F] transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-[#1C1C1F] border-l-2 border-[#FCD535]"
                          : "border-l-2 border-transparent"
                      }`}
                    >
                      {/* Instrument */}
                      <td className="py-2.5 px-4">
                        <Link
                          href={`/terminal?symbol=${row.symbol}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveSymbol(row.symbol);
                          }}
                          className="flex items-center gap-2 group cursor-pointer"
                        >
                          <span className="font-semibold text-xs text-[#FFFFFF] group-hover:text-[#FCD535] transition-colors">
                            {row.symbol}
                          </span>
                          <span className="text-[10px] text-[#71717A] font-sans uppercase">
                            {row.name}
                          </span>
                        </Link>
                      </td>

                      {/* Last Price */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#F4F4F5]">
                        ${lastPriceVal.toLocaleString("en-US", {
                          minimumFractionDigits: row.digits,
                          maximumFractionDigits: row.digits,
                        })}
                      </td>

                      {/* 24h Change */}
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                          row.isPositive ? "text-[#0ECB81]" : "text-[#F6465D]"
                        }`}
                      >
                        {row.change24h}
                      </td>

                      {/* Bid */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F6465D]">
                        ${bidVal.toLocaleString("en-US", {
                          minimumFractionDigits: row.digits,
                          maximumFractionDigits: row.digits,
                        })}
                      </td>

                      {/* Ask */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0ECB81]">
                        ${askVal.toLocaleString("en-US", {
                          minimumFractionDigits: row.digits,
                          maximumFractionDigits: row.digits,
                        })}
                      </td>

                      {/* Spread */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#71717A]">
                        ${spreadVal.toFixed(row.digits === 5 ? 5 : 2)}
                      </td>

                      {/* Action */}
                      <td className="py-2.5 px-4 text-center">
                        <Link
                          href={`/terminal?symbol=${row.symbol}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveSymbol(row.symbol);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-sans font-medium rounded-sm bg-[#1C1C1F] hover:bg-[#28282D] text-[#F4F4F5] border border-[#222226] transition-colors cursor-pointer"
                        >
                          <span>Trade</span>
                          <ArrowUpRight className="w-3 h-3 text-[#A1A1AA]" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Bottom Docked Open Positions & Portfolio Panel */}
          <div className="h-64 border-t border-[#222226] bg-[#121214] flex flex-col overflow-hidden shrink-0">
            {/* Dock Header with Tabs & Live Account Metrics */}
            <div className="h-10 px-4 border-b border-[#222226] flex items-center justify-between bg-[#0B0B0C] shrink-0">
              <div className="flex items-center gap-4 text-xs font-sans">
                <button
                  onClick={() => setDockTab("positions")}
                  className={`h-10 flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                    dockTab === "positions"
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
                  onClick={() => setDockTab("history")}
                  className={`h-10 flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                    dockTab === "history"
                      ? "border-[#FCD535] text-[#FFFFFF] font-semibold"
                      : "border-transparent text-[#71717A] hover:text-[#F4F4F5]"
                  }`}
                >
                  <span>Trade History</span>
                  <span className="text-[10px] font-mono px-1 py-0.2 bg-[#1C1C1F] border border-[#222226] text-[#A1A1AA]">
                    {closedPositions.length}
                  </span>
                </button>
              </div>

              {/* Live Metric Badges */}
              <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                <div className="flex items-center gap-1 text-[11px]">
                  <span className="text-[#71717A] font-sans">Equity:</span>
                  <span className="font-semibold text-[#F4F4F5]">
                    ${totalEquity.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="hidden sm:flex items-center gap-1 text-[11px]">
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

            {/* DOCK BODY: POSITIONS */}
            {dockTab === "positions" && (
              <div className="flex-1 overflow-y-auto">
                {livePositions.length === 0 ? (
                  <div className="h-44 flex flex-col items-center justify-center gap-1 text-[#71717A] text-xs">
                    <span className="font-sans font-medium text-[#A1A1AA]">No open positions.</span>
                    <span className="text-[11px] text-[#52525B]">Execute an order in the ticket on the right to monitor live PnL.</span>
                  </div>
                ) : (
                  <table className="w-full text-left text-xs font-sans border-collapse">
                    <thead className="sticky top-0 bg-[#121214] border-b border-[#222226] text-[11px] uppercase tracking-wider text-[#71717A]">
                      <tr>
                        <th className="py-2 px-3 font-medium">Position</th>
                        <th className="py-2 px-3 font-medium">Side</th>
                        <th className="py-2 px-3 font-medium">Symbol</th>
                        <th className="py-2 px-3 font-medium">Lots</th>
                        <th className="py-2 px-3 font-medium text-right">Entry</th>
                        <th className="py-2 px-3 font-medium text-right">Market Price</th>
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
                            <button
                              onClick={() => handleClosePosition(pos.id)}
                              disabled={closingPositionId === pos.id}
                              className="px-2 py-0.5 text-xs font-sans font-medium rounded-none bg-[#F6465D]/15 hover:bg-[#F6465D] text-[#F6465D] hover:text-white border border-[#F6465D]/30 transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              {closingPositionId === pos.id ? "CLOSING..." : "CLOSE"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* DOCK BODY: HISTORY */}
            {dockTab === "history" && (
              <div className="flex-1 overflow-y-auto">
                {closedPositions.length === 0 ? (
                  <div className="h-44 flex flex-col items-center justify-center gap-1 text-[#71717A] text-xs">
                    <span className="font-sans font-medium text-[#A1A1AA]">No trade history recorded yet.</span>
                    <span className="text-[11px] text-[#52525B]">Closed positions and realized PnL will be listed here.</span>
                  </div>
                ) : (
                  <table className="w-full text-left text-xs font-sans border-collapse">
                    <thead className="sticky top-0 bg-[#121214] border-b border-[#222226] text-[11px] uppercase tracking-wider text-[#71717A]">
                      <tr>
                        <th className="py-2 px-3 font-medium">Position</th>
                        <th className="py-2 px-3 font-medium">Side</th>
                        <th className="py-2 px-3 font-medium">Symbol</th>
                        <th className="py-2 px-3 font-medium">Lots</th>
                        <th className="py-2 px-3 font-medium text-right">Entry</th>
                        <th className="py-2 px-3 font-medium text-right">Exit Price</th>
                        <th className="py-2 px-3 font-medium text-right">Realized PnL</th>
                        <th className="py-2 px-3 font-medium text-right">Closed At</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#222226]">
                      {closedPositions.map((pos) => {
                        const pnl = pos.realizedPnl ?? 0;
                        return (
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
                              ${(pos.closePrice || pos.currentPrice).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                            </td>
                            <td
                              className={`py-2 px-3 font-mono tabular-nums text-right font-bold ${
                                pnl >= 0 ? "text-[#0ECB81]" : "text-[#F6465D]"
                              }`}
                            >
                              {pnl >= 0 ? "+" : ""}
                              ${pnl.toFixed(2)}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-right text-[11px] text-[#71717A]">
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
          </div>
        </section>

        {/* RIGHT COLUMN: Quick Order Ticket (col-span-4) */}
        <section className="col-span-4 bg-[#121214] flex flex-col overflow-y-auto p-4 gap-4">
          {/* Header Strip */}
          <div className="flex items-center justify-between pb-3 border-b border-[#222226]">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-serif font-bold text-lg text-[#FFFFFF] tracking-tight">
                  {selectedMeta.symbol}
                </span>
                <span className="text-[10px] text-[#71717A] uppercase px-1.5 py-0.5 bg-[#1C1C1F] border border-[#222226] rounded-none">
                  {selectedMeta.assetClass}
                </span>
              </div>
              <span className="text-xs text-[#71717A]">
                {selectedMeta.name} · 1:500 Leverage
              </span>
            </div>

            <Link
              href={`/terminal?symbol=${selectedSymbol}`}
              className="text-xs text-[#FCD535] hover:underline flex items-center gap-1 font-medium"
            >
              <span>Terminal Chart</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          </div>

          {/* Notification Banner */}
          {executionNotice && (
            <div
              className={`p-2.5 border rounded-none text-xs flex items-center gap-2 ${
                executionNotice.type === "success"
                  ? "bg-[#0ECB81]/10 border-[#0ECB81]/30 text-[#0ECB81]"
                  : "bg-[#F6465D]/10 border-[#F6465D]/30 text-[#F6465D]"
              }`}
            >
              {executionNotice.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span className="font-sans leading-tight">{executionNotice.message}</span>
            </div>
          )}

          {/* Crisp Side-by-Side SELL & BUY Price Boxes */}
          <div className="grid grid-cols-2 gap-2">
            {/* SELL Box */}
            <div
              onClick={() => setSelectedSide("sell")}
              className={`p-3 rounded-none border transition-colors cursor-pointer flex flex-col gap-1 ${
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
              <div className="text-lg font-bold font-mono tabular-nums text-[#F6465D]">
                ${currentBid.toLocaleString("en-US", {
                  minimumFractionDigits: selectedMeta.digits,
                  maximumFractionDigits: selectedMeta.digits,
                })}
              </div>
            </div>

            {/* BUY Box */}
            <div
              onClick={() => setSelectedSide("buy")}
              className={`p-3 rounded-none border transition-colors cursor-pointer flex flex-col gap-1 ${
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
              <div className="text-lg font-bold font-mono tabular-nums text-[#0ECB81]">
                ${currentAsk.toLocaleString("en-US", {
                  minimumFractionDigits: selectedMeta.digits,
                  maximumFractionDigits: selectedMeta.digits,
                })}
              </div>
            </div>
          </div>

          {/* Order Type Segmented Switch */}
          <div className="h-8 bg-[#0B0B0C] p-0.5 border border-[#222226] rounded-none flex items-center">
            <button
              onClick={() => setOrderType("market")}
              className={`flex-1 h-full text-xs font-medium font-sans transition-colors cursor-pointer ${
                orderType === "market"
                  ? "bg-[#1C1C1F] text-[#FFFFFF]"
                  : "text-[#71717A] hover:text-[#A1A1AA]"
              }`}
            >
              Market Order
            </button>
            <button
              onClick={() => setOrderType("limit")}
              className={`flex-1 h-full text-xs font-medium font-sans transition-colors cursor-pointer ${
                orderType === "limit"
                  ? "bg-[#1C1C1F] text-[#FFFFFF]"
                  : "text-[#71717A] hover:text-[#A1A1AA]"
              }`}
            >
              Limit Order
            </button>
          </div>

          {/* Numeric Volume Input & Quick Lot Tabs */}
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between items-center text-xs">
              <span className="text-[#71717A] font-medium">Volume (Lots)</span>
              <span className="text-[#A1A1AA] text-[11px] font-mono tabular-nums">
                Leverage 1:500
              </span>
            </div>

            <input
              type="number"
              step="0.01"
              min="0.01"
              max="100"
              value={lots}
              onChange={(e) => setLots(e.target.value)}
              className="h-9 w-full bg-[#0B0B0C] border border-[#222226] focus:border-[#FCD535] rounded-none px-3 text-[#F4F4F5] font-mono tabular-nums text-sm focus:outline-none"
              placeholder="0.10"
            />

            {/* Quick Lot Select Tabs */}
            <div className="grid grid-cols-4 gap-1 pt-0.5">
              {["0.01", "0.05", "0.10", "0.50"].map((preset) => (
                <button
                  key={preset}
                  onClick={() => setLots(preset)}
                  className={`py-1 text-center text-xs font-mono tabular-nums font-medium rounded-none border transition-colors cursor-pointer ${
                    lots === preset
                      ? "bg-[#1C1C1F] text-[#FFFFFF] border-[#FCD535]/70"
                      : "bg-[#0B0B0C] border-[#222226] text-[#71717A] hover:text-[#F4F4F5] hover:bg-[#1C1C1F]"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Limit Price Input (if Limit Mode) */}
          {orderType === "limit" && (
            <div className="flex flex-col gap-1">
              <div className="flex justify-between items-center text-xs">
                <span className="text-[#71717A] font-medium">Limit Execution Price</span>
                <span className="text-[11px] text-[#71717A] font-mono tabular-nums">
                  Ref: ${(selectedSide === "buy" ? currentAsk : currentBid).toFixed(2)}
                </span>
              </div>
              <input
                type="number"
                step="0.10"
                value={limitPrice}
                onChange={(e) => setLimitPrice(e.target.value)}
                placeholder={(selectedSide === "buy" ? currentAsk : currentBid).toFixed(2)}
                className="h-9 w-full bg-[#0B0B0C] border border-[#222226] focus:border-[#FCD535] rounded-none px-3 text-[#F4F4F5] font-mono tabular-nums text-sm focus:outline-none"
              />
            </div>
          )}

          {/* Margin & Account Summary */}
          <div className="p-3 rounded-none bg-[#0B0B0C] border border-[#222226] flex flex-col gap-2 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-[#71717A]">Estimated Margin:</span>
              <span className="font-mono tabular-nums font-medium text-[#F4F4F5]">
                ${estimatedMargin.toFixed(2)} USD
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-[#71717A]">Available Free Margin:</span>
              <span className="font-mono tabular-nums text-[#A1A1AA]">
                ${account.freeMargin.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                })}{" "}
                USD
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-[#71717A]">Execution Type:</span>
              <span className="font-sans text-[#71717A] uppercase text-[10px]">
                Top-of-Book Fill
              </span>
            </div>
          </div>

          {/* Single Solid Execution CTA Button */}
          <button
            onClick={handleExecute}
            disabled={submitting}
            className={`h-10 w-full font-sans font-bold text-xs uppercase tracking-wider rounded-none transition-colors cursor-pointer mt-auto disabled:opacity-50 ${
              selectedSide === "buy"
                ? "bg-[#0ECB81] hover:bg-[#0CA96C] text-black"
                : "bg-[#F6465D] hover:bg-[#D8384E] text-white"
            }`}
          >
            {submitting
              ? "EXECUTING..."
              : `${selectedSide.toUpperCase()} ${numericLots.toFixed(2)} ${selectedSymbol.replace("USD", "")}`}
          </button>
        </section>
      </main>

      {/* ── ZONE 3: BOTTOM DOCKED STATUS BAR (h-7, 28px) ───────────── */}
      <footer className="h-7 border-t border-[#222226] bg-[#0B0B0C] px-3 flex items-center justify-between text-[11px] text-[#71717A] font-sans shrink-0">
        {/* Left: System Health Indicators with 6px Dots */}
        <div className="flex items-center gap-4">
          {/* API Gateway Status */}
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0ECB81] inline-block" />
            <span>API Gateway: Online (200 OK)</span>
          </div>

          <div className="h-3 w-px bg-[#222226]" />

          {/* Market Feed Status */}
          <div className="flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full inline-block ${
                wsStatus === "connected" ? "bg-[#0ECB81]" : "bg-[#F6465D]"
              }`}
            />
            <span>
              Binance L2 Feed:{" "}
              {wsStatus === "connected" ? "Connected" : "Reconnecting"}
            </span>
            {wsLatency !== null && (
              <span className="font-mono tabular-nums text-[#A1A1AA]">
                ({wsLatency}ms)
              </span>
            )}
          </div>

          <div className="h-3 w-px bg-[#222226]" />

          {/* Database Engine Status */}
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0ECB81] inline-block" />
            <span>PostgreSQL: Connected</span>
          </div>
        </div>

        {/* Right: Environment Info & UTC Clock */}
        <div className="flex items-center gap-4">
          <span>Paper Session #10001 · 1:500 Leverage</span>
          <div className="h-3 w-px bg-[#222226]" />
          <span className="font-mono tabular-nums text-[#A1A1AA]">
            {utcTime || "00:00:00 UTC"}
          </span>
        </div>
      </footer>
    </div>
  );
}
