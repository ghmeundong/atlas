import struct
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from atlas.pipeline import run_auto_stages


def _tiff_entry(tag: int, field_type: int, count: int, value: bytes) -> bytes:
    return struct.pack("<HHI4s", tag, field_type, count, value)


def _gps_tiff() -> bytes:
    ifd0 = (
        struct.pack("<H", 1)
        + _tiff_entry(0x8825, 4, 1, struct.pack("<I", 26))
        + struct.pack("<I", 0)
    )
    gps_ifd = (
        struct.pack("<H", 4)
        + _tiff_entry(1, 2, 2, b"N\0\0\0")
        + _tiff_entry(2, 5, 3, struct.pack("<I", 80))
        + _tiff_entry(3, 2, 2, b"W\0\0\0")
        + _tiff_entry(4, 5, 3, struct.pack("<I", 104))
        + struct.pack("<I", 0)
    )
    rationals = b"".join(
        struct.pack("<II", numerator, 1)
        for numerator in (37, 30, 0, 127, 0, 0)
    )
    return b"II*\0" + struct.pack("<I", 8) + ifd0 + gps_ifd + rationals


class ExifStageTests(unittest.TestCase):
    def test_image_without_exif_returns_empty_location_evidence(self) -> None:
        png = bytes.fromhex(
            "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
            "0000000b49444154789c636000020000050001a5f645400000000049454e44ae426082"
        )
        with TemporaryDirectory() as directory:
            photo = Path(directory) / "no-exif.png"
            photo.write_bytes(png)

            with patch("atlas.pipeline.run_geoclip_stage", return_value=[]):
                result = run_auto_stages(str(photo))

        self.assertIsNone(result["metadata"]["latitude"])
        self.assertIsNone(result["metadata"]["longitude"])
        self.assertEqual(result["evidence"], [])

    def test_gps_coordinates_create_location_evidence(self) -> None:
        with TemporaryDirectory() as directory:
            photo = Path(directory) / "with-gps.tif"
            photo.write_bytes(_gps_tiff())

            with patch("atlas.pipeline.run_geoclip_stage", return_value=[]):
                result = run_auto_stages(str(photo))

        self.assertEqual(result["metadata"]["latitude"], 37.5)
        self.assertEqual(result["metadata"]["longitude"], -127.0)
        self.assertEqual(len(result["evidence"]), 1)
        self.assertEqual(result["evidence"][0].radius_m, 30.0)
        self.assertEqual(result["evidence"][0].weight, 5.0)


if __name__ == "__main__":
    unittest.main()