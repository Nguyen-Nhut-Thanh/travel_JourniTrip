from contextlib import asynccontextmanager
from json import dumps
import logging
import sys

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
import uvicorn

from app.api.routes import router
from app.api.vision_routes import read_and_recognize
from app.clients.openai_client import close_http_client, invoke_structured
from app.config import settings
from app.api.chatbot_internal_routes import router as chatbot_internal_router
from app.core.internal import capacity, require_service_token
from app.modules.comparison.prompts import COMPARE_SYSTEM_PROMPT
from app.database import close_database
from app.modules.vision.schemas import VisionRecognizeResponse
from app.modules.vision.vision_service import warmup_predictor
from app.search.vector_store import close_index

logger = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        await run_in_threadpool(warmup_predictor)
    except Exception as exc:
        logger.warning("Could not preload ResNet50 vision model: %s", exc)
    yield
    await close_index()
    await close_database()
    await close_http_client()


app = FastAPI(title="JourniTrip AI", lifespan=lifespan)
app.include_router(router, prefix="/api")
app.include_router(chatbot_internal_router)


@app.get("/health")
def health():
    return {"status": "ok"}


class TourInputForCompare(BaseModel):
    tour_id: int
    name: str
    code: str
    price: float
    duration: str
    departure: str
    summary: str = ""
    description: str = ""
    itinerary_summary: list[str] = Field(default_factory=list)
    transport: str = ""
    hotel: str = ""
    included: list[str] = Field(default_factory=list)
    excluded: list[str] = Field(default_factory=list)


class TourCompareBestFor(BaseModel):
    tour_id: int
    tour_name: str
    recommendation: str


class TourCompareVerdict(BaseModel):
    summary: str
    best_for: list[TourCompareBestFor]


class TourCompareMatrixRow(BaseModel):
    criterion: str
    values: dict[str, str]


class TourCompareResponse(BaseModel):
    verdict: TourCompareVerdict
    criteria_matrix: list[TourCompareMatrixRow]
    key_tradeoff: str


class TourCompareRequest(BaseModel):
    tours: list[TourInputForCompare] = Field(min_length=2, max_length=4)


def fallback_compare(tours: list[TourInputForCompare]) -> TourCompareResponse:
    tour_names = " và ".join(f'"{t.name}" ({t.duration})' for t in tours)
    summary = f"So sánh giữa {tour_names}. Mỗi tour có điểm đặc sắc riêng về lịch trình, thời lượng và mức ngân sách dự kiến."
    
    sorted_by_price = sorted(tours, key=lambda x: x.price)
    cheapest = sorted_by_price[0]
    priciest = sorted_by_price[-1]

    best_for = []
    for t in tours:
        if t.tour_id == cheapest.tour_id and cheapest.price < priciest.price:
            recom = f"Phù hợp cho khách hàng muốn tối ưu ngân sách với mức giá hợp lý ({int(t.price):,} VNĐ), lịch trình vừa vặn và dịch vụ đầy đủ."
        elif t.tour_id == priciest.tour_id and cheapest.price < priciest.price:
            recom = f"Phù hợp cho khách ưu tiên trải nghiệm nghỉ dưỡng tiện nghi, thời gian thoải mái và có nhiều điểm nhấn đặc biệt."
        else:
            recom = f"Lựa chọn cân bằng hài hòa giữa chi phí ({int(t.price):,} VNĐ) và thời lượng khám phá ({t.duration})."
        best_for.append(TourCompareBestFor(
            tour_id=t.tour_id,
            tour_name=t.name,
            recommendation=recom,
        ))

    matrix = [
        TourCompareMatrixRow(
            criterion="Thời lượng & Lịch trình",
            values={str(t.tour_id): f"{t.duration} • Khởi hành từ {t.departure}" for t in tours},
        ),
        TourCompareMatrixRow(
            criterion="Phương tiện di chuyển",
            values={str(t.tour_id): t.transport or "Xe du lịch đời mới" for t in tours},
        ),
        TourCompareMatrixRow(
            criterion="Tiêu chuẩn lưu trú",
            values={str(t.tour_id): t.hotel or "Khách sạn tiêu chuẩn" for t in tours},
        ),
        TourCompareMatrixRow(
            criterion="Chi phí tham khảo",
            values={str(t.tour_id): f"Từ {int(t.price):,} VNĐ / khách" for t in tours},
        ),
    ]

    key_tradeoff = f"Nếu bạn ưu tiên tiết kiệm chi phí, '{cheapest.name}' là lựa chọn hàng đầu. Nếu bạn hướng đến trải nghiệm thong thả và nhiều tiện ích hơn, '{priciest.name}' sẽ đáng giá từng đồng."

    return TourCompareResponse(
        verdict=TourCompareVerdict(summary=summary, best_for=best_for),
        criteria_matrix=matrix,
        key_tradeoff=key_tradeoff,
    )


@app.post("/internal/compare-tours", response_model=TourCompareResponse, dependencies=[Depends(require_service_token)])
async def compare_tours_endpoint(
    body: TourCompareRequest,
):

    api_key = settings.OPENAI_API_KEY.get_secret_value().strip()
    if not api_key:
        return fallback_compare(body.tours)

    try:
        async with capacity:
            result = await invoke_structured(
                TourCompareResponse,
                COMPARE_SYSTEM_PROMPT,
                dumps([t.model_dump() for t in body.tours], ensure_ascii=False),
                timeout=45.0,
            )
        if isinstance(result, TourCompareResponse):
            return result
        return fallback_compare(body.tours)
    except Exception as exc:
        logger.warning("AI compare error: %s, using fallback", exc)
        return fallback_compare(body.tours)


@app.post("/internal/vision/recognize", response_model=VisionRecognizeResponse, dependencies=[Depends(require_service_token)])
async def internal_vision_recognize(
    image: UploadFile = File(...),
):
    if capacity.locked():
        raise HTTPException(429, "AI is busy")
    async with capacity:
        return await read_and_recognize(image)


if __name__ == "__main__":
    uvicorn.run("main:app", host=settings.AI_HOST, port=settings.AI_PORT, reload="--reload" in sys.argv)
