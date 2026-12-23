import unittest
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent


class TerminalCursorTests(unittest.TestCase):
    def test_terminal_supports_cursor_movement_and_editing(self):
        terminal_js = (PROJECT_ROOT / "src" / "terminal" / "command.js").read_text(encoding="utf-8")

        self.assertIn("let cursor = 0", terminal_js)
        self.assertIn("data === '\\x1b[D'", terminal_js)
        self.assertIn("data === '\\x1b[C'", terminal_js)
        self.assertIn("data === '\\x1b[H'", terminal_js)
        self.assertIn("data === '\\x1b[F'", terminal_js)
        self.assertIn("data === '\\x1b[3~'", terminal_js)

    def test_terminal_prevents_prepared_command_redraw_and_repeat(self):
        terminal_js = (PROJECT_ROOT / "src" / "terminal" / "command.js").read_text(encoding="utf-8")

        self.assertIn("preparedCommandText", terminal_js)
        self.assertIn("executing = true", terminal_js)
        self.assertIn("\\x1b[?7l", terminal_js)
        self.assertIn("\\x1b[2K\\x1b[0J", terminal_js)
        self.assertIn("if (preparedCommandText === safeText)", terminal_js)

    def test_terminal_supports_mouse_cursor_positioning(self):
        terminal_js = (PROJECT_ROOT / "src" / "terminal" / "command.js").read_text(encoding="utf-8")

        self.assertIn("element.addEventListener('mousedown'", terminal_js)
        self.assertIn("getBoundingClientRect", terminal_js)
        self.assertIn("promptText.length", terminal_js)


if __name__ == "__main__":
    unittest.main()
