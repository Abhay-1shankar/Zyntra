import logging
from typing import AsyncGenerator
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlmodel import SQLModel
from app.core.config import settings

logger = logging.getLogger(__name__)

is_placeholder_db = "placeholder" in settings.DATABASE_URL or "sqlite" in settings.DATABASE_URL

if is_placeholder_db:
    # Use in-memory SQLite async engine until live Neon connection is configured
    DATABASE_URI = "sqlite+aiosqlite:///:memory:"
    engine = create_async_engine(
        DATABASE_URI,
        echo=False,
        connect_args={"check_same_thread": False}
    )
else:
    # Neon Serverless PostgreSQL Engine with asyncpg
    engine = create_async_engine(
        settings.DATABASE_URL,
        echo=False,
        pool_pre_ping=True,      # Detects dead connections from serverless idle timeouts
        pool_recycle=300,        # Recycles connections every 5m before Neon terminates idle sockets
        pool_size=10,
        max_overflow=5
    )

async_session_factory = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False
)


async def init_db() -> None:
    # Ensure all SQLModel table definitions are registered before DDL
    import app.models  # noqa: F401
    async with engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)
    logger.info("Database schemas initialized successfully.")


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    async with async_session_factory() as session:
        try:
            yield session
        finally:
            await session.close()


async def check_db_health() -> dict:
    if is_placeholder_db:
        return {"status": "mock", "detail": "Using in-memory/mock DB (configure DATABASE_URL in .env for Neon)"}
    try:
        async with engine.connect() as conn:
            from sqlalchemy import text
            await conn.execute(text("SELECT 1"))
        return {"status": "connected", "detail": "Neon PostgreSQL connection healthy"}
    except Exception as exc:
        return {"status": "degraded", "detail": str(exc)}
