import os
import unittest
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import patch

from atlas.stages.clue_extract import run_clue_extract


class Mvp25ClueTests(unittest.TestCase):
    def test_disabled_vlm_uses_heuristic_without_network_request(self):
        with patch.dict(os.environ, {"ATLAS_ENABLE_VLM": "0"}, clear=False):
            with TemporaryDirectory() as directory:
                photo = Path(directory) / "photo.jpg"
                photo.write_bytes(b"image")
                with patch("atlas.stages.clue_extract._run_ollama_vlm") as vlm:
                    result = run_clue_extract(str(photo), "강남역 간판")

        vlm.assert_not_called()
        self.assertIn("sign_or_poi", result["clues"])
        self.assertIn("ocr_poi", result["recommended_next_tools"])
        self.assertEqual(result["source_group"], "local-vlm-fallback")

    def test_vlm_failure_is_reported_and_falls_back(self):
        with patch.dict(os.environ, {"ATLAS_ENABLE_VLM": "1"}, clear=False):
            with TemporaryDirectory() as directory:
                photo = Path(directory) / "photo.jpg"
                photo.write_bytes(b"image")
                with patch("atlas.stages.clue_extract._run_ollama_vlm", side_effect=RuntimeError("Ollama offline")):
                    result = run_clue_extract(str(photo), "밤 하늘")

        self.assertIn("Ollama offline", result["detail"])
        self.assertIn("night_or_sky", result["clues"])
        self.assertEqual(result["source_group"], "local-vlm-fallback-after-error")


if __name__ == "__main__":
    unittest.main()
