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

    def test_facility_lookup_review_preserves_full_ocr_text(self):
        main_js = (PROJECT_ROOT / "src" / "main.js").read_text(encoding="utf-8")

        self.assertIn("tool.id === 'facility_id_lookup'", main_js)
        self.assertIn("? ocrText", main_js)


if __name__ == "__main__":
    unittest.main()
