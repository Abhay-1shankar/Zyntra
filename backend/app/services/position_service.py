"""
Position & Portfolio Service for Institutional Paper Trading.

Handles querying active open positions, trade history, and executing
atomic position close actions with full balance/margin settlement in PostgreSQL.
"""

from datetime import datetime, timezone
from decimal import Decimal
import logging
from typing import List, Optional

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.models.account import TradingAccount
from app.models.order import OrderSide
from app.models.position import Position
from app.schemas.position import PositionCloseResponse, PositionResponse
from app.services.order_service import _resolve_market_price, get_or_create_account

logger = logging.getLogger("zyntra.position_service")

# Contract multiplier (1 unit of base asset per 1.00 lot for crypto/equities)
CONTRACT_MULTIPLIERS = {
    "BTCUSD": Decimal("1.0"),
    "ETHUSD": Decimal("1.0"),
    "XAUUSD": Decimal("1.0"),
    "EURUSD": Decimal("100000.0"),  # Standard 100k FX lot
    "US500": Decimal("1.0"),
}


def _get_multiplier(symbol: str) -> Decimal:
    return CONTRACT_MULTIPLIERS.get(symbol.upper(), Decimal("1.0"))


async def get_open_positions(
    session: AsyncSession,
    clerk_user_id: str,
) -> List[PositionResponse]:
    """
    Returns all active open positions for the user, computing live
    unrealized PnL against the latest market prices.
    """
    stmt = (
        select(Position)
        .where(Position.clerk_user_id == clerk_user_id)
        .where(Position.is_open == True)  # noqa: E712
        .order_by(Position.opened_at.desc())
    )
    res = await session.execute(stmt)
    positions = res.scalars().all()

    result: List[PositionResponse] = []
    for pos in positions:
        sym = pos.symbol.upper()
        mult = _get_multiplier(sym)

        # For Long (BUY), mark against current Bid (exit price)
        # For Short (SELL), mark against current Ask (exit price)
        if pos.side == OrderSide.BUY:
            current_price = _resolve_market_price(sym, "sell")
            unrealized = (current_price - pos.entry_price) * pos.lots * mult
        else:
            current_price = _resolve_market_price(sym, "buy")
            unrealized = (pos.entry_price - current_price) * pos.lots * mult

        result.append(
            PositionResponse(
                id=pos.id,  # type: ignore
                account_id=pos.account_id,
                clerk_user_id=pos.clerk_user_id,
                order_id=pos.order_id,
                symbol=pos.symbol,
                side=pos.side.value if hasattr(pos.side, "value") else str(pos.side),
                lots=float(pos.lots),
                entry_price=float(pos.entry_price),
                current_price=float(current_price),
                stop_loss=float(pos.stop_loss) if pos.stop_loss is not None else None,
                take_profit=float(pos.take_profit) if pos.take_profit is not None else None,
                margin_used=float(pos.margin_used),
                unrealized_pnl=float(unrealized),
                realized_pnl=float(pos.realized_pnl) if pos.realized_pnl is not None else None,
                close_price=float(pos.close_price) if pos.close_price is not None else None,
                closed_reason=pos.closed_reason,
                is_open=pos.is_open,
                opened_at=pos.opened_at.isoformat(),
                closed_at=pos.closed_at.isoformat() if pos.closed_at else None,
            )
        )

    return result


async def get_closed_positions(
    session: AsyncSession,
    clerk_user_id: str,
    limit: int = 50,
) -> List[PositionResponse]:
    """Returns closed trade history with finalized realized PnL and exit prices."""
    stmt = (
        select(Position)
        .where(Position.clerk_user_id == clerk_user_id)
        .where(Position.is_open == False)  # noqa: E712
        .order_by(Position.closed_at.desc() if Position.closed_at is not None else Position.opened_at.desc())
        .limit(limit)
    )
    res = await session.execute(stmt)
    positions = res.scalars().all()

    return [
        PositionResponse(
            id=pos.id,  # type: ignore
            account_id=pos.account_id,
            clerk_user_id=pos.clerk_user_id,
            order_id=pos.order_id,
            symbol=pos.symbol,
            side=pos.side.value if hasattr(pos.side, "value") else str(pos.side),
            lots=float(pos.lots),
            entry_price=float(pos.entry_price),
            current_price=float(pos.close_price or pos.current_price),
            stop_loss=float(pos.stop_loss) if pos.stop_loss is not None else None,
            take_profit=float(pos.take_profit) if pos.take_profit is not None else None,
            margin_used=float(pos.margin_used),
            unrealized_pnl=0.0,
            realized_pnl=float(pos.realized_pnl or Decimal("0.00")),
            close_price=float(pos.close_price) if pos.close_price is not None else None,
            closed_reason=pos.closed_reason,
            is_open=False,
            opened_at=pos.opened_at.isoformat(),
            closed_at=pos.closed_at.isoformat() if pos.closed_at else None,
        )
        for pos in positions
    ]


async def close_position(
    session: AsyncSession,
    clerk_user_id: str,
    position_id: int,
    closed_reason: str = "manual",
) -> PositionCloseResponse:
    """
    Atomically closes an active position at current top-of-book market price:
      1. Validates ownership and active status.
      2. Resolves authoritative exit price (Bid for Long, Ask for Short).
      3. Calculates Realized PnL.
      4. Releases allocated margin back to account.
      5. Credits/debits realized PnL to account balance.
      6. Persists closed state to PostgreSQL in an atomic commit.
    """
    # 1. Fetch active position
    stmt = (
        select(Position)
        .where(Position.id == position_id)
        .where(Position.clerk_user_id == clerk_user_id)
        .where(Position.is_open == True)  # noqa: E712
    )
    res = await session.execute(stmt)
    position = res.scalars().first()

    if not position:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Active position #{position_id} not found or already closed.",
        )

    # 2. Fetch trading account
    acct_stmt = select(TradingAccount).where(TradingAccount.id == position.account_id)
    acct_res = await session.execute(acct_stmt)
    account = acct_res.scalars().first()

    if not account:
        account = await get_or_create_account(session, clerk_user_id)

    # 3. Determine authoritative exit price from Binance live proxy
    clean_sym = position.symbol.upper()
    mult = _get_multiplier(clean_sym)

    if position.side == OrderSide.BUY:
        # Closing a Long requires selling at the current Bid
        exit_price = _resolve_market_price(clean_sym, "sell")
        realized_pnl = (exit_price - position.entry_price) * position.lots * mult
    else:
        # Closing a Short requires buying at the current Ask
        exit_price = _resolve_market_price(clean_sym, "buy")
        realized_pnl = (position.entry_price - exit_price) * position.lots * mult

    now = datetime.now(timezone.utc)
    margin_released = position.margin_used

    # 4. Atomic balance & margin accounting update
    account.used_margin = max(Decimal("0.00"), account.used_margin - margin_released)
    account.balance += realized_pnl
    account.equity = account.balance  # will sync with remaining unrealized pnl
    account.updated_at = now
    session.add(account)

    # 5. Finalize Position record
    position.is_open = False
    position.close_price = exit_price
    position.closed_at = now
    position.closed_reason = closed_reason
    position.realized_pnl = realized_pnl
    position.unrealized_pnl = Decimal("0.00")
    session.add(position)

    # 6. Atomic commit
    await session.commit()
    await session.refresh(account)
    await session.refresh(position)

    new_free_margin = float(account.balance - account.used_margin)

    logger.info(
        f"Position #{position.id} closed for user {clerk_user_id}. "
        f"Exit: ${exit_price:,.2f}, PnL: ${realized_pnl:,.2f}, New Balance: ${account.balance:,.2f}"
    )

    return PositionCloseResponse(
        position_id=position.id,  # type: ignore
        symbol=position.symbol,
        side=position.side.value if hasattr(position.side, "value") else str(position.side),
        lots=float(position.lots),
        entry_price=float(position.entry_price),
        close_price=float(exit_price),
        realized_pnl=float(realized_pnl),
        margin_released=float(margin_released),
        new_balance=float(account.balance),
        new_equity=float(account.equity),
        new_used_margin=float(account.used_margin),
        new_free_margin=new_free_margin,
        closed_reason=closed_reason,
        closed_at=now.isoformat(),
    )


async def update_position_risk(
    session: AsyncSession,
    clerk_user_id: str,
    position_id: int,
    stop_loss: Optional[Decimal],
    take_profit: Optional[Decimal],
) -> PositionResponse:
    """Updates Stop Loss and/or Take Profit parameters on an active position."""
    stmt = (
        select(Position)
        .where(Position.id == position_id)
        .where(Position.clerk_user_id == clerk_user_id)
        .where(Position.is_open == True)  # noqa: E712
    )
    res = await session.execute(stmt)
    pos = res.scalars().first()

    if not pos:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Active position #{position_id} not found.",
        )

    # Validate boundaries against entry price
    if pos.side == OrderSide.BUY:
        if stop_loss is not None and stop_loss >= pos.entry_price:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Stop Loss for BUY (${stop_loss:,.2f}) must be strictly below entry price (${pos.entry_price:,.2f}).",
            )
        if take_profit is not None and take_profit <= pos.entry_price:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Take Profit for BUY (${take_profit:,.2f}) must be strictly above entry price (${pos.entry_price:,.2f}).",
            )
    else:  # SELL
        if stop_loss is not None and stop_loss <= pos.entry_price:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Stop Loss for SELL (${stop_loss:,.2f}) must be strictly above entry price (${pos.entry_price:,.2f}).",
            )
        if take_profit is not None and take_profit >= pos.entry_price:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Take Profit for SELL (${take_profit:,.2f}) must be strictly below entry price (${pos.entry_price:,.2f}).",
            )

    pos.stop_loss = stop_loss
    pos.take_profit = take_profit
    session.add(pos)
    await session.commit()
    await session.refresh(pos)

    sym = pos.symbol.upper()
    mult = _get_multiplier(sym)
    if pos.side == OrderSide.BUY:
        current_price = _resolve_market_price(sym, "sell")
        unrealized = (current_price - pos.entry_price) * pos.lots * mult
    else:
        current_price = _resolve_market_price(sym, "buy")
        unrealized = (pos.entry_price - current_price) * pos.lots * mult

    return PositionResponse(
        id=pos.id,  # type: ignore
        account_id=pos.account_id,
        clerk_user_id=pos.clerk_user_id,
        order_id=pos.order_id,
        symbol=pos.symbol,
        side=pos.side.value if hasattr(pos.side, "value") else str(pos.side),
        lots=float(pos.lots),
        entry_price=float(pos.entry_price),
        current_price=float(current_price),
        stop_loss=float(pos.stop_loss) if pos.stop_loss is not None else None,
        take_profit=float(pos.take_profit) if pos.take_profit is not None else None,
        margin_used=float(pos.margin_used),
        unrealized_pnl=float(unrealized),
        realized_pnl=None,
        close_price=None,
        closed_reason=None,
        is_open=True,
        opened_at=pos.opened_at.isoformat(),
        closed_at=None,
    )
