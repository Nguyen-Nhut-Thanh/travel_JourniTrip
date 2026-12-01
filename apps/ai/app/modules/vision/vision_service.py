import base64
import json
import logging
import os
from threading import Lock

from app.clients.openai_client import call_chat_completion
from app.config import settings
from app.modules.vision.landmark_model import LANDMARK_CITY_MAP, decode_image_bytes
from app.modules.vision.predictor import LandmarkPredictor
from app.modules.vision.prompts import VISION_LANDMARK_PROMPT
from app.modules.vision.schemas import LandmarkCandidate, VisionRecognizeResponse

logger = logging.getLogger(__name__)

RESNET_CONFIDENCE_THRESHOLD = 0.55
RESNET_GALLERY_SIM_THRESHOLD = 0.40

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


async def _fallback_openai_vision(image_bytes: bytes, mime_type: str) -> dict | None:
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
        return json.loads(clean)
    except Exception as exc:
        logger.warning("OpenAI Vision fallback failed: %s", exc)
        return None


async def recognize_landmark_bytes(
    image_bytes: bytes,
    mime_type: str = "image/jpeg",
) -> VisionRecognizeResponse:
    """Recognize a landmark using ResNet50 first, falling back to OpenAI Vision when uncertain."""
    rgb_image = decode_image_bytes(image_bytes)
    try:
        predictor = get_predictor()
        result = predictor.predict(rgb_image)
    finally:
        rgb_image.close()

    top = result["prediction"]
    confidence = float(top["confidence"])
    gallery_sim = float(result["gallery_similarity"])
    candidates = [LandmarkCandidate(**c) for c in result["candidates"]]

    if confidence >= RESNET_CONFIDENCE_THRESHOLD and gallery_sim >= RESNET_GALLERY_SIM_THRESHOLD:
        meta = LANDMARK_CITY_MAP.get(top["class_key"], {})
        city = str(meta.get("city_province", "Việt Nam"))
        aliases = [str(a) for a in meta.get("aliases", [top["display_name"]])]
        return VisionRecognizeResponse(
            identified=True,
            source="resnet50",
            class_key=top["class_key"],
            landmark_name=top["display_name"],
            city_province=city,
            aliases=aliases,
            confidence=confidence,
            gallery_similarity=gallery_sim,
            model_version=result["model_version"],
            candidates=candidates,
            inference_ms=result["inference_ms"],
        )

    logger.info(
        "ResNet50 uncertain (top=%s, conf=%.3f, sim=%.3f); trying OpenAI Vision fallback",
        top["class_key"],
        confidence,
        gallery_sim,
    )
    fallback = await _fallback_openai_vision(image_bytes, mime_type)
    if fallback and fallback.get("identified") and str(fallback.get("name", "")).strip():
        name = str(fallback["name"]).strip()
        city = str(fallback.get("city_province", "")).strip()
        aliases = [str(a).strip() for a in fallback.get("aliases", []) if str(a).strip()]
        if name not in aliases:
            aliases.insert(0, name)
        return VisionRecognizeResponse(
            identified=True,
            source="openai_vision",
            class_key=None,
            landmark_name=name,
            city_province=city,
            aliases=aliases,
            description=str(fallback.get("description", "")).strip(),
            confidence=confidence,
            gallery_similarity=gallery_sim,
            model_version=result["model_version"],
            candidates=candidates,
            inference_ms=result["inference_ms"],
        )

    return VisionRecognizeResponse(
        identified=False,
        source="none",
        class_key=None,
        landmark_name="",
        city_province="",
        description=(
            str(fallback.get("description", "")).strip()
            if fallback
            else "Chưa nhận diện chắc chắn địa danh trong bức ảnh này."
        ),
        confidence=confidence,
        gallery_similarity=gallery_sim,
        model_version=result["model_version"],
        candidates=candidates,
        inference_ms=result["inference_ms"],
    )
