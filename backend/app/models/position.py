from datetime import datetime, timezone
from decimal import Decimal
from typing import Optional
from sqlmodel import SQLModel, Field, Column
from sqlalchemy import Numeric
from app.models.order import OrderSide


class Position(SQLModel, table=True):
    """
    An open position created when an order fills. Holds the live unrealized
    PnL snapshot updated by the matching engine on every price tick.
    Closed when the user explicitly closes, SL/TP triggers, or a margin call fires.
    """
    __tablename__ = "positions"

    id: Optional[int] = Field(default=None, primary_key=True)
    account_id: int = Field(foreign_key="trading_accounts.id", index=True)
    clerk_user_id: str = Field(max_length=64, index=True)
    order_id: int = Field(foreign_key="orders.id", unique=True)
    symbol: str = Field(max_length=16, index=True)
    side: OrderSide

    lots: Decimal = Field(sa_column=Column(Numeric(10, 4), nullable=False))

    entry_price: Decimal = Field(sa_column=Column(Numeric(18, 8), nullable=False))
    current_price: Decimal = Field(sa_column=Column(Numeric(18, 8), nullable=False))

    stop_loss: Optional[Decimal] = Field(
        default=None,
        sa_column=Column(Numeric(18, 8), nullable=True)
    )
    take_profit: Optional[Decimal] = Field(
        default=None,
        sa_column=Column(Numeric(18, 8), nullable=True)
    )

    # Margin allocated to this position at the time of entry
    margin_used: Decimal = Field(sa_column=Column(Numeric(18, 8), nullable=False))

    # Unrealized PnL — refreshed on every tick by the matching engine
    unrealized_pnl: Decimal = Field(
        default=Decimal("0"),
        sa_column=Column(Numeric(18, 8), nullable=False)
    )
    # Swap/rollover charges accumulated overnight
    swap: Decimal = Field(
        default=Decimal("0"),
        sa_column=Column(Numeric(18, 8), nullable=False)
    )

    opened_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    closed_at: Optional[datetime] = Field(default=None)
    close_price: Optional[Decimal] = Field(
        default=None,
        sa_column=Column(Numeric(18, 8), nullable=True)
    )
    realized_pnl: Optional[Decimal] = Field(
        default=None,
        sa_column=Column(Numeric(18, 8), nullable=True)
    )
    closed_reason: Optional[str] = Field(default=None, max_length=32)
    is_open: bool = Field(default=True)
