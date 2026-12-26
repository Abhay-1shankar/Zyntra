"""
Risk & Trigger Matching Engine for Institutional Paper Trading.

Monitors live Bid/Ask ticks against:
  1. Pending Limit Orders — executes fills when market crosses requested_price.
  2. Active Positions — automatically triggers atomic Stop Loss (SL) or Take Profit (TP)
     market closures when triggers are breached, and pushes real-time WebSocket updates
     to authenticated users.
"""

import asyncio
from datetime import datetime, timezone
from decimal import Decimal
import logging
from typing import Any, Dict, List

from sqlmodel import select

from app.core.database import async_session_factory
from app.engine.connection_mgr import connection_manager
from app.models.account import TradingAccount
from app.models.order import Order, OrderSide, OrderStatus, OrderType
from app.models.position import Position

logger = logging.getLogger("zyntra.risk_service")

STOP_OUT_MARGIN_LEVEL_PCT = Decimal("50.0")

# Per-symbol locks prevent concurrent tick tasks from double-triggering the same order/position
_symbol_locks: Dict[str, asyncio.Lock] = {}


def _get_symbol_lock(symbol: str) -> asyncio.Lock:
    lock = _symbol_locks.get(symbol)
    if lock is None:
        lock = asyncio.Lock()
        _symbol_locks[symbol] = lock
    return lock


async def evaluate_pending_limit_orders(symbol: str, bid: Decimal, ask: Decimal) -> List[int]:
    """
    Evaluates all PENDING LIMIT orders for `symbol` against live Bid/Ask ticks.
    - BUY LIMIT triggers when Ask <= requested_price (fills at Ask).
    - SELL LIMIT triggers when Bid >= requested_price (fills at Bid).
    Returns list of newly filled order IDs and notifies owners over WebSocket.
    """
    from app.services.order_service import get_contract_multiplier

    clean_sym = symbol.upper()
    mult = get_contract_multiplier(clean_sym)
    filled_order_ids: List[int] = []
    has_db_mutations = False
    ws_events: List[tuple[str, Dict[str, Any]]] = []

    async with async_session_factory() as session:
        try:
            stmt = (
                select(Order)
                .where(Order.symbol == clean_sym)
                .where(Order.order_type == OrderType.LIMIT)
                .where(Order.status == OrderStatus.PENDING)
            )
            res = await session.execute(stmt)
            pending_orders = res.scalars().all()

            if not pending_orders:
                return []

            now = datetime.now(timezone.utc)

            for order in pending_orders:
                if order.requested_price is None:
                    continue

                fill_price: Decimal | None = None
                if order.side == OrderSide.BUY and ask <= order.requested_price:
                    fill_price = ask
                elif order.side == OrderSide.SELL and bid >= order.requested_price:
                    fill_price = bid

                if fill_price is None:
                    continue

                acct_stmt = select(TradingAccount).where(TradingAccount.id == order.account_id)
                acct_res = await session.execute(acct_stmt)
                account = acct_res.scalars().first()

                leverage = Decimal(str(account.leverage)) if account else Decimal("500")
                actual_margin = round((order.lots * fill_price * mult) / leverage, 4)
                reserved_margin = order.margin_used
                margin_delta = actual_margin - reserved_margin

                if account:
                    free_margin_available = account.balance - account.used_margin
                    if margin_delta > Decimal("0.00") and free_margin_available < margin_delta:
                        account.used_margin = max(Decimal("0.00"), account.used_margin - reserved_margin)
                        account.updated_at = now
                        session.add(account)

                        order.status = OrderStatus.REJECTED
                        order.closed_at = now
                        session.add(order)
                        has_db_mutations = True
                        logger.warning(
                            f"⚠️ LIMIT ORDER #{order.id} REJECTED on fill trigger: insufficient free margin "
                            f"for delta ${margin_delta:,.2f} (Available: ${free_margin_available:,.2f})"
                        )
                        continue

                    account.used_margin = max(Decimal("0.00"), account.used_margin + margin_delta)
                    account.updated_at = now
                    session.add(account)

                order.status = OrderStatus.FILLED
                order.fill_price = fill_price
                order.filled_at = now
                order.margin_used = actual_margin
                session.add(order)
                await session.flush()

                position = Position(
                    account_id=order.account_id,
                    clerk_user_id=order.clerk_user_id,
                    order_id=order.id,  # type: ignore
                    symbol=order.symbol,
                    side=order.side,
                    lots=order.lots,
                    entry_price=fill_price,
                    current_price=fill_price,
                    stop_loss=order.stop_loss,
                    take_profit=order.take_profit,
                    margin_used=actual_margin,
                    unrealized_pnl=Decimal("0.00"),
                    is_open=True,
                    opened_at=now,
                )
                session.add(position)
                await session.flush()

                filled_order_ids.append(order.id)  # type: ignore
                has_db_mutations = True

                free_margin = float(account.balance - account.used_margin) if account else 0.0
                ws_events.append((
                    order.clerk_user_id,
                    {
                        "type": "order_filled",
                        "order": {
                            "id": order.id,
                            "client_order_id": order.client_order_id,
                            "position_id": position.id,
                            "symbol": order.symbol,
                            "side": order.side.value,
                            "order_type": order.order_type.value,
                            "status": order.status.value,
                            "lots": float(order.lots),
                            "requested_price": float(order.requested_price),
                            "fill_price": float(fill_price),
                            "stop_loss": float(order.stop_loss) if order.stop_loss is not None else None,
                            "take_profit": float(order.take_profit) if order.take_profit is not None else None,
                            "margin_used": float(actual_margin),
                            "created_at": order.created_at.isoformat(),
                            "filled_at": now.isoformat(),
                        },
                        "position": {
                            "id": position.id,
                            "account_id": position.account_id,
                            "clerk_user_id": position.clerk_user_id,
                            "order_id": order.id,
                            "symbol": position.symbol,
                            "side": position.side.value,
                            "lots": float(position.lots),
                            "entry_price": float(fill_price),
                            "current_price": float(fill_price),
                            "stop_loss": float(position.stop_loss) if position.stop_loss is not None else None,
                            "take_profit": float(position.take_profit) if position.take_profit is not None else None,
                            "margin_used": float(actual_margin),
                            "unrealized_pnl": 0.0,
                            "is_open": True,
                            "opened_at": now.isoformat(),
                        },
                        "account": {
                            "balance": float(account.balance) if account else 0.0,
                            "equity": float(account.equity) if account else 0.0,
                            "used_margin": float(account.used_margin) if account else 0.0,
                            "free_margin": free_margin,
                        },
                    },
                ))
                logger.info(
                    f"🎯 LIMIT ORDER #{order.id} FILLED: {order.side.value.upper()} {order.lots} {order.symbol} "
                    f"@ ${fill_price:,.2f} (Req: ${order.requested_price:,.2f})"
                )

            if has_db_mutations:
                await session.commit()
                for user_id, event in ws_events:
                    await connection_manager.send_user_message(user_id, event)

        except Exception as exc:
            logger.error(f"Error evaluating pending limit orders for {clean_sym}: {exc}", exc_info=True)
            await session.rollback()

    return filled_order_ids


def _compute_position_pnl(pos: Position, exit_price: Decimal) -> Decimal:
    """Computes realized or unrealized PnL for a position at `exit_price`."""
    from app.services.order_service import get_contract_multiplier

    mult = get_contract_multiplier(pos.symbol)
    if pos.side == OrderSide.BUY:
        return (exit_price - pos.entry_price) * pos.lots * mult
    return (pos.entry_price - exit_price) * pos.lots * mult


def _apply_position_close(
    session: Any,
    pos: Position,
    account: TradingAccount | None,
    exit_price: Decimal,
    trigger_reason: str,
    now: datetime,
    remaining_unrealized: Decimal = Decimal("0.00"),
) -> tuple[Decimal, Dict[str, Any]]:
    """
    Atomically marks `pos` closed, settles balance & used_margin on `account`,
    and constructs the downstream `position_closed` WebSocket payload.
    """
    realized_pnl = _compute_position_pnl(pos, exit_price)
    margin_released = pos.margin_used

    if account:
        account.used_margin = max(Decimal("0.00"), account.used_margin - margin_released)
        account.balance += realized_pnl
        account.equity = account.balance + remaining_unrealized
        account.updated_at = now
        session.add(account)

    pos.is_open = False
    pos.close_price = exit_price
    pos.closed_at = now
    pos.closed_reason = trigger_reason
    pos.realized_pnl = realized_pnl
    pos.unrealized_pnl = Decimal("0.00")
    session.add(pos)

    free_margin = float(account.balance - account.used_margin) if account else 0.0
    event = {
        "type": "position_closed",
        "position_id": pos.id,
        "order_id": pos.order_id,
        "symbol": pos.symbol,
        "side": pos.side.value if hasattr(pos.side, "value") else str(pos.side),
        "lots": float(pos.lots),
        "entry_price": float(pos.entry_price),
        "close_price": float(exit_price),
        "realized_pnl": float(realized_pnl),
        "margin_released": float(margin_released),
        "closed_reason": trigger_reason,
        "closed_at": now.isoformat(),
        "new_balance": float(account.balance) if account else 0.0,
        "new_equity": float(account.equity) if account else 0.0,
        "new_used_margin": float(account.used_margin) if account else 0.0,
        "new_free_margin": free_margin,
    }
    return realized_pnl, event


async def evaluate_positions_sl_tp(symbol: str, bid: Decimal, ask: Decimal) -> List[int]:
    """
    Evaluates all active open positions for the given symbol against the incoming
    Bid/Ask prices. Atomically closes any position that breaches its SL or TP,
    commits to PostgreSQL, and pushes a real-time `position_closed` WebSocket event.
    """
    clean_sym = symbol.upper()
    closed_position_ids: List[int] = []
    ws_events: List[tuple[str, Dict[str, Any]]] = []

    async with async_session_factory() as session:
        try:
            # Query active positions with SL or TP set
            stmt = (
                select(Position)
                .where(Position.symbol == clean_sym)
                .where(Position.is_open == True)  # noqa: E712
                .where(
                    (Position.stop_loss.is_not(None)) | (Position.take_profit.is_not(None))  # type: ignore
                )
            )
            res = await session.execute(stmt)
            positions = res.scalars().all()

            if not positions:
                return []

            now = datetime.now(timezone.utc)

            for pos in positions:
                trigger_reason: str | None = None
                exit_price: Decimal | None = None

                if pos.side == OrderSide.BUY:
                    # Long position: exits at current Bid
                    if pos.stop_loss is not None and bid <= pos.stop_loss:
                        trigger_reason = "sl"
                        exit_price = bid
                    elif pos.take_profit is not None and bid >= pos.take_profit:
                        trigger_reason = "tp"
                        exit_price = bid
                else:
                    # Short position: exits at current Ask
                    if pos.stop_loss is not None and ask >= pos.stop_loss:
                        trigger_reason = "sl"
                        exit_price = ask
                    elif pos.take_profit is not None and ask <= pos.take_profit:
                        trigger_reason = "tp"
                        exit_price = ask

                if trigger_reason and exit_price is not None:
                    acct_stmt = select(TradingAccount).where(TradingAccount.id == pos.account_id)
                    acct_res = await session.execute(acct_stmt)
                    account = acct_res.scalars().first()

                    realized_pnl, event = _apply_position_close(
                        session=session,
                        pos=pos,
                        account=account,
                        exit_price=exit_price,
                        trigger_reason=trigger_reason,
                        now=now,
                    )
                    closed_position_ids.append(pos.id)  # type: ignore
                    ws_events.append((pos.clerk_user_id, event))
                    logger.info(
                        f"🚨 {trigger_reason.upper()} TRIGGERED for Position #{pos.id} ({pos.symbol} {pos.side}): "
                        f"Fill: ${exit_price:,.2f} | Realized PnL: ${realized_pnl:,.2f}"
                    )

            if closed_position_ids:
                await session.commit()
                for user_id, event in ws_events:
                    await connection_manager.send_user_message(user_id, event)

        except Exception as exc:
            logger.error(f"Error evaluating SL/TP for {clean_sym}: {exc}", exc_info=True)
            await session.rollback()

    return closed_position_ids


async def evaluate_margin_stop_outs(symbol: str) -> List[int]:
    """
    Evaluates accounts holding open positions on `symbol` for Margin Stop-Out.
    If Margin Level = (Equity / Used Margin) * 100 <= 50.0%, liquidates the
    largest losing positions sequentially until Margin Level recovers > 50%
    or all open positions are closed.
    """
    from app.services.order_service import _resolve_market_price

    clean_sym = symbol.upper()
    liquidated_ids: List[int] = []
    ws_events: List[tuple[str, Dict[str, Any]]] = []

    async with async_session_factory() as session:
        try:
            acct_id_stmt = (
                select(Position.account_id)
                .where(Position.symbol == clean_sym)
                .where(Position.is_open == True)  # noqa: E712
                .distinct()
            )
            acct_id_res = await session.execute(acct_id_stmt)
            account_ids = list(acct_id_res.scalars().all())
            if not account_ids:
                return []

            now = datetime.now(timezone.utc)

            for account_id in account_ids:
                acct_stmt = select(TradingAccount).where(TradingAccount.id == account_id)
                acct_res = await session.execute(acct_stmt)
                account = acct_res.scalars().first()
                if not account or account.used_margin <= Decimal("0.00"):
                    continue

                pos_stmt = (
                    select(Position)
                    .where(Position.account_id == account_id)
                    .where(Position.is_open == True)  # noqa: E712
                )
                pos_res = await session.execute(pos_stmt)
                open_positions = list(pos_res.scalars().all())
                if not open_positions:
                    continue

                # Compute live mark-to-market unrealized PnL for every open position
                marked: List[tuple[Position, Decimal, Decimal]] = []
                total_unrealized = Decimal("0.00")
                for pos in open_positions:
                    exit_side = "sell" if pos.side == OrderSide.BUY else "buy"
                    mark_price = _resolve_market_price(pos.symbol, exit_side)
                    pos_pnl = _compute_position_pnl(pos, mark_price)
                    total_unrealized += pos_pnl
                    marked.append((pos, mark_price, pos_pnl))

                live_equity = account.balance + total_unrealized
                margin_level = (live_equity / account.used_margin) * Decimal("100")

                if margin_level > STOP_OUT_MARGIN_LEVEL_PCT:
                    continue

                # Sort worst losing positions first (ascending PnL)
                marked.sort(key=lambda item: item[2])
                remaining_unrealized = total_unrealized

                for pos, mark_price, pos_pnl in marked:
                    if account.used_margin <= Decimal("0.00"):
                        break
                    current_equity = account.balance + remaining_unrealized
                    current_level = (current_equity / account.used_margin) * Decimal("100")
                    if current_level > STOP_OUT_MARGIN_LEVEL_PCT:
                        break

                    remaining_unrealized -= pos_pnl
                    realized_pnl, event = _apply_position_close(
                        session=session,
                        pos=pos,
                        account=account,
                        exit_price=mark_price,
                        trigger_reason="stop_out",
                        now=now,
                        remaining_unrealized=remaining_unrealized,
                    )
                    liquidated_ids.append(pos.id)  # type: ignore
                    ws_events.append((pos.clerk_user_id, event))
                    logger.warning(
                        f"⛔ STOP-OUT LIQUIDATION for Position #{pos.id} ({pos.symbol} {pos.side}): "
                        f"Exit: ${mark_price:,.2f} | Realized PnL: ${realized_pnl:,.2f} | "
                        f"Trigger Level: {float(current_level):.2f}%"
                    )

            if liquidated_ids:
                await session.commit()
                for user_id, event in ws_events:
                    await connection_manager.send_user_message(user_id, event)

        except Exception as exc:
            logger.error(f"Error evaluating margin stop-outs for {clean_sym}: {exc}", exc_info=True)
            await session.rollback()

    return liquidated_ids


async def process_tick_triggers(symbol: str, bid: Decimal, ask: Decimal) -> None:
    """
    Serialized per-symbol tick trigger pipeline:
      1. Match resting PENDING LIMIT orders.
      2. Evaluate active SL/TP triggers.
      3. Enforce Margin Stop-Out (<= 50% margin level).
    Skips redundant overlapping ticks when an evaluation is already in-flight for `symbol`.
    """
    clean_sym = symbol.upper()
    lock = _get_symbol_lock(clean_sym)
    if lock.locked():
        return

    async with lock:
        await evaluate_pending_limit_orders(clean_sym, bid, ask)
        await evaluate_positions_sl_tp(clean_sym, bid, ask)
        await evaluate_margin_stop_outs(clean_sym)
