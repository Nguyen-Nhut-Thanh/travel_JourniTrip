import logging
from fastapi import APIRouter, File, HTTPException, UploadFile

from app.modules.vision.landmark_model import MAX_IMAGE_BYTES
from app.modules.vision.schemas import VisionRecognizeResponse
from app.modules.vision.vision_service import recognize_landmark_bytes

router = APIRouter(prefix="/vision", tags=["Vision AI"])
logger = logging.getLogger(__name__)
ALLOWED_MIME = {"image/jpeg", "image/jpg", "image/png", "image/webp"}


async def read_and_recognize(image: UploadFile) -> VisionRecognizeResponse:
    if image.content_type and image.content_type.lower() not in ALLOWED_MIME:
        raise HTTPException(415, "Chỉ hỗ trợ ảnh JPEG, PNG hoặc WEBP.")
    data = bytearray()
    try:
        while chunk := await image.read(1024 * 1024):
            data.extend(chunk)
            if len(data) > MAX_IMAGE_BYTES:
                raise HTTPException(413, "Ảnh vượt quá giới hạn 10 MB.")
    finally:
        await image.close()

    try:
        return await recognize_landmark_bytes(
            bytes(data),
            mime_type=image.content_type or "image/jpeg",
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Vision landmark recognition failed: %s", exc)
        raise HTTPException(500, "Không thể nhận diện hình ảnh. Bạn vui lòng thử lại sau.") from None


@router.post("/recognize", response_model=VisionRecognizeResponse)
async def recognize_landmark_endpoint(image: UploadFile = File(...)) -> VisionRecognizeResponse:
    return await read_and_recognize(image)
