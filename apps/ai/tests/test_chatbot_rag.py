from datetime import date, datetime
from decimal import Decimal
import unittest
from unittest.mock import AsyncMock, patch

from app.modules.chatbot.rag_service import run_advanced_rag
from app.modules.chatbot.tools.pricing import calculate_tour_price
from app.schemas import ChatRequest, Criteria


def run_sync(coro):
    try:
        coro.send(None)
    except StopIteration as result:
        return result.value
    finally:
        coro.close()
    raise RuntimeError("Unexpected real IO")


def tour(id_=1):
    return {
        "tour_id": id_, "tour_schedule_id": id_, "name": f"Đà Lạt {id_}", "tour_type": "domestic",
        "base_price": Decimal(3_000_000), "adult": None, "child": Decimal(1_500_000), "infant": Decimal(0),
        "discount_type": None, "discount_value": None, "start_date": datetime(2099, 12, 1),
        "duration_days": 3, "duration_nights": 2, "destinations": ["Đà Lạt"],
        "country_names": ["Việt Nam"], "region_names": [], "transport": "Xe",
    }


SEARCH = {"is_pricing": False, "is_voucher": False, "is_detail": False, "is_followup": False}


class TestChatbotRag(unittest.TestCase):
    def call(self, request, rows, destination=None, flags=None, failure=None, details=None):
        catalog = AsyncMock(return_value=rows)
        semantic = AsyncMock(return_value=[])
        completion = AsyncMock(return_value="Thông tin tour từ dữ liệu.", side_effect=failure)
        detail_tool = AsyncMock(return_value=details)
        with patch("app.modules.chatbot.rag_service.schedule_rows", catalog), \
                patch("app.modules.chatbot.rag_service.semantic_tour_ids", semantic), \
                patch("app.modules.chatbot.rag_service.call_chat_completion", completion), \
                patch("app.modules.chatbot.rag_service.parse_destination", return_value=destination), \
                patch("app.modules.chatbot.rag_service.detect_query_intent", return_value=flags or SEARCH), \
                patch("app.modules.chatbot.rag_service.get_tour_details", detail_tool):
            result = run_sync(run_advanced_rag(object(), request))
        return result, catalog, completion

    def test_outbound_budget_never_falls_back_to_domestic_tours(self):
        response, _, completion = self.call(ChatRequest(message="Tour nước ngoài dưới 4tr"), [tour()])
        self.assertEqual(response.tours, [])
        completion.assert_not_awaited()

    def test_unknown_destination_and_budget_do_not_return_unrelated_tours(self):
        response, _, completion = self.call(ChatRequest(message="Tour Mars dưới 4tr"), [tour()], destination="Mars")
        self.assertEqual(response.tours, [])
        completion.assert_not_awaited()

    def test_group_counts_and_date_filters_reach_catalog_and_survive_response(self):
        request = ChatRequest(message="2 người lớn 1 trẻ em", criteria=Criteria(date_from=date(2099, 12, 1)))
        response, catalog, _ = self.call(request, [tour()])
        criteria = catalog.call_args.args[1]
        self.assertEqual(criteria.counts, (2, 1, 0))
        self.assertEqual(criteria.date_from, date(2099, 12, 1))
        self.assertEqual(response.criteria.date_from, criteria.date_from)

    def test_quote_asks_for_a_specific_departure_instead_of_using_first_result(self):
        response, _, completion = self.call(ChatRequest(message="Tính giá cho 2 người lớn"), [tour(1), tour(2)], flags={**SEARCH, "is_pricing": True})
        self.assertIn("lịch khởi hành nào", response.reply)
        self.assertIsNone(response.focusedScheduleId)
        completion.assert_not_awaited()

    def test_quote_does_not_assume_one_adult_when_counts_are_missing(self):
        response, _, completion = self.call(ChatRequest(message="Tính giá tour này", focusedScheduleId=1), [tour()], flags={**SEARCH, "is_pricing": True, "is_followup": True})
        self.assertIn("số người lớn", response.reply)
        completion.assert_not_awaited()

    def test_generation_failure_uses_safe_fallback_without_a_second_paid_attempt(self):
        response, _, completion = self.call(ChatRequest(message="Tìm tour Đà Lạt"), [tour()], destination="Đà Lạt", failure=RuntimeError("private provider error"))
        self.assertEqual(completion.await_count, 1)
        self.assertEqual(len(response.tours), 1)
        self.assertNotIn("private", response.reply)

    def test_tour_policies_are_actually_included_in_grounding_context(self):
        details = {"itinerary": [], "hotels": [], "policies": [{"cancel": "Điều kiện hủy từ dữ liệu tour"}]}
        _, _, completion = self.call(ChatRequest(message="Chính sách tour này", focusedScheduleId=1), [tour()], flags={**SEARCH, "is_detail": True, "is_followup": True}, details=details)
        self.assertIn("Điều kiện hủy từ dữ liệu tour", completion.call_args.args[0][0]["content"])

    def test_legacy_quote_applies_the_same_promotion_to_published_child_prices(self):
        row = {**tour(), "discount_type": "percentage", "discount_value": Decimal(10)}
        _, total = calculate_tour_price(row, Criteria(adults=2, children=1))
        self.assertEqual(total, Decimal(6_750_000))


if __name__ == "__main__":
    unittest.main()
