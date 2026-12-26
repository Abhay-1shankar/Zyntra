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
  status: "pending" | "filled" | "rejected" | "cancelled";
  marginUsed: number;
  errorMessage?: string;
  createdAt: number;
}

export interface LiveTradeNotification {
  id: string;
  kind: "sl" | "tp" | "limit_fill" | "stop_out";
  text: string;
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

export interface RawOrderPayload {
  id: number | string;
  client_order_id?: string | null;
  symbol?: string;
  side?: string;
  order_type?: string;
  orderType?: string;
  lots?: number | string;
  requested_price?: number | string | null;
  requestedPrice?: number | string | null;
  fill_price?: number | string | null;
  fillPrice?: number | string | null;
  stop_loss?: number | string | null;
  stopLoss?: number | string | null;
  take_profit?: number | string | null;
  takeProfit?: number | string | null;
  status?: string;
  margin_used?: number | string;
  marginUsed?: number | string;
  created_at?: string;
  createdAt?: number | string;
}

export interface RawPositionPayload {
  id: number;
  account_id?: number;
  accountId?: number;
  clerk_user_id?: string;
  clerkUserId?: string;
  order_id?: number;
  orderId?: number;
  symbol?: string;
  side?: string;
  lots?: number | string;
  entry_price?: number | string;
  entryPrice?: number | string;
  current_price?: number | string;
  currentPrice?: number | string;
  stop_loss?: number | string | null;
  stopLoss?: number | string | null;
  take_profit?: number | string | null;
  takeProfit?: number | string | null;
  margin_used?: number | string;
  marginUsed?: number | string;
  unrealized_pnl?: number | string;
  unrealizedPnl?: number | string;
  realized_pnl?: number | string | null;
  realizedPnl?: number | string | null;
  close_price?: number | string | null;
  closePrice?: number | string | null;
  closed_reason?: string | null;
  closedReason?: string | null;
  is_open?: boolean;
  isOpen?: boolean;
  opened_at?: string;
  openedAt?: string;
  closed_at?: string | null;
  closedAt?: string | null;
}

export interface RawAccountSyncPayload extends Partial<AccountState> {
  used_margin?: number | string;
  free_margin?: number | string;
}

export interface LimitOrderFilledEventPayload {
  order: RawOrderPayload;
  position: RawPositionPayload;
  account: {
    balance: number;
    equity: number;
    used_margin: number;
    free_margin: number;
  };
}

export function normalizeOrder(raw: RawOrderPayload): OrderItem {
  return {
    id: raw.client_order_id || String(raw.id),
    serverId: typeof raw.id === "number" ? raw.id : undefined,
    symbol: (raw.symbol || "").toUpperCase(),
    side: (raw.side || "buy").toLowerCase() as "buy" | "sell",
    orderType: (raw.order_type || raw.orderType || "market").toLowerCase() as "market" | "limit",
    lots: Number(raw.lots ?? 0),
    requestedPrice:
      raw.requested_price !== undefined && raw.requested_price !== null
        ? Number(raw.requested_price)
        : raw.requestedPrice !== undefined && raw.requestedPrice !== null
        ? Number(raw.requestedPrice)
        : undefined,
    fillPrice:
      raw.fill_price !== undefined && raw.fill_price !== null
        ? Number(raw.fill_price)
        : raw.fillPrice !== undefined && raw.fillPrice !== null
        ? Number(raw.fillPrice)
        : undefined,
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
    status: (raw.status || "pending").toLowerCase() as OrderItem["status"],
    marginUsed: Number(raw.margin_used ?? raw.marginUsed ?? 0),
    createdAt: raw.created_at ? new Date(raw.created_at).getTime() : Number(raw.createdAt ?? Date.now()),
  };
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

export function normalizePosition(raw: RawPositionPayload): PositionItem {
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
  liveNotification: LiveTradeNotification | null;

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
      status?: string;
      requested_price?: number | null;
      fill_price?: number | null;
      stop_loss?: number | null;
      take_profit?: number | null;
      margin_used: number;
      balance: number;
      equity: number;
      used_margin: number;
      free_margin: number;
      position_id?: number | null;
    }
  ) => void;

  rejectOptimisticOrder: (clientOrderId: string, errorMessage: string) => void;
  cancelOrderLocally: (
    orderId: number,
    accountData: { balance: number; equity: number; used_margin: number; free_margin: number }
  ) => void;
  handleLimitOrderFilledEvent: (payload: LimitOrderFilledEventPayload) => void;
  syncAccount: (data: RawAccountSyncPayload) => void;
  setOrdersHistory: (orders: RawOrderPayload[]) => void;

  // Position Lifecycle Actions
  setOpenPositions: (positions: RawPositionPayload[]) => void;
  setClosedPositions: (positions: RawPositionPayload[]) => void;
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
      closedReason?: string;
    },
    notifyLiveTrigger?: boolean
  ) => void;
  clearLiveNotification: () => void;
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
  liveNotification: null,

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

  upsertCandle: (symbol, candle) =>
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

    const notional = params.lots * estPrice * getMultiplier(cleanSym);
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
      const targetOrder = state.orders.find((o) => o.id === clientOrderId);
      const isPending = (serverData.status || "filled").toLowerCase() === "pending";
      const updatedOrders = state.orders.map((o) =>
        o.id === clientOrderId
          ? {
              ...o,
              serverId: serverData.id,
              status: isPending ? ("pending" as const) : ("filled" as const),
              requestedPrice:
                serverData.requested_price !== undefined && serverData.requested_price !== null
                  ? Number(serverData.requested_price)
                  : o.requestedPrice,
              fillPrice:
                !isPending && serverData.fill_price !== undefined && serverData.fill_price !== null
                  ? Number(serverData.fill_price)
                  : undefined,
              marginUsed: serverData.margin_used,
            }
          : o
      );

      // Create new open position only when immediately filled
      let nextOpenPositions = state.openPositions;
      if (targetOrder && !isPending && serverData.fill_price != null) {
        const fillPx = Number(serverData.fill_price);
        const newPos: PositionItem = {
          id: serverData.position_id || Date.now(),
          accountId: 1,
          clerkUserId: "",
          orderId: serverData.id,
          symbol: targetOrder.symbol,
          side: targetOrder.side,
          lots: targetOrder.lots,
          entryPrice: fillPx,
          currentPrice: fillPx,
          stopLoss:
            serverData.stop_loss !== undefined && serverData.stop_loss !== null
              ? Number(serverData.stop_loss)
              : targetOrder.stopLoss,
          takeProfit:
            serverData.take_profit !== undefined && serverData.take_profit !== null
              ? Number(serverData.take_profit)
              : targetOrder.takeProfit,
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

  syncAccount: (data: RawAccountSyncPayload) =>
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

  cancelOrderLocally: (orderId, accountData) => {
    set((state) => ({
      orders: state.orders.map((o) =>
        o.serverId === orderId || o.id === String(orderId)
          ? { ...o, status: "cancelled" as const }
          : o
      ),
      account: {
        ...state.account,
        balance: Number(accountData.balance),
        equity: Number(accountData.equity),
        usedMargin: Number(accountData.used_margin),
        freeMargin: Number(accountData.free_margin),
      },
    }));
  },

  handleLimitOrderFilledEvent: (payload) => {
    set((state) => {
      const normalizedOrder = normalizeOrder(payload.order);
      const normalizedPos = normalizePosition(payload.position);

      const existsOrder = state.orders.some(
        (o) =>
          (normalizedOrder.serverId && o.serverId === normalizedOrder.serverId) ||
          o.id === normalizedOrder.id
      );
      const updatedOrders = existsOrder
        ? state.orders.map((o) =>
            (normalizedOrder.serverId && o.serverId === normalizedOrder.serverId) ||
            o.id === normalizedOrder.id
              ? normalizedOrder
              : o
          )
        : [normalizedOrder, ...state.orders];

      const existsPos = state.openPositions.some((p) => p.id === normalizedPos.id);
      const nextOpenPositions = existsPos
        ? state.openPositions
        : [normalizedPos, ...state.openPositions];

      return {
        orders: updatedOrders,
        openPositions: nextOpenPositions,
        account: {
          ...state.account,
          balance: Number(payload.account.balance),
          equity: Number(payload.account.equity),
          usedMargin: Number(payload.account.used_margin),
          freeMargin: Number(payload.account.free_margin),
        },
        liveNotification: {
          id: `limit_${normalizedOrder.serverId ?? normalizedOrder.id}_${Date.now()}`,
          kind: "limit_fill",
          text: `Limit Order #${normalizedOrder.serverId ?? normalizedOrder.id} filled: ${normalizedOrder.side.toUpperCase()} ${normalizedOrder.lots.toFixed(2)} ${normalizedOrder.symbol} @ $${(normalizedOrder.fillPrice ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
        },
      };
    });
  },

  setOrdersHistory: (orders: RawOrderPayload[]) =>
    set(() => ({
      orders: Array.isArray(orders) ? orders.map(normalizeOrder) : [],
    })),

  setOpenPositions: (positions: RawPositionPayload[]) =>
    set(() => ({
      openPositions: Array.isArray(positions) ? positions.map(normalizePosition) : [],
    })),

  setClosedPositions: (positions: RawPositionPayload[]) =>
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

  closePositionLocally: (positionId, closeData, notifyLiveTrigger = false) => {
    set((state) => {
      const targetPos = state.openPositions.find((p) => p.id === positionId);
      const remainingOpen = state.openPositions.filter((p) => p.id !== positionId);

      let updatedClosed = state.closedPositions;
      if (targetPos && !state.closedPositions.some((c) => c.id === positionId)) {
        const closedEntry: PositionItem = {
          ...targetPos,
          isOpen: false,
          closePrice: closeData.closePrice,
          realizedPnl: closeData.realizedPnl,
          closedAt: closeData.closedAt,
          closedReason: closeData.closedReason ?? targetPos.closedReason,
          unrealizedPnl: 0.0,
        };
        updatedClosed = [closedEntry, ...state.closedPositions];
      }

      let nextNotification = state.liveNotification;
      if (
        notifyLiveTrigger &&
        targetPos &&
        (closeData.closedReason === "sl" ||
          closeData.closedReason === "tp" ||
          closeData.closedReason === "stop_out")
      ) {
        const label =
          closeData.closedReason === "sl"
            ? "Stop Loss Hit"
            : closeData.closedReason === "tp"
            ? "Take Profit Hit"
            : "Stop-Out Liquidation (≤50% Margin)";
        const pnlStr = `${closeData.realizedPnl >= 0 ? "+" : ""}$${closeData.realizedPnl.toFixed(2)}`;
        nextNotification = {
          id: `close_${positionId}_${Date.now()}`,
          kind: closeData.closedReason,
          text: `${label}: Position #${targetPos.orderId || positionId} (${targetPos.symbol}) closed @ $${closeData.closePrice.toLocaleString("en-US", { minimumFractionDigits: 2 })} | Realized: ${pnlStr}`,
        };
      }

      return {
        openPositions: remainingOpen,
        closedPositions: updatedClosed,
        liveNotification: nextNotification,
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

  clearLiveNotification: () => set({ liveNotification: null }),
}));
