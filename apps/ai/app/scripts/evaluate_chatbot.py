"""Validate chatbot scenarios; --live evaluates the configured model without database access."""
import argparse
import asyncio
from datetime import datetime
import json
from pathlib import Path

from app.clients.openai_client import close_http_client, invoke_structured
from app.modules.chatbot.intent_service import VN_TZ
from app.modules.chatbot.prompts import INTENT_SYSTEM_PROMPT
from app.modules.chatbot.schemas import InterpretRequest, TourIntent

CASES = Path(__file__).resolve().parents[2] / "tests/fixtures/chatbot_intents.json"


async def evaluate(cases: list[dict], prompt: str) -> int:
    capacity = asyncio.Semaphore(2)
    today = datetime.now(VN_TZ).date().isoformat()

    async def check(case):
        request = InterpretRequest.model_validate(case["request"])
        payload = {**request.model_dump(mode="json"), "today": today}
        try:
            async with capacity:
                answer = await invoke_structured(TourIntent, prompt, json.dumps(payload, ensure_ascii=False), timeout=30.0)
            actual = answer.model_dump(mode="json")
            differences = {field: {"expected": value, "actual": actual[field]}
                           for field, value in case["expected"].items() if actual[field] != value}
            report = {"case": case["id"], "passed": not differences, "differences": differences}
        except Exception as error:
            # Never print provider response bodies, credentials or request headers.
            report = {"case": case["id"], "passed": False, "error": type(error).__name__}
        print(json.dumps(report, ensure_ascii=True), flush=True)
        return report["passed"]

    try:
        results = await asyncio.gather(*(check(case) for case in cases))
    finally:
        await close_http_client()
    print(json.dumps({"passed": sum(results), "total": len(results)}), flush=True)
    return 0 if all(results) else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Call the AI provider configured in the root .env")
    parser.add_argument("--limit", type=int, default=8, help="Maximum scenarios, default 8")
    parser.add_argument("--prompt-file", type=Path, help="Optional baseline prompt for comparison")
    args = parser.parse_args()
    if args.limit < 1:
        parser.error("--limit must be positive")
    cases = json.loads(CASES.read_text(encoding="utf-8-sig"))[:args.limit]
    for case in cases:
        InterpretRequest.model_validate(case["request"])
        TourIntent.model_validate(case["expected"])
        unknown = set(case["expected"]) - set(TourIntent.model_fields)
        if unknown:
            parser.error(f"Unknown expected fields: {sorted(unknown)}")
    if not args.live:
        print(json.dumps({"validated_cases": len(cases), "provider_called": False}))
        return 0
    prompt = args.prompt_file.read_text(encoding="utf-8-sig") if args.prompt_file else INTENT_SYSTEM_PROMPT
    return asyncio.run(evaluate(cases, prompt))


if __name__ == "__main__":
    raise SystemExit(main())
