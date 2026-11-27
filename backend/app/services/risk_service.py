"""
Risk Management Engine for Institutional Paper Trading.

Monitors live price ticks against active positions, automatically triggering
atomic Stop Loss (SL) or Take Profit (TP) market closures when triggers are crossed.
"""

from datetime import datetime, timezone
from decimal import Decimal
import logging
from typing import List

from sqlmodel import select

from app.core.database import async_session_factory
from app.models.account import TradingAccount
from app.models.order import OrderSide
from app.models.position import Position
from app.services.position_service import _get_multiplier

logger = logging.getLogger("zyntra.risk_service")


async def evaluate_positions_sl_tp(symbol: str, bid: Decimal, ask: Decimal) -> List[int]:
    """
    Evaluates all active open positions for the given symbol against the incoming
    Bid/Ask prices. Atomically closes any position that breaches its SL or TP.
    Returns the list of closed position IDs.
    """
    clean_sym = symbol.upper()
    mult = _get_multiplier(clean_sym)
    closed_position_ids: List[int] = []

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
                        exit_price = pos.stop_loss
                    elif pos.take_profit is not None and bid >= pos.take_profit:
                        trigger_reason = "tp"
                        exit_price = pos.take_profit
                else:
                    # Short position: exits at current Ask
                    if pos.stop_loss is not None and ask >= pos.stop_loss:
                        trigger_reason = "sl"
                        exit_price = pos.stop_loss
                    elif pos.take_profit is not None and ask <= pos.take_profit:
                        trigger_reason = "tp"
                        exit_price = pos.take_profit

                if trigger_reason and exit_price is not None:
                    # Calculate realized PnL
                    if pos.side == OrderSide.BUY:
                        realized_pnl = (exit_price - pos.entry_price) * pos.lots * mult
                    else:
                        realized_pnl = (pos.entry_price - exit_price) * pos.lots * mult

                    # Fetch user account
                    acct_stmt = select(TradingAccount).where(TradingAccount.id == pos.account_id)
                    acct_res = await session.execute(acct_stmt)
                    account = acct_res.scalars().first()

                    margin_released = pos.margin_used
                    if account:
                        account.used_margin = max(Decimal("0.00"), account.used_margin - margin_released)
                        account.balance += realized_pnl
                        account.equity = account.balance
                        account.updated_at = now
                        session.add(account)

                    # Update Position
                    pos.is_open = False
                    pos.close_price = exit_price
                    pos.closed_at = now
                    pos.closed_reason = trigger_reason
                    pos.realized_pnl = realized_pnl
                    pos.unrealized_pnl = Decimal("0.00")
                    session.add(pos)

                    closed_position_ids.append(pos.id)  # type: ignore
                    logger.info(
                        f"🚨 {trigger_reason.upper()} TRIGGERED for Position #{pos.id} ({pos.symbol} {pos.side}): "
                        f"Fill: ${exit_price:,.2f} | Realized PnL: ${realized_pnl:,.2f}"
                    )

            if closed_position_ids:
                await session.commit()

        except Exception as exc:
            logger.error(f"Error evaluating SL/TP for {clean_sym}: {exc}", exc_info=True)
            await session.rollback()

    return closed_position_ids
