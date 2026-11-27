import time
from fastapi import APIRouter
from app.core.database import check_db_health
from app.engine.connection_mgr import connection_manager

router = APIRouter()
SERVER_START_TIME = time.time()


@router.get("/health", tags=["System"])
async def health_check() -> dict:
    db_status = await check_db_health()
    ws_stats = connection_manager.stats()
    
    is_healthy = db_status.get("status") in ("connected", "mock")
    
    return {
        "status": "online" if is_healthy else "degraded",
        "service": "Zyntra Trading Engine API",
        "uptime_seconds": round(time.time() - SERVER_START_TIME, 2),
        "database": db_status,
        "websockets": ws_stats,
        "timestamp": int(time.time() * 1000)
    }
