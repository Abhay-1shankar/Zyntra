from typing import Optional
from sqlmodel import SQLModel, Field, Column
from sqlalchemy import Numeric
from decimal import Decimal
import enum


class AssetClass(str, enum.Enum):
    FOREX = "forex"
    CRYPTO = "crypto"
    EQUITY = "equity"
    COMMODITY = "commodity"
    INDEX = "index"


class Instrument(SQLModel, table=True):
    """
    Tradable instrument catalog. Seeded at startup with Forex majors,
    key cryptos, and US equities. The engine references this table for
    pip/lot sizing, margin calculation, and tick precision.
    """
    __tablename__ = "instruments"

    id: Optional[int] = Field(default=None, primary_key=True)
    symbol: str = Field(unique=True, index=True, max_length=16)
    display_name: str = Field(max_length=64)
    asset_class: AssetClass = Field(default=AssetClass.FOREX)
    base_currency: str = Field(max_length=8)    # e.g. EUR in EURUSD
    quote_currency: str = Field(max_length=8)   # e.g. USD in EURUSD

    # Lot/contract sizing — matches Exness standard contract sizes
    contract_size: Decimal = Field(
        default=Decimal("100000"),
        sa_column=Column(Numeric(18, 2), nullable=False)
    )
    # Smallest tradeable size; 0.01 = micro lot
    min_lot_size: Decimal = Field(
        default=Decimal("0.01"),
        sa_column=Column(Numeric(10, 4), nullable=False)
    )
    lot_step: Decimal = Field(
        default=Decimal("0.01"),
        sa_column=Column(Numeric(10, 4), nullable=False)
    )
    max_lot_size: Decimal = Field(
        default=Decimal("500.00"),
        sa_column=Column(Numeric(10, 2), nullable=False)
    )

    # Price display precision (digits after decimal point)
    digits: int = Field(default=5)

    # Exness-style fixed/floating spread (in pips)
    typical_spread: Decimal = Field(
        default=Decimal("0.1"),
        sa_column=Column(Numeric(10, 4), nullable=False)
    )

    is_active: bool = Field(default=True)
    max_leverage: int = Field(default=2000)
