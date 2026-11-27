from datetime import datetime, timezone
from decimal import Decimal
from typing import Optional
from sqlmodel import SQLModel, Field, Column
from sqlalchemy import Numeric


class TradingAccount(SQLModel, table=True):
    """
    A paper trading account owned by one Clerk user.
    One user can eventually have multiple accounts (Standard, Raw, Zero)
    matching the Exness account type model.
    """
    __tablename__ = "trading_accounts"

    id: Optional[int] = Field(default=None, primary_key=True)
    clerk_user_id: str = Field(foreign_key="users.clerk_user_id", index=True, max_length=64)

    account_type: str = Field(default="Raw Spread", max_length=32)
    currency: str = Field(default="USD", max_length=8)
    leverage: int = Field(default=100)   # e.g. 100 = 1:100

    # All monetary values stored as NUMERIC(18,8) to avoid floating point drift
    balance: Decimal = Field(
        default=Decimal("10000.00"),
        sa_column=Column(Numeric(18, 8), nullable=False)
    )
    equity: Decimal = Field(
        default=Decimal("10000.00"),
        sa_column=Column(Numeric(18, 8), nullable=False)
    )
    used_margin: Decimal = Field(
        default=Decimal("0.00"),
        sa_column=Column(Numeric(18, 8), nullable=False)
    )

    is_active: bool = Field(default=True)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
