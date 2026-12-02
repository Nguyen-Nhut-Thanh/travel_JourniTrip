import asyncio
from secrets import compare_digest

from fastapi import Header, HTTPException

from app.config import settings

capacity = asyncio.Semaphore(settings.AI_MAX_CONCURRENT_REQUESTS)


def require_service_token(authorization: str = Header(default="")) -> None:
    token = settings.AI_SERVICE_TOKEN.get_secret_value().strip()
    if not token or not compare_digest(authorization.encode(), f"Bearer {token}".encode()):
        raise HTTPException(401, "Unauthorized")
