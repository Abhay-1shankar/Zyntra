"""
Order Execution & Paper Trading Accounting Schemas and Services.

Implements standard institutional margin accounting:
  - Notional Value = Lots * Price
  - Required Margin = Notional Value / Leverage
  - Free Margin = Balance - Used Margin
  - Market Order fills immediately at best Bid (Sell) or best Ask (Buy)
"""

from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, Field


class OrderExecuteRequest(BaseModel):
    symbol: str = Field(..., max_length=16, description="Instrument ticker symbol, e.g. BTCUSD")
    side: str = Field(..., pattern="^(buy|sell)$", description="'buy' or 'sell'")
    order_type: str = Field(default="market", pattern="^(market|limit)$", description="'market' or 'limit'")
    lots: Decimal = Field(..., gt=0, le=100, description="Order volume in units/lots")
    requested_price: Optional[Decimal] = Field(default=None, description="Target price for limit orders")
    stop_loss: Optional[Decimal] = Field(default=None, description="Stop Loss trigger price")
    take_profit: Optional[Decimal] = Field(default=None, description="Take Profit target price")
    client_order_id: Optional[str] = Field(default=None, max_length=64, description="Client temporary tracking ID")


class OrderExecuteResponse(BaseModel):
    id: int
    client_order_id: Optional[str]
    position_id: Optional[int] = None
    symbol: str
    side: str
    order_type: str
    status: str
    lots: float
    requested_price: Optional[float] = None
    fill_price: Optional[float] = None
    stop_loss: Optional[float] = None
    take_profit: Optional[float] = None
    margin_used: float
    balance: float
    equity: float
    used_margin: float
    free_margin: float
    created_at: str
    filled_at: Optional[str]


class AccountSummaryResponse(BaseModel):
    clerk_user_id: str
    account_type: str
    currency: str
    leverage: int
    balance: float
    equity: float
    used_margin: float
    free_margin: float

