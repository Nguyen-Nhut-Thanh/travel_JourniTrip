import json
import io
from contextlib import redirect_stdout
import sys
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException
from pydantic import ValidationError

from app.clients import openai_client
from app.core.internal import require_service_token
from app.modules.chatbot.intent_service import interpret_message
from app.modules.chatbot.prompts import CHATBOT_RULES, INTENT_SYSTEM_PROMPT, RESPONSE_SYSTEM_PROMPT
from app.modules.chatbot.schemas import InterpretRequest, TourIntent
from app.scripts.evaluate_chatbot import main as evaluate_chatbot


def run_sync(coro):
    try:
        coro.send(None)
    except StopIteration as result:
        return result.value
    finally:
        coro.close()
    raise RuntimeError("Test coroutine unexpectedly awaited real IO")


class TestChatbotIntent(unittest.TestCase):
    def test_contract_bounds_and_real_calendar_dates(self):
        for changes in ({"adults": -1}, {"children": 101}, {"duration_days": 181},
                        {"departure_from": "2026-02-30"}, {"themes": ["x"] * 6}, {"target_budget": -1},
                        {"destination_region": "Miền Bắc"}, {"departure_region": "unknown"}):
            with self.subTest(changes=changes), self.assertRaises(ValidationError):
                TourIntent(intent="search", **changes)
        with self.assertRaises(ValidationError):
            InterpretRequest(message="   ")
        with self.assertRaises(ValidationError):
            InterpretRequest(message="ok", previousQuestions=["x" * 1001])

    def test_prompt_roles_share_rules_without_schema_or_reply_confusion(self):
        self.assertTrue(INTENT_SYSTEM_PROMPT.startswith(CHATBOT_RULES))
        self.assertTrue(RESPONSE_SYSTEM_PROMPT.startswith(CHATBOT_RULES))
        self.assertIn("context_mode=refine", INTENT_SYSTEM_PROMPT)
        # Braces in the shared rules must not break RAG formatting.
        rendered = RESPONSE_SYSTEM_PROMPT.format(context='[{"price": 123}]', history="hello")
        self.assertIn('"price": 123', rendered)

    def test_interpreter_receives_validated_context_and_vietnam_today(self):
        model = AsyncMock(return_value=TourIntent(intent="search", context_mode="refine"))
        with patch("app.modules.chatbot.intent_service.invoke_structured", model):
            result = run_sync(interpret_message(InterpretRequest(
                message="Dưới 5 triệu thì sao", context=TourIntent(intent="search", destination="Đà Lạt"))))
        self.assertEqual(result.context_mode, "refine")
        args = model.call_args.args
        context = json.loads(args[2])
        self.assertEqual(context["context"]["destination"], "Đà Lạt")
        self.assertRegex(context["today"], r"^\d{4}-\d{2}-\d{2}$")
        self.assertEqual(model.call_args.kwargs["timeout"], 40.0)

    def test_region_filters_are_distinct_and_survive_interpreter_context(self):
        previous = TourIntent(intent="search", destination_region="central", departure_region="north")
        model = AsyncMock(return_value=TourIntent(intent="search", context_mode="refine", destination_region="south"))
        with patch("app.modules.chatbot.intent_service.invoke_structured", model):
            result = run_sync(interpret_message(InterpretRequest(message="còn miền Nam thì sao", context=previous)))
        self.assertEqual(result.destination_region, "south")
        context = json.loads(model.call_args.args[2])["context"]
        self.assertEqual(context["destination_region"], "central")
        self.assertEqual(context["departure_region"], "north")
        self.assertIsNone(TourIntent(intent="search").destination_region)

    def test_structured_response_accepts_fenced_json_and_validates_values(self):
        completion = AsyncMock(return_value='```json\n{"intent":"search","adults":2}\n```')
        with patch.object(openai_client, "call_chat_completion", completion):
            result = run_sync(openai_client.invoke_structured(TourIntent, "system", "user"))
        self.assertEqual(result.adults, 2)
        messages = completion.call_args.args[0]
        self.assertEqual(messages[1], {"role": "user", "content": "user"})
        with patch.object(openai_client, "call_chat_completion", AsyncMock(return_value='{"intent":"search","adults":-2}')):
            with self.assertRaises(ValidationError):
                run_sync(openai_client.invoke_structured(TourIntent, "system", "user"))

    def test_completion_maps_upstream_failures_without_leaking_response_body(self):
        request = httpx.Request("POST", "https://example.invalid/chat/completions")
        response = httpx.Response(429, request=request, json={"error": "private upstream details"})
        client = type("Client", (), {"post": AsyncMock(return_value=response)})()
        with patch.object(openai_client, "http_client", return_value=client), patch.object(openai_client, "api_key", return_value="test"):
            with self.assertRaises(openai_client.OpenAIInvocationError) as caught:
                run_sync(openai_client.call_chat_completion([]))
        self.assertEqual(caught.exception.status_code, 429)
        self.assertNotIn("private", str(caught.exception))

    def test_base_url_normalizes_trailing_slashes(self):
        with patch.object(openai_client.settings, "OPENAI_BASE_URL", " https://example.invalid/v1/// "):
            self.assertEqual(openai_client.base_url(), "https://example.invalid/v1")

    def test_internal_auth_rejects_missing_and_wrong_tokens(self):
        for authorization in ("", "Bearer invalid"):
            with self.subTest(authorization=authorization), self.assertRaises(HTTPException) as caught:
                require_service_token(authorization)
            self.assertEqual(caught.exception.status_code, 401)

    def test_prompt_evaluation_does_not_call_provider_without_live_flag(self):
        provider = AsyncMock()
        output = io.StringIO()
        with patch.object(sys, "argv", ["evaluate_chatbot", "--limit", "16"]), \
                patch("app.scripts.evaluate_chatbot.invoke_structured", provider), redirect_stdout(output):
            result = evaluate_chatbot()
        self.assertEqual(result, 0)
        self.assertEqual(json.loads(output.getvalue()), {"validated_cases": 16, "provider_called": False})
        provider.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()
