import unittest
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent


class PhotoModalRegressionTests(unittest.TestCase):
    def test_upload_preserves_modal_state_and_saved_name(self):
        photo_input_js = (PROJECT_ROOT / "src" / "photos" / "input.js").read_text(encoding="utf-8")

        self.assertIn("state.photoUploaded = true", photo_input_js)
        self.assertIn("state.uploadedSavedName = uploadedPhoto.savedName", photo_input_js)

    def test_modal_uses_only_escape_and_outside_click_to_close(self):
        photo_modal_js = (PROJECT_ROOT / "src" / "photos" / "modal.js").read_text(encoding="utf-8")
        style_css = (PROJECT_ROOT / "src" / "style.css").read_text(encoding="utf-8")

        self.assertNotIn("photo-modal-close", photo_modal_js)
        self.assertNotIn("photoModalImage.addEventListener('click'", photo_modal_js)
        self.assertIn("event.key === 'Escape'", photo_modal_js)
        self.assertIn("event.target === photoModal", photo_modal_js)
        self.assertNotIn(".photo-modal-close", style_css)


if __name__ == "__main__":
    unittest.main()
