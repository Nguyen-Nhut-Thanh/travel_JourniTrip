from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace

import numpy as np

from app.search.vector_store import FlatVectorIndex, build_store, load_vectors, save_vectors


class TestChatbotVectors(unittest.TestCase):
    def test_cache_roundtrip_is_readable_and_does_not_leave_appended_npz_files(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "index.npz"
            save_vectors(path, "signature", [[1.0, 2.0], [3.0, 4.0]])
            self.assertEqual(load_vectors(path, "signature", 2), [[1.0, 2.0], [3.0, 4.0]])
            self.assertEqual([file.name for file in Path(temporary).iterdir()], ["index.npz"])
            self.assertIsNone(load_vectors(path, "changed", 2))
            self.assertIsNone(load_vectors(path, "signature", 3))

    def test_exact_fallback_returns_closest_tour_ids(self):
        index = FlatVectorIndex(ids=[1, 2, 3], vectors=np.array([[0, 0], [10, 10], [2, 2]], dtype=np.float32))
        self.assertEqual(index.search([1, 1], 2), [1, 3])

    def test_faiss_build_reuses_cached_embeddings_without_a_second_embedding_request(self):
        calls = []
        class FakeFaiss:
            @staticmethod
            def from_embeddings(pairs, model, metadatas):
                calls.append((list(pairs), metadatas))
                return "cached-index"
        with patch.dict("sys.modules", {"langchain_community.vectorstores": SimpleNamespace(FAISS=FakeFaiss)}), \
                patch("app.search.vector_store.embedding_model", return_value=object()):
            result = build_store([7], ["tour"], [[1.0, 2.0]])
        self.assertEqual(result, "cached-index")
        self.assertEqual(calls, [([("tour", [1.0, 2.0])], [{"tour_id": 7}])])


if __name__ == "__main__":
    unittest.main()
