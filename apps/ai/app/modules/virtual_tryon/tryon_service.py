import base64
import asyncio
import logging
from collections.abc import Callable
import httpx

from app.clients.openai_client import call_image_tryon_edit
from app.config import settings
from app.modules.virtual_tryon.prompts import build_tryon_refine_prompt
from app.modules.virtual_tryon.schemas import TryOnGenerateRequest, TryOnGenerateResponse, TryOnStage

logger = logging.getLogger(__name__)


async def fetch_image_bytes(
    image_url: str | None,
    image_base64: str | None,
    default_mime: str = "image/jpeg",
) -> tuple[bytes | None, str]:
    if image_base64:
        header_data = image_base64
        mime_type = default_mime
        if "base64," in header_data:
            header, header_data = header_data.split("base64,", 1)
            if "image/png" in header:
                mime_type = "image/png"
            elif "image/webp" in header:
                mime_type = "image/webp"
            elif "image/jpeg" in header or "image/jpg" in header:
                mime_type = "image/jpeg"
        return base64.b64decode(header_data), mime_type

    if image_url:
        if image_url.startswith("/"):
            image_url = f"http://127.0.0.1:4000{image_url}"
        try:
            async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
                res = await client.get(image_url)
                res.raise_for_status()
                content_type = res.headers.get("content-type", default_mime)
                mime_type = content_type.split(";")[0] if content_type.startswith("image/") else default_mime
                return res.content, mime_type
        except Exception as e:
            raise RuntimeError(f"Không tải được ảnh từ '{image_url}': {e}") from e

    return None, default_mime


def decode_data_url(data_url: str) -> bytes:
    payload = data_url.split("base64,", 1)[1] if "base64," in data_url else data_url
    return base64.b64decode(payload)


async def call_catvton_colab(
    user_bytes: bytes,
    user_mime: str,
    costume_bytes: bytes,
    costume_mime: str,
    cloth_type: str = "overall",
) -> tuple[str, bytes]:
    base_url = settings.CATVTON_API_URL.strip().rstrip("/")
    if not base_url:
        raise ValueError("Chưa cấu hình CATVTON_API_URL trong .env.")

    safe_cloth_type = cloth_type if cloth_type in {"upper", "lower", "overall"} else "overall"
    files = {
        "person_image": ("person.jpg", user_bytes, user_mime),
        "cloth_image": ("cloth.png", costume_bytes, costume_mime),
    }
    data = {
        "cloth_type": safe_cloth_type,
        "steps": "30",
        "guidance_scale": "2.5",
    }

    # Each HTTP request is short, even if inference takes several minutes.
    # Do not retry POST or fall back to the old synchronous endpoint: that can
    # duplicate expensive GPU work and reintroduce Cloudflare timeouts.
    async with asyncio.timeout(settings.CATVTON_TIMEOUT_SECONDS):
        async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, connect=10.0)) as client:
            res = await client.post(f"{base_url}/try-on/jobs", data=data, files=files)
            if res.status_code in {404, 405}:
                raise RuntimeError("Cần chạy lại notebook Colab mới có API tác vụ nền.")
            res.raise_for_status()
            job_id = res.json().get("job_id")
            if not isinstance(job_id, str) or not job_id or not all(c.isalnum() or c in "-_" for c in job_id):
                raise RuntimeError("CatVTON không trả về mã tác vụ hợp lệ.")
            while True:
                await asyncio.sleep(3)
                try:
                    res = await client.get(f"{base_url}/try-on/jobs/{job_id}")
                    res.raise_for_status()
                except httpx.TransportError:
                    # A failed status GET is safe to repeat; never re-submit inference.
                    continue
                except httpx.HTTPStatusError as error:
                    if error.response.status_code == 429 or error.response.status_code >= 500:
                        continue
                    raise
                payload = res.json()
                if payload.get("status") == "completed":
                    break
                if payload.get("status") == "failed":
                    raise RuntimeError("CatVTON không thể xử lý ảnh thử đồ.")
                if payload.get("status") not in {"queued", "running"}:
                    raise RuntimeError("CatVTON trả về trạng thái không hợp lệ.")

    image_b64 = payload.get("image_base64")
    if not image_b64:
        raise RuntimeError("CatVTON server không trả về ảnh kết quả.")

    return image_b64, decode_data_url(image_b64)


async def process_virtual_tryon(
    request: TryOnGenerateRequest,
    on_progress: Callable[[TryOnStage], None] | None = None,
) -> TryOnGenerateResponse:
    """
    2-stage Virtual Try-On pipeline:
    1. Call CatVTON on Google Colab to place the costume onto the user's pose.
    2. Refine the CatVTON draft using the configured GPT Image model with all 3 images
       (CatVTON draft + original person + original costume) for crisp face/hands/patterns.
    """
    user_bytes, user_mime = await fetch_image_bytes(request.user_image_url, request.user_image_base64)
    if not user_bytes:
        raise ValueError("Vui lòng tải lên ảnh cá nhân để thử đồ.")

    costume_bytes, costume_mime = await fetch_image_bytes(request.costume_image_url, None, "image/png")
    if not costume_bytes:
        raise ValueError("Không tải được ảnh trang phục để thử đồ.")

    if on_progress:
        on_progress("catvton")
    logger.info(
        "Stage 1 (CatVTON): costume_id=%d, cloth_type=%s",
        request.costume_id,
        request.cloth_type,
    )
    catvton_data_url, catvton_bytes = await call_catvton_colab(
        user_bytes=user_bytes,
        user_mime=user_mime,
        costume_bytes=costume_bytes,
        costume_mime=costume_mime,
        cloth_type=request.cloth_type,
    )

    final_image_url = catvton_data_url
    refine_note = ""

    if request.use_gpt_refine and not settings.OPENAI_API_KEY.get_secret_value().strip():
        refine_note = " (chỉ có kết quả CatVTON, chưa cấu hình bước tinh chỉnh)"

    if request.use_gpt_refine and settings.OPENAI_API_KEY.get_secret_value().strip():
        try:
            if on_progress:
                on_progress("refining")
            logger.info("Stage 2 (GPT Refine %s): costume_id=%d", settings.AI_TRYON_MODEL, request.costume_id)
            refine_prompt = build_tryon_refine_prompt(request.costume_name)
            final_image_url = await call_image_tryon_edit(
                prompt=refine_prompt,
                catvton_image_bytes=catvton_bytes,
                catvton_image_mime="image/png",
                user_image_bytes=user_bytes,
                user_image_mime=user_mime,
                costume_image_bytes=costume_bytes,
                costume_image_mime=costume_mime,
                timeout=settings.OPENAI_TRYON_TIMEOUT_SECONDS,
            )
            refine_note = " (đã tinh chỉnh chi tiết)"
        except Exception as e:
            logger.warning("GPT refine failed, falling back to CatVTON output: %s", e)
            refine_note = " (chỉ có kết quả CatVTON, bước tinh chỉnh AI tạm thời không khả dụng)"

    return TryOnGenerateResponse(
        success=True,
        result_image_url=final_image_url,
        costume_id=request.costume_id,
        message=f"Thử đồ '{request.costume_name}' thành công{refine_note}!",
    )
