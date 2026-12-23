import unittest
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent


class TerminalConfirmRegressionTests(unittest.TestCase):
    def test_review_and_run_prepares_terminal_command(self):
        confirmation_js = (PROJECT_ROOT / "src" / "tools" / "confirmation.js").read_text(encoding="utf-8")

        self.assertIn("atlas tool ${tool.id}", confirmation_js)
        self.assertIn("commandTerminal.setCommand(command)", confirmation_js)

    def test_terminal_supports_confirm_tool_commands(self):
        command_handler_js = (PROJECT_ROOT / "src" / "tools" / "command-handler.js").read_text(encoding="utf-8")
        confirmation_js = (PROJECT_ROOT / "src" / "tools" / "confirmation.js").read_text(encoding="utf-8")

        self.assertIn("async function handleTerminalCommand(command)", command_handler_js)
        self.assertIn("ocr_poi", command_handler_js)
        self.assertIn("facility_id_lookup", command_handler_js)
        self.assertIn("executeConfirmTool(tool, text, lat, lon)", command_handler_js)
        self.assertIn("--privacy-approved", command_handler_js)
        self.assertIn("sign_names?.join", confirmation_js)

    def test_reverse_image_review_requires_provider_and_source_fields(self):
        command_handler_js = (PROJECT_ROOT / "src" / "tools" / "command-handler.js").read_text(encoding="utf-8")
        confirmation_js = (PROJECT_ROOT / "src" / "tools" / "confirmation.js").read_text(encoding="utf-8")
        api_js = (PROJECT_ROOT / "src" / "api.js").read_text(encoding="utf-8")

        self.assertIn("openReverseImageProvider", command_handler_js)
        self.assertIn("Google Lens", command_handler_js)
        self.assertIn("Yandex Images", confirmation_js)
        self.assertIn("--open-provider", command_handler_js)
        self.assertIn("--result-url", command_handler_js)
        self.assertIn("--result-text", command_handler_js)
        self.assertIn("openReverseImageProvider", api_js)
        self.assertIn("commandTerminal.setCommand(command)", confirmation_js)

    def test_maplibre_online_tiles_require_confirmation(self):
        map_js = (PROJECT_ROOT / "src" / "map.js").read_text(encoding="utf-8")

        self.assertIn("maplibregl", map_js)
        self.assertIn("Enable vector map", map_js)
        self.assertIn("openfreemap.org", map_js)
        self.assertIn("window.confirm", map_js)

    def test_facility_lookup_review_preserves_full_ocr_text(self):
        confirmation_js = (PROJECT_ROOT / "src" / "tools" / "confirmation.js").read_text(encoding="utf-8")

        self.assertIn("tool.id === 'facility_id_lookup'", confirmation_js)
        self.assertIn("? ocrText", confirmation_js)


if __name__ == "__main__":
    unittest.main()
