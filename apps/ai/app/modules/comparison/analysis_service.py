from json import dumps

from app.clients.openai_client import invoke_structured
from app.modules.comparison.prompts import COMPARE_SYSTEM_PROMPT
from app.modules.comparison.schemas import TourCompareAnalysis, TourCompareRequest


async def analyze_comparison(request: TourCompareRequest) -> TourCompareAnalysis:
    result = await invoke_structured(
        TourCompareAnalysis, COMPARE_SYSTEM_PROMPT,
        dumps(request.model_dump(mode="json"), ensure_ascii=False), timeout=12.0,
    )
    expected = {tour.tour_id for tour in request.tours}
    actual = [item.tour_id for item in result.verdict.best_for]
    if len(actual) != len(expected) or set(actual) != expected:
        raise ValueError("Analysis must cover each selected tour exactly once")
    return result
