import unittest
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent


class TerminalConfirmRegressionTests(unittest.TestCase):
    def test_review_and_run_prepares_terminal_command(self):
        main_js = (PROJECT_ROOT / "src" / "main.js").read_text(encoding="utf-8")

        self.assertIn("atlas tool ${tool.id}", main_js)
        self.assertIn("commandTerminal.setCommand(command)", main_js)

    def test_terminal_supports_confirm_tool_commands(self):
        main_js = (PROJECT_ROOT / "src" / "main.js").read_text(encoding="utf-8")

        self.assertIn("async function handleTerminalCommand(command)", main_js)
        self.assertIn("ocr_poi", main_js)
        self.assertIn("facility_id_lookup", main_js)
        self.assertIn("executeConfirmTool(tool, text, lat, lon)", main_js)
        self.assertIn("--privacy-approved", main_js)
        self.assertIn("sign_names?.join", main_js)

    def test_reverse_image_review_requires_provider_and_source_fields(self):
        main_js = (PROJECT_ROOT / "src" / "main.js").read_text(encoding="utf-8")
        api_js = (PROJECT_ROOT / "src" / "api.js").read_text(encoding="utf-8")

        self.assertIn("openReverseImageProvider", main_js)
        self.assertIn("Google Lens", main_js)
        self.assertIn("Yandex Images", main_js)
        self.assertIn("--open-provider", main_js)
        self.assertIn("--result-url", main_js)
        self.assertIn("--result-text", main_js)
        self.assertIn("openReverseImageProvider", api_js)
        self.assertIn("commandTerminal.setCommand(command)", main_js)

    def test_maplibre_online_tiles_require_confirmation(self):
        map_js = (PROJECT_ROOT / "src" / "map.js").read_text(encoding="utf-8")

        self.assertIn("maplibregl", map_js)
        self.assertIn("Enable online OSM tiles", map_js)
        self.assertIn("window.confirm", map_js)

    def test_facility_lookup_review_preserves_full_ocr_text(self):
        main_js = (PROJECT_ROOT / "src" / "main.js").read_text(encoding="utf-8")

        self.assertIn("tool.id === 'facility_id_lookup'", main_js)
        self.assertIn("? ocrText", main_js)


if __name__ == "__main__":
    unittest.main()
