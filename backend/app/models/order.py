from datetime import datetime, timezone
from decimal import Decimal
from typing import Optional
from sqlmodel import SQLModel, Field, Column
from sqlalchemy import Numeric
import enum


class OrderSide(str, enum.Enum):
    BUY = "buy"
    SELL = "sell"


class OrderType(str, enum.Enum):
    MARKET = "market"
    LIMIT = "limit"
    STOP = "stop"
    STOP_LIMIT = "stop_limit"


class OrderStatus(str, enum.Enum):
    PENDING = "pending"
    OPEN = "open"       # Market orders go directly to OPEN, then fill
    FILLED = "filled"
    PARTIALLY_FILLED = "partially_filled"
    CANCELLED = "cancelled"
    REJECTED = "rejected"
    EXPIRED = "expired"


class Order(SQLModel, table=True):
    """
    Immutable order record. Once placed, the row is never mutated —
    status transitions are appended as new status updates so we preserve
    a full audit trail for the positions history view.
    """
    __tablename__ = "orders"

    id: Optional[int] = Field(default=None, primary_key=True)
    account_id: int = Field(foreign_key="trading_accounts.id", index=True)
    clerk_user_id: str = Field(max_length=64, index=True)
    symbol: str = Field(max_length=16, index=True)

    side: OrderSide
    order_type: OrderType = Field(default=OrderType.MARKET)
    status: OrderStatus = Field(default=OrderStatus.PENDING)

    # Requested size in lots
    lots: Decimal = Field(sa_column=Column(Numeric(10, 4), nullable=False))

    # Prices — None for market orders until filled
    requested_price: Optional[Decimal] = Field(
        default=None,
        sa_column=Column(Numeric(18, 8), nullable=True)
    )
    fill_price: Optional[Decimal] = Field(
        default=None,
        sa_column=Column(Numeric(18, 8), nullable=True)
    )
    stop_loss: Optional[Decimal] = Field(
        default=None,
        sa_column=Column(Numeric(18, 8), nullable=True)
    )
    take_profit: Optional[Decimal] = Field(
        default=None,
        sa_column=Column(Numeric(18, 8), nullable=True)
    )

    # Margin reserved at order creation time
    margin_used: Decimal = Field(
        default=Decimal("0"),
        sa_column=Column(Numeric(18, 8), nullable=False)
    )

    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    filled_at: Optional[datetime] = Field(default=None)
    closed_at: Optional[datetime] = Field(default=None)

    # Optional client-assigned tag for algo/strategy identification
    client_order_id: Optional[str] = Field(default=None, max_length=64)
