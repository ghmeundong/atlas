import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder

from atlas.evidence import Evidence
from atlas.pipeline import _build_result, run_auto_stages
from atlas import server
from atlas.stages.geoclip_stage import (
    _prepare_torch_compat,
    build_korea_gallery,
    run_geoclip_stage,
)


class _Tensor:
    def __init__(self, value):
        self.value = value

    def detach(self):
        return self

    def cpu(self):
        return self

    def flatten(self):
        return self

    def tolist(self):
        return self.value


class _FakeGeoCLIP:
    def predict(self, photo_path, top_k):
        self.photo_path = photo_path
        self.top_k = top_k
        return _Tensor([[37.5, 127.0], [35.1, 129.0]]), _Tensor([0.7, 0.3])


class Mvp1Tests(unittest.TestCase):
    def test_torch_compat_restores_removed_public_script_alias(self):
        def script(value):
            return value

        torch_module = SimpleNamespace(
            jit=SimpleNamespace(_script=SimpleNamespace(script=script))
        )

        _prepare_torch_compat(torch_module)

        self.assertIs(torch_module.jit.script, script)

    def test_korea_gallery_contains_seoul_and_excludes_western_sea(self):
        gallery = build_korea_gallery()

        self.assertGreater(len(gallery), 1_000)
        self.assertLess(len(gallery), 100_000)
        self.assertIn((37.5, 127.0), gallery)
        self.assertNotIn((37.5, 125.0), gallery)
        self.assertIn((33.3, 126.5), gallery)
        self.assertIn((37.5, 130.9), gallery)

    def test_geoclip_predictions_become_weighted_evidence(self):
        model = _FakeGeoCLIP()
        with (
            patch("atlas.stages.geoclip_stage._load_model", return_value=model),
            patch("atlas.stages.geoclip_stage._set_korea_gallery") as set_gallery,
        ):
            evidence = run_geoclip_stage("local-photo.jpg")

        self.assertEqual(model.photo_path, "local-photo.jpg")
        self.assertEqual(model.top_k, 10)
        set_gallery.assert_called_once_with(model)
        self.assertEqual(len(evidence), 2)
        self.assertEqual((evidence[0].lat, evidence[0].lon), (37.5, 127.0))
        self.assertEqual(evidence[0].weight, 0.7)
        self.assertEqual(evidence[0].radius_m, 10_000)

    def test_overseas_global_prediction_is_not_replaced_by_korean_results(self):
        model = _FakeGeoCLIP()
        model.predict = lambda photo_path, top_k: (
            _Tensor([[40.7128, -74.0060]]), _Tensor([1.0])
        )
        with (
            patch("atlas.stages.geoclip_stage._load_model", return_value=model),
            patch("atlas.stages.geoclip_stage._set_korea_gallery") as set_gallery,
        ):
            evidence = run_geoclip_stage("overseas-photo.jpg")

        set_gallery.assert_not_called()
        self.assertEqual((evidence[0].lat, evidence[0].lon), (40.7128, -74.0060))
        self.assertEqual(evidence[0].radius_m, 50_000)

    def test_nearby_exif_and_geoclip_evidence_fuse_on_candidate_board(self):
        exif = Evidence("exif", 37.5, 127.0, 30, 5, "EXIF GPS")
        geoclip = Evidence("geoclip", 37.5001, 127.0001, 10_000, 0.7, "GeoCLIP top-1")

        result, candidates = _build_result([exif, geoclip])

        self.assertEqual(len(candidates), 1)
        self.assertEqual((result.lat, result.lon), (37.5, 127.0))
        self.assertEqual(result.radius_m, 30)
        self.assertEqual(result.confidence, "medium")
        self.assertEqual(len(candidates[0].evidences), 2)

    def test_far_exif_and_geoclip_evidence_remain_separate_and_conflicted(self):
        exif = Evidence("exif", 37.5, 127.0, 30, 5, "EXIF GPS")
        geoclip = Evidence("geoclip", 35.1, 129.0, 10_000, 0.7, "GeoCLIP top-1")

        result, candidates = _build_result([exif, geoclip])

        self.assertEqual(len(candidates), 2)
        self.assertEqual(result.confidence, "low")
        self.assertTrue(result.contradictions)

    def test_analysis_json_encoding_preserves_nested_evidence(self):
        result, _ = _build_result([Evidence("exif", 37.5, 127.0, 30, 5, "EXIF GPS")])
        encoded = jsonable_encoder(result)

        self.assertEqual(encoded["lat"], 37.5)
        self.assertEqual(encoded["candidates"][0]["evidences"][0]["stage"], "exif")

    def test_analyze_endpoint_limits_paths_to_uploaded_files(self):
        with TemporaryDirectory() as directory:
            photo = Path(directory) / "photo.jpg"
            photo.write_bytes(b"image")
            with patch.object(server, "UPLOAD_DIR", Path(directory)):
                with patch.object(server, "run_auto_stages", return_value={"photo": "photo.jpg"}):
                    response = server.analyze("photo.jpg")
                self.assertEqual(response, {"photo": "photo.jpg"})
                with self.assertRaises(HTTPException) as error:
                    server.analyze("..\\outside.jpg")

        self.assertEqual(error.exception.status_code, 400)

    def test_pipeline_returns_exif_result_when_geoclip_is_unavailable(self):
        png = bytes.fromhex(
            "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
            "0000000b49444154789c636000020000050001a5f645400000000049454e44ae426082"
        )
        with patch("atlas.pipeline.run_geoclip_stage", side_effect=RuntimeError("GeoCLIP missing")):
            with unittest.mock.patch("pathlib.Path.open", autospec=True) as open_file:
                import io

                open_file.return_value.__enter__.return_value = io.BytesIO(png)
                result = run_auto_stages("no-exif.png")

        self.assertEqual(result["stages"]["geoclip"], "unavailable")
        self.assertEqual(result["stage_errors"]["geoclip"], "GeoCLIP missing")
        self.assertEqual(result["result"].confidence, "unknown")
        self.assertEqual(
            [tool["id"] for tool in result["recommendations"]],
            ["exif", "geoclip", "ocr_poi", "facility_id_lookup", "clue_extract", "reverse_image"],
        )


if __name__ == "__main__":
    unittest.main()