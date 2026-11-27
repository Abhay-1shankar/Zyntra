"""
Position & Portfolio Schemas.

Defines data models for open positions, trade history, and position closing settlements.
"""

from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, Field


class PositionResponse(BaseModel):
    id: int
    account_id: int
    clerk_user_id: str
    order_id: int
    symbol: str
    side: str
    lots: float
    entry_price: float
    current_price: float
    stop_loss: Optional[float] = None
    take_profit: Optional[float] = None
    margin_used: float
    unrealized_pnl: float
    realized_pnl: Optional[float] = None
    close_price: Optional[float] = None
    closed_reason: Optional[str] = None
    is_open: bool
    opened_at: str
    closed_at: Optional[str] = None


class PositionCloseResponse(BaseModel):
    position_id: int
    symbol: str
    side: str
    lots: float
    entry_price: float
    close_price: float
    realized_pnl: float
    margin_released: float
    new_balance: float
    new_equity: float
    new_used_margin: float
    new_free_margin: float
    closed_reason: Optional[str] = "manual"
    closed_at: str


class PositionRiskUpdateRequest(BaseModel):
    stop_loss: Optional[Decimal] = Field(default=None, description="New Stop Loss price (null to remove)")
    take_profit: Optional[Decimal] = Field(default=None, description="New Take Profit price (null to remove)")
