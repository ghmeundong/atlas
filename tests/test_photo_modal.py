import unittest
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent


class PhotoModalRegressionTests(unittest.TestCase):
    def test_upload_preserves_modal_state_and_saved_name(self):
        main_js = (PROJECT_ROOT / "src" / "main.js").read_text(encoding="utf-8")

        self.assertIn("photoUploaded = true", main_js)
        self.assertIn("uploadedSavedName = uploadedPhoto.savedName", main_js)

    def test_modal_uses_only_escape_and_outside_click_to_close(self):
        main_js = (PROJECT_ROOT / "src" / "main.js").read_text(encoding="utf-8")
        style_css = (PROJECT_ROOT / "src" / "style.css").read_text(encoding="utf-8")

        self.assertNotIn("photo-modal-close", main_js)
        self.assertNotIn("photoModalImage.addEventListener('click'", main_js)
        self.assertIn("event.key === 'Escape'", main_js)
        self.assertIn("event.target === photoModal", main_js)
        self.assertNotIn(".photo-modal-close", style_css)


if __name__ == "__main__":
    unittest.main()
