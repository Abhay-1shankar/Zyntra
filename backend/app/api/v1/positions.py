"""
Positions & Portfolio REST API Endpoints.

Protected routes for managing open positions, trade history, and executing
atomic position close settlements. All endpoints require Clerk Bearer JWT auth.
"""

from typing import List
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.core.security import verify_clerk_token
from app.schemas.position import (
    PositionCloseResponse,
    PositionResponse,
    PositionRiskUpdateRequest,
)
from app.services.position_service import (
    close_position,
    get_closed_positions,
    get_open_positions,
    update_position_risk,
)

router = APIRouter(prefix="/positions", tags=["Positions"])


@router.get("", response_model=List[PositionResponse])
async def list_open_positions(
    session: AsyncSession = Depends(get_session),
    token: dict = Depends(verify_clerk_token),
) -> List[PositionResponse]:
    """Returns all active open positions for the authenticated user."""
    clerk_user_id = token["sub"]
    return await get_open_positions(session, clerk_user_id)


@router.get("/history", response_model=List[PositionResponse])
async def list_trade_history(
    limit: int = 50,
    session: AsyncSession = Depends(get_session),
    token: dict = Depends(verify_clerk_token),
) -> List[PositionResponse]:
    """Returns the authenticated user's closed trade history with realized PnL."""
    clerk_user_id = token["sub"]
    return await get_closed_positions(session, clerk_user_id, limit=limit)


@router.post("/{position_id}/close", response_model=PositionCloseResponse)
async def close_open_position(
    position_id: int,
    session: AsyncSession = Depends(get_session),
    token: dict = Depends(verify_clerk_token),
) -> PositionCloseResponse:
    """
    Atomically closes an active position at the current market price,
    releases margin, settles realized PnL into the user's paper balance,
    and updates position state to closed.
    """
    clerk_user_id = token["sub"]
    return await close_position(session, clerk_user_id, position_id)


@router.patch("/{position_id}/risk", response_model=PositionResponse)
async def modify_position_risk(
    position_id: int,
    request: PositionRiskUpdateRequest,
    session: AsyncSession = Depends(get_session),
    token: dict = Depends(verify_clerk_token),
) -> PositionResponse:
    """Updates the Stop Loss and/or Take Profit trigger prices on an active position."""
    clerk_user_id = token["sub"]
    return await update_position_risk(
        session=session,
        clerk_user_id=clerk_user_id,
        position_id=position_id,
        stop_loss=request.stop_loss,
        take_profit=request.take_profit,
    )
