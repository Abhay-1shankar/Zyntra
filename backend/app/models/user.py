from datetime import datetime, timezone
from typing import Optional
from sqlmodel import SQLModel, Field


class User(SQLModel, table=True):
    """
    Mirrors a Clerk user record. We never store passwords — Clerk owns identity.
    clerk_user_id is the canonical foreign key used by every other table.
    """
    __tablename__ = "users"

    id: Optional[int] = Field(default=None, primary_key=True)
    clerk_user_id: str = Field(unique=True, index=True, max_length=64)
    email: str = Field(unique=True, index=True, max_length=320)
    display_name: Optional[str] = Field(default=None, max_length=128)
    avatar_url: Optional[str] = Field(default=None, max_length=512)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    last_seen_at: Optional[datetime] = Field(default=None)
    is_active: bool = Field(default=True)
