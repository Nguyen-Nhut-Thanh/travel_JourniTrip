import base64
import logging
import os
from threading import Lock
from starlette.concurrency import run_in_threadpool

from app.clients.openai_client import call_chat_completion
from app.config import settings
from app.modules.vision.landmark_model import LANDMARK_CITY_MAP, decode_image_bytes
from app.modules.vision.predictor import LandmarkPredictor
from app.modules.vision.prompts import VISION_LANDMARK_PROMPT
from app.modules.vision.schemas import LandmarkCandidate, OpenAIVisionResult, VisionRecognizeResponse

logger = logging.getLogger(__name__)

_predictor: LandmarkPredictor | None = None
_predictor_lock = Lock()


def get_predictor() -> LandmarkPredictor:
    global _predictor
    if _predictor is None:
        with _predictor_lock:
            if _predictor is None:
                device = os.getenv("AI_VISION_DEVICE", "auto")
                _predictor = LandmarkPredictor(device=device)
                logger.info(
                    "Loaded ResNet50 landmark predictor (%s) on %s",
                    _predictor.version,
                    _predictor.device,
                )
    return _predictor


def warmup_predictor() -> None:
    """Preload the ResNet50 bundle during FastAPI startup."""
    get_predictor()


async def _fallback_openai_vision(image_bytes: bytes, mime_type: str) -> OpenAIVisionResult | None:
    api_key = (
        os.getenv("OPENAI_API_KEY", "").strip()
        or settings.OPENAI_API_KEY.get_secret_value().strip()
    )
    if not api_key:
        logger.warning("OpenAI Vision fallback skipped: OPENAI_API_KEY is not configured")
        return None

    b64 = base64.b64encode(image_bytes).decode("utf-8")
    messages = [
        {
            "role": "user",
            "content": [
                {"type": "text", "text": VISION_LANDMARK_PROMPT},
                {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{b64}"}},
            ],
        }
    ]
    try:
        raw = await call_chat_completion(messages, timeout=25.0)
        clean = raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        return OpenAIVisionResult.model_validate_json(clean)
    except Exception as exc:
        logger.warning("OpenAI Vision fallback failed: %s", exc)
        return None


def _local_prediction(image_bytes: bytes) -> dict:
    with decode_image_bytes(image_bytes) as image:
        return get_predictor().predict(image)


async def recognize_landmark_bytes(
    image_bytes: bytes, mime_type: str = "image/jpeg",
) -> VisionRecognizeResponse:
    # Decoding and ResNet inference must not block chatbot requests on the event loop.
    result = await run_in_threadpool(_local_prediction, image_bytes)
    top = result["candidates"][0]
    candidates = [LandmarkCandidate(**c) for c in result["candidates"]]
    common = dict(
        resnet_confidence=float(top["confidence"]),
        gallery_similarity=result["gallery_similarity"], model_version=result["model_version"],
        candidates=candidates, inference_ms=result["inference_ms"],
        rejection_reasons=result["rejection"]["reasons"],
    )
    if result["accepted"] is True and result["prediction"] is not None:
        top = result["prediction"]
        meta = LANDMARK_CITY_MAP.get(top["class_key"], {})
        return VisionRecognizeResponse(
            identified=True, accepted=True, status="recognized", source="resnet50",
            class_key=top["class_key"], landmark_name=top["display_name"],
            city_province=str(meta.get("city_province", "Việt Nam")),
            aliases=[str(a) for a in meta.get("aliases", [top["display_name"]])],
            confidence=float(top["confidence"]), **common,
        )

    logger.info("ResNet abstained (%s); trying vision fallback", result["status"])
    fallback = await _fallback_openai_vision(image_bytes, mime_type)
    if fallback is not None and fallback.identified is True:
        aliases = list(dict.fromkeys([fallback.name, *[a.strip() for a in fallback.aliases]]))[:20]
        return VisionRecognizeResponse(
            identified=True, accepted=True, status="recognized", source="openai_vision",
            landmark_name=fallback.name, city_province=fallback.city_province,
            aliases=aliases, description=fallback.description,
            confidence=None, **common,
        )

    return VisionRecognizeResponse(
        identified=False, accepted=False, status=result["status"], source="none",
        description="Chưa xác định chắc chắn địa điểm trong ảnh. Bạn thử gửi ảnh rõ hơn hoặc nhập tên địa điểm nhé.",
        confidence=None, **common,
    )
