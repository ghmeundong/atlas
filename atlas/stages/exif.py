"""Extract location and capture metadata from a local image's EXIF tags."""

from pathlib import Path
from typing import Any

import exifread

from ..config import EXIF_GPS_RADIUS_M, EXIF_GPS_WEIGHT
from ..evidence import Evidence


def _number(value: Any) -> float | None:
	numerator = getattr(value, "num", getattr(value, "numerator", None))
	denominator = getattr(value, "den", getattr(value, "denominator", None))
	if numerator is not None and denominator is not None:
		if denominator == 0:
			return None
		return float(numerator) / float(denominator)
	try:
		return float(value)
	except (TypeError, ValueError):
		return None


def _tag_text(tags: dict[str, Any], name: str) -> str | None:
	tag = tags.get(name)
	if tag is None:
		return None
	value = str(tag).strip()
	return value or None


def _gps_coordinate(tags: dict[str, Any], name: str, ref_name: str) -> float | None:
	coordinate = tags.get(name)
	reference = _tag_text(tags, ref_name)
	if coordinate is None or reference is None:
		return None

	values = getattr(coordinate, "values", coordinate)
	if len(values) != 3:
		return None
	degrees, minutes, seconds = (_number(value) for value in values)
	if degrees is None or minutes is None or seconds is None:
		return None

	result = degrees + minutes / 60 + seconds / 3600
	if reference.upper() in {"S", "W"}:
		result = -result
	elif reference.upper() not in {"N", "E"}:
		return None
	return result


def run_exif_stage(photo_path: str) -> dict[str, Any]:
	"""Return parsed EXIF metadata and a location evidence item when GPS exists."""
	with Path(photo_path).open("rb") as photo_file:
		tags = exifread.process_file(photo_file, details=False)

	latitude = _gps_coordinate(tags, "GPS GPSLatitude", "GPS GPSLatitudeRef")
	longitude = _gps_coordinate(tags, "GPS GPSLongitude", "GPS GPSLongitudeRef")
	direction = tags.get("GPS GPSImgDirection")
	focal_length = tags.get("EXIF FocalLength")
	focal_length_35mm = tags.get("EXIF FocalLengthIn35mmFilm")

	metadata = {
		"latitude": latitude,
		"longitude": longitude,
		"gps_direction_degrees": _number(getattr(direction, "values", [None])[0])
		if direction is not None and getattr(direction, "values", None)
		else None,
		"gps_direction_reference": _tag_text(tags, "GPS GPSImgDirectionRef"),
		"datetime_original": _tag_text(tags, "EXIF DateTimeOriginal"),
		"timezone_offset": _tag_text(tags, "EXIF OffsetTimeOriginal"),
		"focal_length_mm": _number(getattr(focal_length, "values", [None])[0])
		if focal_length is not None and getattr(focal_length, "values", None)
		else None,
		"focal_length_35mm": _number(getattr(focal_length_35mm, "values", [None])[0])
		if focal_length_35mm is not None and getattr(focal_length_35mm, "values", None)
		else None,
		"camera_make": _tag_text(tags, "Image Make"),
		"camera_model": _tag_text(tags, "Image Model"),
		"software": _tag_text(tags, "Image Software"),
	}

	evidence = []
	if latitude is not None and longitude is not None:
		evidence.append(
			Evidence(
				stage="exif",
				lat=latitude,
				lon=longitude,
				radius_m=EXIF_GPS_RADIUS_M,
				weight=EXIF_GPS_WEIGHT,
				detail="EXIF GPS coordinates (not independently verified)",
				source_group="local-first-pass",
				tool="exif",
				tool_version="exif-v1",
			)
		)

	return {"metadata": metadata, "evidence": evidence}
