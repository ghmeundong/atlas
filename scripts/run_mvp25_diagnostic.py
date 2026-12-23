"""Run the MVP-2.5 20-photo diagnostic from a manifest.

Manifest format:
[
  {"photo":"/path/photo.jpg","lat":37.497,"lon":127.027},
  ...
]

Usage:
  .venv\Scripts\python.exe scripts\run_mvp25_diagnostic.py manifest.json
"""

from __future__ import annotations

import json
import math
import statistics
import sys
from pathlib import Path

from atlas.pipeline import run_auto_stages


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    lat1_rad, lat2_rad = math.radians(lat1), math.radians(lat2)
    delta_lat = math.radians(lat2 - lat1)
    delta_lon = math.radians(lon2 - lon1)
    value = math.sin(delta_lat / 2) ** 2 + math.cos(lat1_rad) * math.cos(lat2_rad) * math.sin(delta_lon / 2) ** 2
    return 6371000 * 2 * math.asin(math.sqrt(value))


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: run_mvp25_diagnostic.py <manifest.json>")
        return 2

    manifest_path = Path(sys.argv[1])
    entries = json.loads(manifest_path.read_text(encoding="utf-8"))
    if not isinstance(entries, list) or not entries:
        raise SystemExit("Manifest must be a non-empty JSON list")

    errors = []
    failures = []
    within_1000m = 0
    for entry in entries:
        photo = Path(entry["photo"])
        if not photo.is_file():
            failures.append({"photo": str(photo), "type": "missing_photo"})
            continue
        try:
            analysis = run_auto_stages(str(photo))
            result = analysis["result"]
            if result.lat is None or result.lon is None:
                failures.append({"photo": str(photo), "type": "unknown_result"})
                continue
            error = haversine_m(float(entry["lat"]), float(entry["lon"]), result.lat, result.lon)
            errors.append(error)
            if error <= 1000:
                within_1000m += 1
        except Exception as error:
            failures.append({"photo": str(photo), "type": type(error).__name__, "detail": str(error)})

    report = {
        "sample_size": len(entries),
        "successful_results": len(errors),
        "median_error_m": statistics.median(errors) if errors else None,
        "within_1000m": within_1000m,
        "within_1000m_share": (within_1000m / len(errors)) if errors else None,
        "failure_types": failures,
        "radius_m_for_share": 1000,
        "calibration_status": "diagnostic_only",
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
