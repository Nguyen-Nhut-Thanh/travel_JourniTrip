import logging
from functools import lru_cache
from json import dumps
from typing import TypeVar
import httpx

from fastapi import HTTPException
from pydantic import BaseModel

from app.config import settings

logger = logging.getLogger(__name__)
Model = TypeVar("Model", bound=BaseModel)
_http_client: httpx.AsyncClient | None = None


class OpenAIInvocationError(Exception):
    def __init__(self, status_code: int | None):
        self.status_code = status_code
        super().__init__('OpenAI generation failed')


def api_key() -> str:
    key = settings.OPENAI_API_KEY.get_secret_value().strip()
    if not key:
        raise HTTPException(503, "Chưa cấu hình OPENAI_API_KEY cho trợ lý tư vấn.")
    return key


def base_url() -> str:
    return settings.OPENAI_BASE_URL.strip().rstrip("/") or "https://api.openai.com/v1"


def http_client() -> httpx.AsyncClient:
    global _http_client
    if _http_client is None or _http_client.is_closed:
        _http_client = httpx.AsyncClient(limits=httpx.Limits(max_connections=16, max_keepalive_connections=8))
    return _http_client


async def close_http_client() -> None:
    global _http_client
    if _http_client is not None:
        await _http_client.aclose()
        _http_client = None


async def call_chat_completion(messages: list[dict], timeout: float = 22.0) -> str:
    url = f"{base_url()}/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key()}",
        "Content-Type": "application/json"
    }
    payload = {
        "model": settings.AI_CHAT_MODEL,
        "messages": messages,
        "temperature": 0.2,
    }

    try:
        res = await http_client().post(url, headers=headers, json=payload, timeout=timeout)
        res.raise_for_status()
        data = res.json()
        content = data["choices"][0]["message"]["content"]
        if not isinstance(content, str) or not content.strip():
            raise ValueError("Missing model content")
        return content.strip()
    except httpx.HTTPStatusError as error:
        raise OpenAIInvocationError(error.response.status_code) from None
    except (httpx.RequestError, ValueError, KeyError, IndexError, TypeError):
        raise OpenAIInvocationError(None) from None


async def invoke_structured(schema: type[Model], system_prompt: str, human_content: str,
                            timeout: float = 40.0) -> Model:
    # JSON text works with the configured OpenAI-compatible gateways as well.
    specification = dumps(schema.model_json_schema(), ensure_ascii=False)
    raw = await call_chat_completion([
        {"role": "system", "content": f"{system_prompt}\nTrả về duy nhất một JSON object theo schema, đủ các trường; không dùng Markdown.\n{specification}"},
        {"role": "user", "content": human_content},
    ], timeout=timeout)
    text = raw.strip()
    if text.startswith("```"):
        text = text.removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    return schema.model_validate_json(text)


@lru_cache(maxsize=1)
def chat_model():
    from langchain_openai import ChatOpenAI
    return ChatOpenAI(model=settings.AI_CHAT_MODEL, api_key=api_key(), base_url=base_url(),
                      use_responses_api=False, timeout=30, max_retries=0, temperature=0.2)


@lru_cache(maxsize=1)
def embedding_model():
    from langchain_openai import OpenAIEmbeddings
    return OpenAIEmbeddings(model=settings.AI_EMBEDDING_MODEL, api_key=api_key(),
                            base_url=base_url(), request_timeout=12,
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
    """Edit reference images together; never replace a failed edit with text-only generation."""
    images_to_send: list[tuple[str, tuple[str, bytes, str]]] = []
    for name, content, mime in (
        ("catvton_draft", catvton_image_bytes, catvton_image_mime),
        ("user_photo", user_image_bytes, user_image_mime),
        ("costume_photo", costume_image_bytes, costume_image_mime),
    ):
        if content:
            extension = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}.get(mime, "png")
            images_to_send.append(("image[]", (f"{name}.{extension}", content, mime)))
    if not images_to_send:
        raise ValueError("Virtual try-on editing requires reference images")

    data = {
        "model": settings.AI_TRYON_MODEL,
        "prompt": prompt,
        "n": "1",
        "size": settings.AI_TRYON_SIZE,
        "output_format": "png",
    }
    files_payload = {"image": images_to_send[0][1]} if len(images_to_send) == 1 else images_to_send
    try:
        res = await http_client().post(
            f"{base_url()}/images/edits",
            headers={"Authorization": f"Bearer {api_key()}"},
            data=data,
            files=files_payload,
            timeout=timeout,
        )
        res.raise_for_status()
        item = res.json()["data"][0]
        if not isinstance(item, dict):
            raise ValueError("Invalid edited image")
        if isinstance(item.get("b64_json"), str) and item["b64_json"].strip():
            return f"data:image/png;base64,{item['b64_json']}"
        if isinstance(item.get("url"), str) and item["url"].strip():
            return item["url"]
        raise ValueError("Missing edited image")
    except httpx.HTTPStatusError as error:
        raise OpenAIInvocationError(error.response.status_code) from None
    except (httpx.RequestError, ValueError, KeyError, IndexError, TypeError):
        raise OpenAIInvocationError(None) from None
