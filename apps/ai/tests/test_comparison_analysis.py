import json
import unittest
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from pydantic import ValidationError

from app.api.comparison_internal_routes import compare_tours_endpoint
from app.modules.comparison.analysis_service import analyze_comparison
from app.modules.comparison.schemas import TourCompareAnalysis, TourCompareRequest


def run_sync(coro):
    try:
        coro.send(None)
    except StopIteration as result:
        return result.value
    finally:
        coro.close()
    raise RuntimeError("Unexpected real IO")


def request():
    return TourCompareRequest(tours=[{
        "tour_id": id_, "name": f"Tour {id_}", "code": f"T{id_}", "price": 2_000_000,
        "price_basis": "schedule", "duration": "3 ngày 2 đêm", "duration_days": 3,
        "departure": "Cần Thơ", "bookable": True, "hotel": "Khách sạn Hoa (3 sao)",
        "cuisine": "Ăn theo lịch trình", "itinerary_summary": ["Ngày 1: Chợ nổi"],
    } for id_ in (1, 2)], comparison_summary="Giá hai lịch bằng nhau.")


def analysis(ids=(1, 2)):
    return TourCompareAnalysis.model_validate({
        "verdict": {"summary": "Hai tour khác tuyến điểm.", "best_for": [
            {"tour_id": id_, "tour_name": f"Tour {id_}", "recommendation": "Chọn theo tuyến điểm bạn muốn ghé.",
             "strengths": ["Có lịch trình công bố."], "considerations": []} for id_ in ids]},
        "key_tradeoff": "Ưu tiên tuyến điểm và số ngày bạn có.",
    })


class TestComparisonAnalysis(unittest.TestCase):
    def test_request_requires_unique_selected_tours(self):
        payload = request().model_dump()
        payload["tours"][1]["tour_id"] = 1
        with self.assertRaises(ValidationError):
            TourCompareRequest.model_validate(payload)

    def test_grounding_contains_separate_hotels_meals_itinerary_and_computed_summary(self):
        model = AsyncMock(return_value=analysis())
        with patch("app.modules.comparison.analysis_service.invoke_structured", model):
            result = run_sync(analyze_comparison(request()))
        self.assertEqual(len(result.verdict.best_for), 2)
        content = json.loads(model.call_args.args[2])
        self.assertEqual(content["comparison_summary"], "Giá hai lịch bằng nhau.")
        self.assertIn("3 sao", content["tours"][0]["hotel"])
        self.assertEqual(content["tours"][0]["cuisine"], "Ăn theo lịch trình")
        self.assertIn("Chợ nổi", content["tours"][0]["itinerary_summary"][0])
        self.assertEqual(model.call_args.kwargs["timeout"], 12.0)

    def test_unknown_duplicate_or_missing_tour_analysis_is_rejected(self):
        for ids in ((1, 999), (1, 1), (1, 2, 3)):
            with self.subTest(ids=ids), patch("app.modules.comparison.analysis_service.invoke_structured", AsyncMock(return_value=analysis(ids))):
                with self.assertRaises(ValueError):
                    run_sync(analyze_comparison(request()))

    def test_excessive_or_empty_insights_fail_validation(self):
        payload = analysis().model_dump()
        payload["verdict"]["best_for"][0]["strengths"] = ["x"] * 4
        with self.assertRaises(ValidationError):
            TourCompareAnalysis.model_validate(payload)
        payload = analysis().model_dump()
        payload["verdict"]["summary"] = ""
        with self.assertRaises(ValidationError):
            TourCompareAnalysis.model_validate(payload)

    def test_unknown_price_and_missing_hotel_remain_explicitly_unknown(self):
        payload = request().model_dump()
        payload["tours"][0].update(price=None, price_basis="unpublished", bookable=False, hotel="")
        parsed = TourCompareRequest.model_validate(payload)
        self.assertIsNone(parsed.tours[0].price)
        self.assertEqual(parsed.tours[0].hotel, "")

    def test_route_returns_controlled_failure_without_provider_details(self):
        with patch("app.api.comparison_internal_routes.api_key", return_value="test"), \
                patch("app.api.comparison_internal_routes.analyze_comparison", AsyncMock(side_effect=ValueError("private provider details"))):
            with self.assertRaises(HTTPException) as caught:
                run_sync(compare_tours_endpoint(request()))
        self.assertEqual(caught.exception.status_code, 503)
        self.assertNotIn("private", caught.exception.detail)


if __name__ == "__main__":
    unittest.main()
