import logging

from fastapi import APIRouter, Depends, HTTPException

from app.clients.openai_client import OpenAIInvocationError, api_key
from app.core.internal import capacity, require_service_token
from app.modules.chatbot.intent_service import interpret_message
from app.modules.chatbot.schemas import InterpretRequest, TourIntent

logger = logging.getLogger(__name__)
router = APIRouter(dependencies=[Depends(require_service_token)])


@router.post("/internal/interpret", response_model=TourIntent)
async def interpret(body: InterpretRequest) -> TourIntent:
    api_key()
    if capacity.locked():
        raise HTTPException(429, "AI is busy")
    try:
        async with capacity:
            return await interpret_message(body)
    except (OpenAIInvocationError, ValueError, TypeError) as error:
        logger.warning("Chat interpretation unavailable (%s)", type(error).__name__)
        raise HTTPException(503, "AI is temporarily unavailable") from None
