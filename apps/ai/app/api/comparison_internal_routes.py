import logging

from fastapi import APIRouter, Depends, HTTPException

from app.clients.openai_client import OpenAIInvocationError, api_key
from app.core.internal import capacity, require_service_token
from app.modules.comparison.analysis_service import analyze_comparison
from app.modules.comparison.schemas import TourCompareAnalysis, TourCompareRequest

logger = logging.getLogger(__name__)
router = APIRouter(dependencies=[Depends(require_service_token)])


@router.post("/internal/compare-tours", response_model=TourCompareAnalysis)
async def compare_tours_endpoint(body: TourCompareRequest) -> TourCompareAnalysis:
    api_key()
    if capacity.locked():
        raise HTTPException(429, "AI is busy")
    try:
        async with capacity:
            return await analyze_comparison(body)
    except (OpenAIInvocationError, ValueError, TypeError) as error:
        logger.warning("Tour comparison unavailable (%s)", type(error).__name__)
        raise HTTPException(503, "Comparison analysis is temporarily unavailable") from None
