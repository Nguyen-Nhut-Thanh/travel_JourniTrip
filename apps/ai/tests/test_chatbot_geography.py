import unittest
from unittest.mock import AsyncMock, patch

from app.core.extractor import parse_destination
from app.core.vietnam import PROVINCES, canonical_province
from app.modules.chatbot.intent_service import interpret_message
from app.modules.chatbot.schemas import InterpretRequest, TourIntent
from app.search.catalog import matches_destination


def run_sync(coro):
    try:
        coro.send(None)
    except StopIteration as result:
        return result.value
    finally:
        coro.close()
    raise RuntimeError("Test unexpectedly awaited real IO")


class TestChatbotGeography(unittest.TestCase):
    def test_shared_current_provinces_and_old_names(self):
        self.assertEqual(len(PROVINCES), 34)
        self.assertEqual(len({province['code'] for province in PROVINCES}), 34)
        for old, current in [('Quảng Nam', 'Đà Nẵng'), ('Bình Dương', 'Hồ Chí Minh'),
                             ('Kiên Giang', 'An Giang'), ('Đắk Nông', 'Lâm Đồng'), ('Bắc Giang', 'Bắc Ninh')]:
            with self.subTest(old=old):
                self.assertEqual(canonical_province(old), current)
                self.assertEqual(parse_destination(f'Tìm tour {old}'), current)

    def test_landmarks_stay_specific(self):
        for landmark in ['Đà Lạt', 'Hội An', 'Phú Quốc', 'Nha Trang']:
            with self.subTest(landmark=landmark):
                self.assertIsNone(canonical_province(landmark))
                self.assertEqual(parse_destination(f'Tour {landmark}'), landmark)
        self.assertFalse(matches_destination('Hội An', {'name': 'Khám phá Đà Nẵng', 'ancestor_names': ['Đà Nẵng']}))

    def test_legacy_regions_require_catalog_region_ancestry(self):
        row = {'name': 'Tour Miền Bắc', 'destinations': ['Thanh Hóa'], 'region_names': ['Miền Trung']}
        self.assertFalse(matches_destination('miền Bắc', row))
        self.assertTrue(matches_destination('miền Trung', row))
        self.assertFalse(matches_destination('miền Bắc', {'name': 'Tour Hà Nội', 'destinations': ['Hà Nội']}))
        self.assertTrue(matches_destination('Lâm Đồng', {'name': 'Tour', 'destinations': ['Đà Lạt'], 'ancestor_names': ['Lâm Đồng']}))

    def test_interpretation_canonicalizes_both_administrative_fields(self):
        result = TourIntent(intent='search', destination='Quảng Nam', departure='Bình Dương')
        with patch('app.modules.chatbot.intent_service.invoke_structured', AsyncMock(return_value=result)):
            answer = run_sync(interpret_message(InterpretRequest(message='Tour Quảng Nam từ Bình Dương')))
        self.assertEqual(answer.destination, 'Đà Nẵng')
        self.assertEqual(answer.departure, 'Hồ Chí Minh')
