"""
Order Execution Service for Institutional Paper Trading.

Performs core margin checking, price discovery via the Binance live proxy,
order persistence, and position allocation within an atomic database transaction.
"""

from datetime import datetime, timezone
from decimal import Decimal
import logging
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.engine.binance_proxy import get_latest_snapshot
from app.models.account import TradingAccount
from app.models.order import Order, OrderSide, OrderStatus, OrderType
from app.models.position import Position
from app.models.user import User
from app.schemas.order import OrderExecuteRequest, OrderExecuteResponse

logger = logging.getLogger("zyntra.order_service")

# Default fallback quotes if upstream WebSocket has not yet ticked
FALLBACK_PRICES = {
    "BTCUSD": {"bid": Decimal("69420.00"), "ask": Decimal("69420.50")},
    "ETHUSD": {"bid": Decimal("2510.00"), "ask": Decimal("2510.50")},
}


async def get_or_create_account(
    session: AsyncSession,
    clerk_user_id: str,
    email: Optional[str] = None,
) -> TradingAccount:
    """
    Retrieves the user's trading account, auto-provisioning a $10,000 demo
    account and User record if this is the user's first trade.
    """
    # 1. Ensure User entity exists to satisfy foreign key constraints
    user_stmt = select(User).where(User.clerk_user_id == clerk_user_id)
    user_res = await session.execute(user_stmt)
    user = user_res.scalars().first()

    if not user:
        user_email = email or f"{clerk_user_id}@zyntra.io"
        user = User(
            clerk_user_id=clerk_user_id,
            email=user_email,
            display_name="Trader",
        )
        session.add(user)
        await session.flush()
        logger.info(f"Provisioned new user record for {clerk_user_id}")

    # 2. Retrieve or create TradingAccount
    acct_stmt = select(TradingAccount).where(TradingAccount.clerk_user_id == clerk_user_id)
    acct_res = await session.execute(acct_stmt)
    account = acct_res.scalars().first()

    if not account:
        account = TradingAccount(
            clerk_user_id=clerk_user_id,
            account_type="Raw Spread",
            currency="USD",
            leverage=500,  # 1:500 institutional leverage
            balance=Decimal("10000.00"),
            equity=Decimal("10000.00"),
            used_margin=Decimal("0.00"),
        )
        session.add(account)
        await session.flush()
        logger.info(f"Provisioned new $10,000 trading account for {clerk_user_id}")
    else:
        logger.info(
            f"Retrieved existing trading account #{account.id} for {clerk_user_id} "
            f"(Balance: ${account.balance:,.2f}, Used Margin: ${account.used_margin:,.2f}) — no balance reset."
        )

    return account


def _resolve_market_price(symbol: str, side: str) -> Decimal:
    """Resolves execution fill price from the live Binance proxy or fallback."""
    clean_sym = symbol.upper()
    snap = get_latest_snapshot(clean_sym)

    if snap:
        if side.lower() == "buy":
            return Decimal(str(snap.get("ask", 69420.50)))
        return Decimal(str(snap.get("bid", 69420.00)))

    # Fallback to base instrument quote if proxy hasn't ticked
    defaults = FALLBACK_PRICES.get(clean_sym, {"bid": Decimal("100.00"), "ask": Decimal("100.05")})
    return defaults["ask"] if side.lower() == "buy" else defaults["bid"]


async def execute_order(
    session: AsyncSession,
    clerk_user_id: str,
    request: OrderExecuteRequest,
    email: Optional[str] = None,
) -> OrderExecuteResponse:
    """
    Executes a market order:
      1. Resolves authoritative market price from Binance proxy.
      2. Computes margin requirement: (Lots * Price) / Leverage.
      3. Validates Free Margin >= Required Margin.
      4. Saves Order and Position to PostgreSQL in an atomic commit.
      5. Deducts used margin from account balance.
    """
    clean_sym = request.symbol.upper()
    side_lower = request.side.lower()
    order_type_lower = request.order_type.lower()

    # 1. Fetch or create trading account
    account = await get_or_create_account(session, clerk_user_id, email)

    # 2. Determine execution price
    if order_type_lower == "market":
        fill_price = _resolve_market_price(clean_sym, side_lower)
    else:
        # Limit order: uses user requested price
        if not request.requested_price or request.requested_price <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Limit orders require a valid requested_price.",
            )
        fill_price = request.requested_price

    # 3. Validate Stop Loss (SL) and Take Profit (TP) if supplied
    sl = request.stop_loss
    tp = request.take_profit

    if side_lower == "buy":
        if sl is not None and sl >= fill_price:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Stop Loss for BUY (${sl:,.2f}) must be strictly below execution price (${fill_price:,.2f}).",
            )
        if tp is not None and tp <= fill_price:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Take Profit for BUY (${tp:,.2f}) must be strictly above execution price (${fill_price:,.2f}).",
            )
    else:  # sell
        if sl is not None and sl <= fill_price:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Stop Loss for SELL (${sl:,.2f}) must be strictly above execution price (${fill_price:,.2f}).",
            )
        if tp is not None and tp >= fill_price:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Take Profit for SELL (${tp:,.2f}) must be strictly below execution price (${fill_price:,.2f}).",
            )

    # 4. Calculate margin requirement
    notional_value = request.lots * fill_price
    leverage = Decimal(str(account.leverage))
    margin_required = round(notional_value / leverage, 4)

    # 5. Check available free margin
    free_margin = account.balance - account.used_margin
    if free_margin < margin_required:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Insufficient free margin. Required: ${float(margin_required):,.2f}, "
                f"Available: ${float(free_margin):,.2f} (Balance: ${float(account.balance):,.2f})"
            ),
        )

    # 6. Create Order record
    now = datetime.now(timezone.utc)
    order = Order(
        account_id=account.id,  # type: ignore
        clerk_user_id=clerk_user_id,
        symbol=clean_sym,
        side=OrderSide.BUY if side_lower == "buy" else OrderSide.SELL,
        order_type=OrderType.MARKET if order_type_lower == "market" else OrderType.LIMIT,
        status=OrderStatus.FILLED,
        lots=request.lots,
        requested_price=request.requested_price or fill_price,
        fill_price=fill_price,
        stop_loss=sl,
        take_profit=tp,
        margin_used=margin_required,
        client_order_id=request.client_order_id,
        created_at=now,
        filled_at=now,
    )
    session.add(order)
    await session.flush()  # Generates order.id

    # 7. Create Position record for portfolio tracking
    position = Position(
        account_id=account.id,  # type: ignore
        clerk_user_id=clerk_user_id,
        order_id=order.id,  # type: ignore
        symbol=clean_sym,
        side=OrderSide.BUY if side_lower == "buy" else OrderSide.SELL,
        lots=request.lots,
        entry_price=fill_price,
        current_price=fill_price,
        stop_loss=sl,
        take_profit=tp,
        margin_used=margin_required,
        unrealized_pnl=Decimal("0.00"),
        is_open=True,
        opened_at=now,
    )
    session.add(position)

    # 8. Update account margin
    account.used_margin += margin_required
    account.updated_at = now
    session.add(account)

    await session.commit()
    await session.refresh(order)
    await session.refresh(account)

    new_free_margin = float(account.balance - account.used_margin)

    logger.info(
        f"Order #{order.id} FILLED: {order.side.value.upper()} {order.lots} {order.symbol} @ "
        f"${float(fill_price):,.2f} | Margin: ${float(margin_required):,.2f} | User: {clerk_user_id}"
    )

    return OrderExecuteResponse(
        id=order.id,  # type: ignore
        position_id=position.id,  # type: ignore
        client_order_id=order.client_order_id,
        symbol=order.symbol,
        side=order.side.value,
        order_type=order.order_type.value,
        status=order.status.value,
        lots=float(order.lots),
        fill_price=float(fill_price),
        stop_loss=float(sl) if sl is not None else None,
        take_profit=float(tp) if tp is not None else None,
        margin_used=float(margin_required),
        balance=float(account.balance),
        equity=float(account.equity),
        used_margin=float(account.used_margin),
        free_margin=new_free_margin,
        created_at=order.created_at.isoformat(),
        filled_at=order.filled_at.isoformat() if order.filled_at else None,
    )

