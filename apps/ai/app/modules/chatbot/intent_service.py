from datetime import datetime, timedelta, timezone
from json import dumps

from app.clients.openai_client import invoke_structured
from app.modules.chatbot.prompts import INTENT_SYSTEM_PROMPT
from app.modules.chatbot.schemas import InterpretRequest, TourIntent

VN_TZ = timezone(timedelta(hours=7))


async def interpret_message(request: InterpretRequest) -> TourIntent:
    context = {
        **request.model_dump(mode="json"),
        "today": datetime.now(VN_TZ).date().isoformat(),
    }
    return await invoke_structured(
        TourIntent, INTENT_SYSTEM_PROMPT,
        dumps(context, ensure_ascii=False), timeout=40.0,
    )
