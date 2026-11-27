/**
 * Zustand market & trading store — single source of truth for all live price data,
 * paper trading accounting, open positions, and optimistic order lifecycle.
 *
 * Optimistic UI Architecture:
 *   1. User clicks Buy/Sell → `placeOptimisticOrder` calculates estimated margin
 *      and immediately deducts it from `freeMargin`, appending a `pending` order.
 *   2. Server returns 200 OK → `confirmOrderFill` updates status to `filled`, sets
 *      the authoritative fill price, syncs account balances, and updates positions.
 *   3. Server returns error → `rejectOptimisticOrder` marks status as `rejected`
 *      and automatically rolls back the optimistic margin deduction.
 *   4. User clicks Close Position → `closePositionLocally` removes from open positions,
 *      appends to closed trade history with realized PnL, and updates balance/margin.
 */
import { create } from "zustand";

export interface Tick {
  symbol: string;
  bid: number;
  ask: number;
  mid: number;
  spread: number;
  digits: number;
  asset_class: string;
  timestamp: number;
}

export interface OHLCCandle {
  time: number; // Unix timestamp in seconds (minute-aligned)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type WsStatus = "disconnected" | "connecting" | "connected";

export interface AccountState {
  balance: number;
  equity: number;
  usedMargin: number;
  freeMargin: number;
  leverage: number;
}

export interface OrderItem {
  id: string; // client temporary ID or server order ID
  serverId?: number;
  symbol: string;
  side: "buy" | "sell";
  orderType: "market" | "limit";
  lots: number;
  requestedPrice?: number;
  fillPrice?: number;
  stopLoss?: number;
  takeProfit?: number;
  status: "pending" | "filled" | "rejected";
  marginUsed: number;
  errorMessage?: string;
  createdAt: number;
}

export interface PositionItem {
  id: number;
  accountId: number;
  clerkUserId: string;
  orderId: number;
  symbol: string;
  side: "buy" | "sell";
  lots: number;
  entryPrice: number;
  currentPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  marginUsed: number;
  unrealizedPnl: number;
  realizedPnl?: number;
  closePrice?: number;
  closedReason?: string;
  isOpen: boolean;
  openedAt: string;
  closedAt?: string;
}

export function normalizePosition(raw: any): PositionItem {
  return {
    id: raw.id,
    accountId: raw.account_id ?? raw.accountId ?? 1,
    clerkUserId: raw.clerk_user_id ?? raw.clerkUserId ?? "",
    orderId: raw.order_id ?? raw.orderId ?? raw.id ?? 0,
    symbol: (raw.symbol || "").toUpperCase(),
    side: (raw.side || "buy").toLowerCase() as "buy" | "sell",
    lots: Number(raw.lots ?? 0),
    entryPrice: Number(raw.entry_price ?? raw.entryPrice ?? 0),
    currentPrice: Number(raw.current_price ?? raw.currentPrice ?? raw.entry_price ?? raw.entryPrice ?? 0),
    stopLoss:
      raw.stop_loss !== undefined && raw.stop_loss !== null
        ? Number(raw.stop_loss)
        : raw.stopLoss !== undefined && raw.stopLoss !== null
        ? Number(raw.stopLoss)
        : undefined,
    takeProfit:
      raw.take_profit !== undefined && raw.take_profit !== null
        ? Number(raw.take_profit)
        : raw.takeProfit !== undefined && raw.takeProfit !== null
        ? Number(raw.takeProfit)
        : undefined,
    marginUsed: Number(raw.margin_used ?? raw.marginUsed ?? 0),
    unrealizedPnl: Number(raw.unrealized_pnl ?? raw.unrealizedPnl ?? 0),
    realizedPnl:
      raw.realized_pnl !== undefined && raw.realized_pnl !== null
        ? Number(raw.realized_pnl)
        : raw.realizedPnl !== undefined && raw.realizedPnl !== null
        ? Number(raw.realizedPnl)
        : undefined,
    closePrice:
      raw.close_price !== undefined && raw.close_price !== null
        ? Number(raw.close_price)
        : raw.closePrice !== undefined && raw.closePrice !== null
        ? Number(raw.closePrice)
        : undefined,
    closedReason: raw.closed_reason ?? raw.closedReason ?? undefined,
    isOpen:
      raw.is_open !== undefined
        ? Boolean(raw.is_open)
        : raw.isOpen !== undefined
        ? Boolean(raw.isOpen)
        : true,
    openedAt: raw.opened_at ?? raw.openedAt ?? new Date().toISOString(),
    closedAt: raw.closed_at ?? raw.closedAt ?? undefined,
  };
}

interface MarketState {
  // Market Data
  ticks: Record<string, Tick>;
  candles: Record<string, OHLCCandle[]>;
  wsStatus: WsStatus;
  wsLatency: number | null;
  activeSymbol: string;

  // Account, Orders & Positions
  account: AccountState;
  orders: OrderItem[];
  openPositions: PositionItem[];
  closedPositions: PositionItem[];

  // Market Actions
  setTick: (tick: Tick) => void;
  setHistoricalCandles: (symbol: string, candles: OHLCCandle[]) => void;
  upsertCandle: (symbol: string, candle: OHLCCandle, isClosed: boolean) => void;
  setWsStatus: (status: WsStatus) => void;
  setWsLatency: (ms: number) => void;
  setActiveSymbol: (symbol: string) => void;

  // Trading & Optimistic Actions
  placeOptimisticOrder: (params: {
    symbol: string;
    side: "buy" | "sell";
    orderType: "market" | "limit";
    lots: number;
    requestedPrice?: number;
    stopLoss?: number;
    takeProfit?: number;
  }) => { success: true; clientOrderId: string; marginUsed: number } | { success: false; error: string };

  confirmOrderFill: (
    clientOrderId: string,
    serverData: {
      id: number;
      fill_price: number;
      margin_used: number;
      balance: number;
      equity: number;
      used_margin: number;
      free_margin: number;
      position_id?: number;
    }
  ) => void;

  rejectOptimisticOrder: (clientOrderId: string, errorMessage: string) => void;
  syncAccount: (data: Partial<AccountState>) => void;
  setOrdersHistory: (orders: OrderItem[]) => void;

  // Position Lifecycle Actions
  setOpenPositions: (positions: PositionItem[]) => void;
  setClosedPositions: (positions: PositionItem[]) => void;
  updatePositionRiskLocally: (positionId: number, risk: { stopLoss?: number; takeProfit?: number }) => void;
  closePositionLocally: (
    positionId: number,
    closeData: {
      closePrice: number;
      realizedPnl: number;
      marginReleased: number;
      newBalance: number;
      newEquity: number;
      newUsedMargin: number;
      newFreeMargin: number;
      closedAt: string;
    }
  ) => void;
}

const MAX_CANDLE_HISTORY = 300;

export const useMarketStore = create<MarketState>((set, get) => ({
  // Initial Market State
  ticks: {
    BTCUSD: { symbol: "BTCUSD", bid: 69420.0, ask: 69420.5, mid: 69420.25, spread: 0.5, digits: 2, asset_class: "crypto", timestamp: Date.now() },
    ETHUSD: { symbol: "ETHUSD", bid: 2510.0, ask: 2510.4, mid: 2510.2, spread: 0.4, digits: 2, asset_class: "crypto", timestamp: Date.now() },
    XAUUSD: { symbol: "XAUUSD", bid: 2684.0, ask: 2684.35, mid: 2684.18, spread: 0.35, digits: 2, asset_class: "commodities", timestamp: Date.now() },
    EURUSD: { symbol: "EURUSD", bid: 1.0542, ask: 1.05432, mid: 1.05426, spread: 0.00012, digits: 5, asset_class: "forex", timestamp: Date.now() },
    US500: { symbol: "US500", bid: 5980.0, ask: 5980.5, mid: 5980.25, spread: 0.5, digits: 2, asset_class: "indices", timestamp: Date.now() },
  },
  candles: {},
  wsStatus: "disconnected",
  wsLatency: null,
  activeSymbol: "BTCUSD",

  // Initial Account & Positions State ($10,000 standard demo paper balance)
  account: {
    balance: 10000,
    equity: 10000,
    usedMargin: 0,
    freeMargin: 10000,
    leverage: 500,
  },
  orders: [],
  openPositions: [],
  closedPositions: [],

  // Market Actions
  setTick: (tick) =>
    set((state) => ({
      ticks: {
        ...state.ticks,
        [tick.symbol]: tick,
      },
    })),

  setHistoricalCandles: (symbol, candles) =>
    set((state) => ({
      candles: {
        ...state.candles,
        [symbol]: candles.slice(-MAX_CANDLE_HISTORY),
      },
    })),

  upsertCandle: (symbol, candle, isClosed) =>
    set((state) => {
      const existing = state.candles[symbol] || [];
      const len = existing.length;

      if (len === 0) {
        return {
          candles: {
            ...state.candles,
            [symbol]: [candle],
          },
        };
      }

      const last = existing[len - 1];

      if (last.time === candle.time) {
        const updated = [...existing];
        updated[len - 1] = candle;
        return {
          candles: {
            ...state.candles,
            [symbol]: updated,
          },
        };
      } else if (candle.time > last.time) {
        const nextList = [...existing, candle];
        if (nextList.length > MAX_CANDLE_HISTORY) {
          nextList.shift();
        }
        return {
          candles: {
            ...state.candles,
            [symbol]: nextList,
          },
        };
      }

      return state;
    }),

  setWsStatus: (status) => set({ wsStatus: status }),
  setWsLatency: (latency) => set({ wsLatency: latency }),
  setActiveSymbol: (symbol) => set({ activeSymbol: symbol }),

  // Optimistic UI Order Submission
  placeOptimisticOrder: (params) => {
    const state = get();
    const cleanSym = params.symbol.toUpperCase();

    let estPrice = params.requestedPrice;
    if (!estPrice) {
      const tick = state.ticks[cleanSym];
      if (tick) {
        estPrice = params.side === "buy" ? tick.ask : tick.bid;
      } else {
        estPrice = cleanSym === "BTCUSD" ? 69420.5 : 2510.5;
      }
    }

    const notional = params.lots * estPrice;
    const estMargin = Number((notional / state.account.leverage).toFixed(4));

    if (state.account.freeMargin < estMargin) {
      return {
        success: false,
        error: `Insufficient free margin. Required: $${estMargin.toFixed(2)}, Available: $${state.account.freeMargin.toFixed(2)}`,
      };
    }

    const clientOrderId = `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const optimisticOrder: OrderItem = {
      id: clientOrderId,
      symbol: cleanSym,
      side: params.side,
      orderType: params.orderType,
      lots: params.lots,
      requestedPrice: params.requestedPrice || estPrice,
      stopLoss: params.stopLoss,
      takeProfit: params.takeProfit,
      status: "pending",
      marginUsed: estMargin,
      createdAt: Date.now(),
    };

    // Deduct margin optimistically from freeMargin
    set((s) => ({
      account: {
        ...s.account,
        usedMargin: Number((s.account.usedMargin + estMargin).toFixed(2)),
        freeMargin: Number((s.account.freeMargin - estMargin).toFixed(2)),
      },
      orders: [optimisticOrder, ...s.orders],
    }));

    return {
      success: true,
      clientOrderId,
      marginUsed: estMargin,
    };
  },

  // Authoritative server reconciliation
  confirmOrderFill: (clientOrderId, serverData) => {
    set((state) => {
      const filledOrder = state.orders.find((o) => o.id === clientOrderId);
      const updatedOrders = state.orders.map((o) =>
        o.id === clientOrderId
          ? {
              ...o,
              serverId: serverData.id,
              status: "filled" as const,
              fillPrice: serverData.fill_price,
              marginUsed: serverData.margin_used,
            }
          : o
      );

      // Create new open position
      let nextOpenPositions = state.openPositions;
      if (filledOrder) {
        const newPos: PositionItem = {
          id: serverData.position_id || Date.now(),
          accountId: 1,
          clerkUserId: "",
          orderId: serverData.id,
          symbol: filledOrder.symbol,
          side: filledOrder.side,
          lots: filledOrder.lots,
          entryPrice: serverData.fill_price,
          currentPrice: serverData.fill_price,
          marginUsed: serverData.margin_used,
          unrealizedPnl: 0.0,
          isOpen: true,
          openedAt: new Date().toISOString(),
        };
        nextOpenPositions = [newPos, ...state.openPositions];
      }

      return {
        account: {
          balance: serverData.balance,
          equity: serverData.equity,
          usedMargin: serverData.used_margin,
          freeMargin: serverData.free_margin,
          leverage: state.account.leverage,
        },
        orders: updatedOrders,
        openPositions: nextOpenPositions,
      };
    });
  },

  // Rollback on rejection or server error
  rejectOptimisticOrder: (clientOrderId, errorMessage) => {
    set((state) => {
      const order = state.orders.find((o) => o.id === clientOrderId);
      const rollbackMargin = order ? order.marginUsed : 0;

      return {
        account: {
          ...state.account,
          usedMargin: Math.max(0, Number((state.account.usedMargin - rollbackMargin).toFixed(2))),
          freeMargin: Number((state.account.freeMargin + rollbackMargin).toFixed(2)),
        },
        orders: state.orders.map((o) =>
          o.id === clientOrderId
            ? { ...o, status: "rejected" as const, errorMessage }
            : o
        ),
      };
    });
  },

  syncAccount: (data: any) =>
    set((state) => ({
      account: {
        balance: data.balance !== undefined ? Number(data.balance) : state.account.balance,
        equity: data.equity !== undefined ? Number(data.equity) : state.account.equity,
        usedMargin:
          data.used_margin !== undefined
            ? Number(data.used_margin)
            : data.usedMargin !== undefined
            ? Number(data.usedMargin)
            : state.account.usedMargin,
        freeMargin:
          data.free_margin !== undefined
            ? Number(data.free_margin)
            : data.freeMargin !== undefined
            ? Number(data.freeMargin)
            : state.account.freeMargin,
        leverage: data.leverage !== undefined ? Number(data.leverage) : state.account.leverage,
      },
    })),

  setOrdersHistory: (orders) =>
    set(() => ({
      orders,
    })),

  setOpenPositions: (positions: any[]) =>
    set(() => ({
      openPositions: Array.isArray(positions) ? positions.map(normalizePosition) : [],
    })),

  setClosedPositions: (positions: any[]) =>
    set(() => ({
      closedPositions: Array.isArray(positions) ? positions.map(normalizePosition) : [],
    })),

  updatePositionRiskLocally: (positionId, risk) => {
    set((state) => ({
      openPositions: state.openPositions.map((pos) =>
        pos.id === positionId
          ? {
              ...pos,
              stopLoss: risk.stopLoss !== undefined ? risk.stopLoss : pos.stopLoss,
              takeProfit: risk.takeProfit !== undefined ? risk.takeProfit : pos.takeProfit,
            }
          : pos
      ),
    }));
  },

  closePositionLocally: (positionId, closeData) => {
    set((state) => {
      const targetPos = state.openPositions.find((p) => p.id === positionId);
      const remainingOpen = state.openPositions.filter((p) => p.id !== positionId);

      let updatedClosed = state.closedPositions;
      if (targetPos) {
        const closedEntry: PositionItem = {
          ...targetPos,
          isOpen: false,
          closePrice: closeData.closePrice,
          realizedPnl: closeData.realizedPnl,
          closedAt: closeData.closedAt,
          unrealizedPnl: 0.0,
        };
        updatedClosed = [closedEntry, ...state.closedPositions];
      }

      return {
        openPositions: remainingOpen,
        closedPositions: updatedClosed,
        account: {
          ...state.account,
          balance: closeData.newBalance,
          equity: closeData.newEquity,
          usedMargin: closeData.newUsedMargin,
          freeMargin: closeData.newFreeMargin,
        },
      };
    });
  },
}));
