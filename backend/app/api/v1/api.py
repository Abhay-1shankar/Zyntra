from fastapi import APIRouter
from app.api.v1.health import router as health_router
from app.api.v1.orders import router as orders_router
from app.api.v1.positions import router as positions_router
from app.api.v1.market import router as market_router

api_router = APIRouter()
api_router.include_router(health_router, prefix="", tags=["System"])
api_router.include_router(orders_router, prefix="", tags=["Orders"])
api_router.include_router(positions_router, prefix="", tags=["Positions"])
api_router.include_router(market_router, prefix="/market", tags=["Market Data"])

