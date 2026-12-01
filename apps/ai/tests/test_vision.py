import io
import unittest
from unittest.mock import AsyncMock, patch

from PIL import Image

from app.modules.vision.landmark_model import decode_image_bytes
from app.modules.vision.predictor import LandmarkPredictor
from app.modules.vision.vision_service import recognize_landmark_bytes


def _run_sync(coro):
    try:
        coro.send(None)
    except StopIteration as exc:
        return exc.value
    raise RuntimeError("Coroutine did not finish synchronously")


def _sample_jpeg_bytes(color=(120, 160, 200), size=(256, 256)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="JPEG")
    return buf.getvalue()


class TestVisionModule(unittest.TestCase):
    def test_decode_rejects_tiny_image(self):
        tiny = _sample_jpeg_bytes(size=(32, 32))
        with self.assertRaises(ValueError):
            decode_image_bytes(tiny)

    def test_predictor_loads_and_predicts(self):
        predictor = LandmarkPredictor(device="cpu")
        self.assertEqual(len(predictor.classes), 15)
        img = Image.new("RGB", (256, 256), (90, 120, 150))
        result = predictor.predict(img)
        self.assertIn("prediction", result)
        self.assertEqual(len(result["candidates"]), 3)
        self.assertGreater(result["prediction"]["confidence"], 0.0)

    def test_low_confidence_triggers_openai_fallback(self):
        blank_bytes = _sample_jpeg_bytes()
        mock_fallback = AsyncMock(
            return_value={
                "identified": True,
                "name": "Vịnh Hạ Long",
                "city_province": "Quảng Ninh",
                "aliases": ["Ha Long Bay"],
                "description": "Kỳ quan thiên nhiên thế giới.",
            }
        )
        with patch("app.modules.vision.vision_service._fallback_openai_vision", mock_fallback):
            result = _run_sync(recognize_landmark_bytes(blank_bytes, "image/jpeg"))
        mock_fallback.assert_awaited_once()
        self.assertTrue(result.identified)
        self.assertEqual(result.source, "openai_vision")
        self.assertEqual(result.landmark_name, "Vịnh Hạ Long")
        self.assertEqual(result.city_province, "Quảng Ninh")


if __name__ == "__main__":
    unittest.main()
