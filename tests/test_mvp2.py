import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi import HTTPException

from atlas import server
from atlas.pipeline import run_confirm_stages
from atlas.stages.ocr_poi import extract_facility_ids, extract_sign_names


class Mvp2Tests(unittest.TestCase):
    def test_ocr_text_extracts_sign_names_and_facility_ids(self):
        text = "강남역 광장\n버스정류장 22002\n서울중앙교\n전주 번호 102-3"

        names = extract_sign_names(text)
        facilities = extract_facility_ids(text)

        self.assertIn("강남역 광장", names)
        self.assertIn({"kind": "bus_stop", "value": "22002"}, facilities)
        self.assertIn({"kind": "utility_pole", "value": "102-3"}, facilities)

    def test_confirm_poi_search_adds_location_evidence(self):
        png = bytes.fromhex(
            "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
            "0000000b49444154789c636000020000050001a5f645400000000049454e44ae426082"
        )
        with TemporaryDirectory() as directory:
            photo = Path(directory) / "photo.png"
            photo.write_bytes(png)

            with (
                patch("atlas.pipeline.run_geoclip_stage", return_value=[]),
                patch("atlas.pipeline.run_ocr_stage", return_value={
                    "text": "강남역 광장",
                    "sign_names": ["강남역 광장"],
                    "facility_ids": [],
                }),
                patch("atlas.pipeline.search_poi_overpass", return_value=[{
                    "name": "강남역 광장",
                    "lat": 37.497,
                    "lon": 127.027,
                }]),
            ):
                result = run_confirm_stages(
                    str(photo), "ocr_poi", lat=37.497, lon=127.027
                )

        self.assertEqual(result["confirm"]["matches_added"], 1)
        evidence = [item for item in result["evidence"] if item.stage == "ocr_poi"]
        self.assertEqual(len(evidence), 1)
        self.assertTrue(evidence[0].network)

    def test_facility_lookup_uses_exact_reference_and_skips_pole_ids(self):
        with TemporaryDirectory() as directory:
            photo = Path(directory) / "photo.png"
            photo.write_bytes(b"image")

            with (
                patch("atlas.pipeline.run_geoclip_stage", return_value=[]),
                patch("atlas.pipeline.run_ocr_stage", return_value={
                    "text": "버스정류장 22002\n전주 번호 102-3",
                    "sign_names": [],
                    "facility_ids": [
                        {"kind": "bus_stop", "value": "22002"},
                        {"kind": "utility_pole", "value": "102-3"},
                    ],
                }),
                patch("atlas.pipeline.search_facility_id_overpass", return_value=[{
                    "name": "강남역 정류장",
                    "lat": 37.497,
                    "lon": 127.027,
                }]) as lookup,
                patch("atlas.pipeline.search_poi_overpass") as poi_search,
            ):
                result = run_confirm_stages(
                    str(photo), "facility_id_lookup", lat=37.497, lon=127.027
                )

        lookup.assert_called_once_with("22002", 37.497, 127.027, 5000.0)
        poi_search.assert_not_called()
        self.assertEqual(result["confirm"]["unsupported_ids"], ["102-3"])
        self.assertEqual(result["confirm"]["matches_added"], 1)
        evidence = [item for item in result["evidence"] if item.stage == "facility_id"]
        self.assertEqual(len(evidence), 1)

    def test_reverse_image_pasted_result_preserves_provenance(self):
        with TemporaryDirectory() as directory:
            photo = Path(directory) / "photo.png"
            photo.write_bytes(b"image")

            with (
                patch("atlas.pipeline.run_geoclip_stage", return_value=[]),
                patch("atlas.pipeline.run_ocr_stage", return_value={
                    "text": "", "sign_names": [], "facility_ids": []
                }),
            ):
                result = run_confirm_stages(
                    str(photo),
                    "reverse_image",
                    provider="Google Lens",
                    result_urls=["https://example.com/result"],
                    result_text="Matched place 37.497,127.027",
                    outbound_image="crop",
                )

        evidence = [item for item in result["evidence"] if item.stage == "reverse_image"]
        self.assertEqual(len(evidence), 1)
        self.assertTrue(evidence[0].network)
        self.assertEqual(evidence[0].source_group, "user-confirmed-external")
        self.assertEqual(evidence[0].tool, "reverse_image")
        self.assertIn("https://example.com/result", evidence[0].detail)
        self.assertEqual(evidence[0].lat, 37.497)
        self.assertEqual(evidence[0].lon, 127.027)
        self.assertFalse(result["confirm"]["automated_search"])

    def test_reverse_image_open_requires_privacy_approval(self):
        request = server.ReverseImageOpenRequest(
            provider="Google Lens",
            outbound_image="original",
            privacy_approved=False,
        )
        with self.assertRaises(HTTPException) as error:
            server.open_reverse_image(request)
        self.assertEqual(error.exception.status_code, 409)

    def test_confirm_endpoint_requires_privacy_approval(self):
        with TemporaryDirectory() as directory:
            photo = Path(directory) / "photo.png"
            photo.write_bytes(b"image")
            with patch.object(server, "UPLOAD_DIR", Path(directory)):
                request = server.ConfirmToolRequest(
                    saved_name="photo.png",
                    lat=37.497,
                    lon=127.027,
                    privacy_approved=False,
                )
                with self.assertRaises(HTTPException) as error:
                    server.run_confirm_tool("ocr_poi", request)

        self.assertEqual(error.exception.status_code, 409)


if __name__ == "__main__":
    unittest.main()
