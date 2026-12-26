"""
Orders REST API Endpoints.

Protected routes for trade execution and paper trading account management.
All endpoints require a valid Clerk Bearer JWT token.
"""

from typing import List, Optional
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.core.database import get_session
from app.core.security import verify_clerk_token
from app.models.order import Order
from app.schemas.order import (
    AccountSummaryResponse,
    OrderExecuteRequest,
    OrderExecuteResponse,
)
from app.services.order_service import cancel_order, execute_order, get_or_create_account

router = APIRouter(prefix="/orders", tags=["Orders"])


@router.post("/execute", response_model=OrderExecuteResponse)
async def execute_trade(
    request: OrderExecuteRequest,
    session: AsyncSession = Depends(get_session),
    token: dict = Depends(verify_clerk_token),
) -> OrderExecuteResponse:
    """
    Execute a new paper trade order.
    Validates user available margin, captures the live fill price,
    records the order and position, and returns the filled order state.
    """
    clerk_user_id = token["sub"]
    email = token.get("email") or token.get("primary_email_address")

    return await execute_order(
        session=session,
        clerk_user_id=clerk_user_id,
        request=request,
        email=email,
    )


@router.get("/account", response_model=AccountSummaryResponse)
async def get_account_summary(
    session: AsyncSession = Depends(get_session),
    token: dict = Depends(verify_clerk_token),
) -> AccountSummaryResponse:
    """Returns the authenticated user's balance, equity, and margin metrics."""
    clerk_user_id = token["sub"]
    email = token.get("email") or token.get("primary_email_address")

    account = await get_or_create_account(session, clerk_user_id, email)
    free_margin = float(account.balance - account.used_margin)

    return AccountSummaryResponse(
        clerk_user_id=account.clerk_user_id,
        account_type=account.account_type,
        currency=account.currency,
        leverage=account.leverage,
        balance=float(account.balance),
        equity=float(account.equity),
        used_margin=float(account.used_margin),
        free_margin=free_margin,
    )


@router.post("/{order_id}/cancel", response_model=OrderExecuteResponse)
async def cancel_pending_order(
    order_id: int,
    session: AsyncSession = Depends(get_session),
    token: dict = Depends(verify_clerk_token),
) -> OrderExecuteResponse:
    """Cancels a resting pending Limit order and releases its reserved margin."""
    clerk_user_id = token["sub"]
    return await cancel_order(
        session=session,
        clerk_user_id=clerk_user_id,
        order_id=order_id,
    )


@router.get("/history", response_model=List[OrderExecuteResponse])
async def get_order_history(
    limit: int = 50,
    session: AsyncSession = Depends(get_session),
    token: dict = Depends(verify_clerk_token),
) -> List[OrderExecuteResponse]:
    """Returns the authenticated user's recent order history."""
    clerk_user_id = token["sub"]

    stmt = (
        select(Order)
        .where(Order.clerk_user_id == clerk_user_id)
        .order_by(Order.created_at.desc())
        .limit(limit)
    )
    res = await session.execute(stmt)
    orders = res.scalars().all()

    account = await get_or_create_account(session, clerk_user_id)
    free_margin = float(account.balance - account.used_margin)

    return [
        OrderExecuteResponse(
            id=o.id,  # type: ignore
            client_order_id=o.client_order_id,
            symbol=o.symbol,
            side=o.side.value,
            order_type=o.order_type.value,
            status=o.status.value,
            lots=float(o.lots),
            requested_price=float(o.requested_price) if o.requested_price is not None else None,
            fill_price=float(o.fill_price) if o.fill_price is not None else None,
            stop_loss=float(o.stop_loss) if o.stop_loss is not None else None,
            take_profit=float(o.take_profit) if o.take_profit is not None else None,
            margin_used=float(o.margin_used),
            balance=float(account.balance),
            equity=float(account.equity),
            used_margin=float(account.used_margin),
            free_margin=free_margin,
            created_at=o.created_at.isoformat(),
            filled_at=o.filled_at.isoformat() if o.filled_at else None,
        )
        for o in orders
    ]

