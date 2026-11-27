import asyncio
import logging
from contextlib import asynccontextmanager
from typing import AsyncGenerator
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.database import init_db
from app.api.v1.api import api_router
from app.api.v1.orders import router as orders_router
from app.api.v1.positions import router as positions_router
from app.api.v1.market import router as market_router
from app.api.ws.market_ws import router as ws_router
from app.engine.binance_proxy import start_binance_proxy

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s"
)
logger = logging.getLogger("zyntra.core")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    logger.info(f"Starting {settings.PROJECT_NAME} in [{settings.ENVIRONMENT}] mode...")
    try:
        await init_db()
    except Exception as exc:
        logger.warning(f"Database initialization deferred (verify connection): {exc}")
    
    # Start Binance WebSocket BFF Proxy in background
    proxy_task = asyncio.create_task(start_binance_proxy(), name="binance_proxy_task")
    yield
    proxy_task.cancel()
    logger.info(f"Shutting down {settings.PROJECT_NAME}...")


app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc",
    lifespan=lifespan
)

# Configure CORS for Next.js Frontend
origins = ["http://localhost:3000", "http://127.0.0.1:3000"]
if isinstance(settings.CORS_ORIGINS, list):
    for o in settings.CORS_ORIGINS:
        if o not in origins:
            origins.append(o)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register REST endpoints & WebSocket handlers
app.include_router(api_router, prefix=settings.API_V1_STR)
app.include_router(orders_router, tags=["Orders Alias"])
app.include_router(positions_router, tags=["Positions Alias"])
app.include_router(market_router, prefix=f"{settings.API_V1_STR}/market", tags=["Market Alias"])
app.include_router(ws_router)


@app.get("/", tags=["Root"])
async def root() -> dict:
    return {
        "title": settings.PROJECT_NAME,
        "docs": f"{settings.API_V1_STR}/docs",
        "health": f"{settings.API_V1_STR}/health",
        "ws_market_data": "/ws/market-data"
    }
