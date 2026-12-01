import logging
from functools import lru_cache
import httpx

from fastapi import HTTPException
from langchain_openai import ChatOpenAI, OpenAIEmbeddings

from app.config import settings

logger = logging.getLogger(__name__)


class OpenAIInvocationError(Exception):
    def __init__(self, status_code: int | None):
        self.status_code = status_code
        super().__init__('OpenAI generation failed')


def api_key() -> str:
    key = settings.OPENAI_API_KEY.get_secret_value().strip()
    if not key:
        raise HTTPException(503, "Chưa cấu hình OPENAI_API_KEY cho trợ lý tư vấn.")
    return key


async def call_chat_completion(messages: list[dict], timeout: float = 22.0) -> str:
    url = f"{settings.OPENAI_BASE_URL}/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key()}",
        "Content-Type": "application/json"
    }
    payload = {
        "model": settings.AI_CHAT_MODEL,
        "messages": messages,
    }
    if settings.AI_CHAT_MODEL != 'gpt-6-luna':
        payload["temperature"] = 0.2

    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.post(url, headers=headers, json=payload)
        res.raise_for_status()
        data = res.json()
        return data["choices"][0]["message"]["content"].strip()


@lru_cache(maxsize=1)
def chat_model():
    model = settings.AI_CHAT_MODEL
    options = {} if model == 'gpt-6-luna' else {'temperature': 0.2}
    return ChatOpenAI(model=model, api_key=api_key(), base_url=settings.OPENAI_BASE_URL,
                      use_responses_api=False, timeout=30, max_retries=0, **options)


@lru_cache(maxsize=1)
def embedding_model():
    return OpenAIEmbeddings(model=settings.AI_EMBEDDING_MODEL, api_key=api_key(),
                            base_url=settings.OPENAI_BASE_URL, request_timeout=12,
                            max_retries=0, check_embedding_ctx_length=False)


async def call_image_tryon_edit(
    prompt: str,
    user_image_bytes: bytes | None = None,
    user_image_mime: str = "image/jpeg",
    costume_image_bytes: bytes | None = None,
    costume_image_mime: str = "image/jpeg",
    catvton_image_bytes: bytes | None = None,
    catvton_image_mime: str = "image/png",
    timeout: float = 90.0
) -> str:
    """
    Call OpenAI Image API (e.g. gpt-2.6-sunburst-4k) via /images/edits.
    When CatVTON draft + user photo + costume photo are all provided, sends them
    together as multipart `image[]` so the model can refine details from all 3 references.
    """
    headers = {
        "Authorization": f"Bearer {api_key()}",
    }

    url_edits = f"{settings.OPENAI_BASE_URL}/images/edits"
    data = {
        "model": settings.AI_TRYON_MODEL,
        "prompt": prompt,
        "n": "1",
        "size": "1024x1024",
    }

    images_to_send: list[tuple[str, tuple[str, bytes, str]]] = []
    if catvton_image_bytes:
        images_to_send.append(("image[]", ("catvton_draft.png", catvton_image_bytes, catvton_image_mime)))
    if user_image_bytes:
        images_to_send.append(("image[]", ("user_photo.jpg", user_image_bytes, user_image_mime)))
    if costume_image_bytes:
        images_to_send.append(("image[]", ("costume_photo.png", costume_image_bytes, costume_image_mime)))

    if images_to_send:
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                # If only 1 image, send as "image" for maximum compatibility; otherwise "image[]"
                files_payload = (
                    {"image": images_to_send[0][1]}
                    if len(images_to_send) == 1
                    else images_to_send
                )
                res = await client.post(url_edits, headers=headers, data=data, files=files_payload)
                if res.status_code != 200 and len(images_to_send) > 1:
                    logger.warning(
                        "Multi-image /images/edits returned HTTP %s (%s). Retrying with single CatVTON/user image.",
                        res.status_code,
                        res.text[:200],
                    )
                    fallback_img = catvton_image_bytes or user_image_bytes
                    fallback_mime = catvton_image_mime if catvton_image_bytes else user_image_mime
                    res = await client.post(
                        url_edits,
                        headers=headers,
                        data=data,
                        files={"image": ("input.png", fallback_img, fallback_mime)},
                    )
                if res.status_code == 200:
                    resp_json = res.json()
                    item = resp_json.get("data", [{}])[0]
                    if item.get("url"):
                        return item["url"]
                    if item.get("b64_json"):
                        return f"data:image/png;base64,{item['b64_json']}"
                else:
                    logger.warning("Call to /images/edits returned HTTP %s: %s", res.status_code, res.text[:300])
        except Exception as e:
            logger.warning("Call to /images/edits failed: %s. Trying /images/generations fallback.", e)

    # Fallback to /images/generations
    url_gen = f"{settings.OPENAI_BASE_URL}/images/generations"
    headers["Content-Type"] = "application/json"
    json_payload = {
        "model": settings.AI_TRYON_MODEL,
        "prompt": prompt,
        "n": 1,
        "size": "1024x1024",
    }
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.post(url_gen, headers=headers, json=json_payload)
        res.raise_for_status()
        resp_json = res.json()
        item = resp_json.get("data", [{}])[0]
        if item.get("url"):
            return item["url"]
        if item.get("b64_json"):
            return f"data:image/png;base64,{item['b64_json']}"
        raise OpenAIInvocationError(res.status_code)


