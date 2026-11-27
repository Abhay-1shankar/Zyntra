import json
from typing import List, Union
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    PROJECT_NAME: str = "Zyntra Paper Trading Core"
    API_V1_STR: str = "/api/v1"

    # Database
    DATABASE_URL: str = "sqlite+aiosqlite:///./test.db"

    # Security — legacy key kept for signing internal tokens if needed
    SECRET_KEY: str = "zyntra_super_secret_dev_key_change_in_production_9876543210"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    # Clerk Authentication
    # Obtain from: Clerk Dashboard → API Keys → JWKS Endpoint
    CLERK_JWKS_URL: str = "https://clerk.example.com/.well-known/jwks.json"
    # Your Clerk frontend API: e.g. https://your-app.clerk.accounts.dev
    CLERK_ISSUER: str = "https://clerk.example.com"

    # CORS & WebSockets
    CORS_ORIGINS: Union[List[str], str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    WS_HEARTBEAT_INTERVAL: int = 15

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore"
    )

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def assemble_db_connection(cls, v: str) -> str:
        if not v:
            return "sqlite+aiosqlite:///./test.db"
        # Neon URLs often start with postgres:// or postgresql://; convert to asyncpg driver
        if v.startswith("postgres://"):
            return v.replace("postgres://", "postgresql+asyncpg://", 1)
        elif v.startswith("postgresql://") and not v.startswith("postgresql+asyncpg://"):
            return v.replace("postgresql://", "postgresql+asyncpg://", 1)
        return v

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str):
            try:
                return json.loads(v)
            except Exception:
                return [i.strip() for i in v.split(",") if i.strip()]
        return v


settings = Settings()
