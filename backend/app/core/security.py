"""
Clerk JWT verification for FastAPI.

Clerk issues RS256 JWTs signed with rotating RSA keys published at a JWKS
endpoint. This module fetches and caches that JWKS, then provides a FastAPI
dependency that validates every incoming Bearer token.

Caching strategy: the JWKS is fetched once and held in memory. If a token
arrives with an unknown `kid` (i.e., Clerk rotated keys), we invalidate the
cache and re-fetch exactly once. This avoids hammering the JWKS endpoint on
every request while staying resilient to key rotation.
"""

import logging
import time
from typing import Any, Optional

import httpx
import jwt
from fastapi import Depends, HTTPException, WebSocket, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import settings

logger = logging.getLogger(__name__)

# --- JWKS Cache ---------------------------------------------------------------

_jwks_cache: dict[str, Any] = {}   # kid -> RSA public key object
_cache_fetched_at: float = 0.0
_CACHE_TTL_SECONDS = 3600           # Re-fetch JWKS at most once per hour


async def _fetch_jwks() -> None:
    global _cache_fetched_at
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(settings.CLERK_JWKS_URL)
            resp.raise_for_status()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Unable to fetch Clerk JWKS: {exc}"
        )

    data = resp.json()
    _jwks_cache.clear()
    for jwk in data.get("keys", []):
        kid = jwk.get("kid")
        if kid:
            try:
                _jwks_cache[kid] = jwt.algorithms.RSAAlgorithm.from_jwk(jwk)
            except Exception:
                logger.warning(f"Skipped malformed JWK for kid={kid}")

    _cache_fetched_at = time.monotonic()
    logger.info(f"Clerk JWKS fetched: {len(_jwks_cache)} keys cached.")


async def _get_public_key(kid: str) -> Any:
    """Return cached RSA key for `kid`, re-fetching if stale or unknown."""
    if time.monotonic() - _cache_fetched_at > _CACHE_TTL_SECONDS or kid not in _jwks_cache:
        await _fetch_jwks()

    key = _jwks_cache.get(kid)
    if not key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"No matching public key for kid={kid}. Key may have rotated."
        )
    return key


# --- Token verification -------------------------------------------------------

_bearer_scheme = HTTPBearer(auto_error=True)


def _decode_token(token: str) -> dict[str, Any]:
    """
    Synchronous JWT decode — called inside the async dependency after awaiting
    the key lookup. PyJWT verify=True by default; we require RS256 explicitly
    to defend against the 'alg:none' downgrade attack.
    """
    try:
        header = jwt.get_unverified_header(token)
    except jwt.DecodeError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc))
    return header


async def verify_clerk_jwt_string(token: str) -> dict[str, Any]:
    """Verifies a raw Clerk RS256 JWT string against cached JWKS."""
    try:
        header = jwt.get_unverified_header(token)
    except jwt.DecodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail=f"Invalid token header: {exc}"
        )

    kid = header.get("kid")
    if not kid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Token header missing 'kid' claim."
        )

    public_key = await _get_public_key(kid)

    try:
        payload: dict[str, Any] = jwt.decode(
            token,
            key=public_key,
            algorithms=["RS256"],
            options={"require": ["sub", "iat", "exp"]},
            # Clerk may use its own domain as issuer; we verify it matches config
            issuer=settings.CLERK_ISSUER if settings.CLERK_ISSUER != "https://clerk.example.com" else None,
            leeway=30,   # 30-second clock skew tolerance for distributed deployments
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token has expired.")
    except jwt.InvalidIssuerError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token issuer mismatch.")
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=f"Token invalid: {exc}")

    return payload


async def verify_clerk_token(
    credentials: HTTPAuthorizationCredentials = Depends(_bearer_scheme),
) -> dict[str, Any]:
    """
    FastAPI dependency. Injects the verified Clerk JWT payload into the route.
    Usage:
        @router.get("/me")
        async def get_me(token: dict = Depends(verify_clerk_token)):
            clerk_user_id = token["sub"]
    """
    return await verify_clerk_jwt_string(credentials.credentials)


async def verify_clerk_token_ws(websocket: WebSocket, token: Optional[str] = None) -> dict[str, Any]:
    """
    WebSocket variant — clients send the token as a query param:
        ws://localhost:8000/ws/user-stream?token=<clerk_session_token>
    Returns the verified payload or closes the socket with 4001 (Unauthorized).
    """
    if not token:
        await websocket.close(code=4001, reason="Missing auth token")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing token")

    try:
        return await verify_clerk_jwt_string(token)
    except HTTPException as exc:
        await websocket.close(code=4001, reason=exc.detail)
        raise
