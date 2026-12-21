from math import asin, cos, exp, radians, sin, sqrt
from pathlib import Path

from .config import CANDIDATE_MERGE_DISTANCE_M, EVIDENCE_CONTRADICTION_DISTANCE_M
from .evidence import Candidate, Evidence, GeoResult
from .registry import recommend_tools
from .stages.exif import run_exif_stage
from .stages.geoclip_stage import run_geoclip_stage


def _distance_m(first: Evidence, second: Evidence) -> float:
    latitude_delta = radians((second.lat or 0) - (first.lat or 0))
    longitude_delta = radians((second.lon or 0) - (first.lon or 0))
    latitude_first = radians(first.lat or 0)
    latitude_second = radians(second.lat or 0)
    haversine = (
        sin(latitude_delta / 2) ** 2
        + cos(latitude_first) * cos(latitude_second) * sin(longitude_delta / 2) ** 2
    )
    return 6_371_000 * 2 * asin(sqrt(haversine))


def _build_result(evidence: list[Evidence]) -> tuple[GeoResult, list[Candidate]]:
    positioned = [item for item in evidence if item.lat is not None and item.lon is not None]
    anchors: list[Evidence] = []
    for item in sorted(positioned, key=lambda value: value.weight, reverse=True):
        if not any(
            _distance_m(item, anchor) <= CANDIDATE_MERGE_DISTANCE_M
            for anchor in anchors
        ):
            anchors.append(item)

    candidates = []
    for anchor in anchors:
        nearby = [
            item for item in positioned
            if _distance_m(item, anchor) <= max(100, item.radius_m * 3)
        ]
        score = sum(
            item.weight * exp(-(_distance_m(item, anchor) ** 2) / (2 * item.radius_m**2))
            for item in positioned
        )
        candidates.append(Candidate(anchor.lat, anchor.lon, score, nearby))
    candidates.sort(key=lambda candidate: candidate.score, reverse=True)

    contradictions = []
    gps_evidence = [item for item in positioned if item.stage == "exif"]
    geo_evidence = [item for item in positioned if item.stage == "geoclip"]
    if gps_evidence and geo_evidence:
        closest_distance = min(_distance_m(gps, geo) for gps in gps_evidence for geo in geo_evidence)
        if closest_distance > EVIDENCE_CONTRADICTION_DISTANCE_M:
            contradictions.append(
                f"EXIF GPS and GeoCLIP candidates disagree by at least {closest_distance / 1000:.0f} km."
            )

    if not candidates:
        result = GeoResult(None, None, None, "unknown", [], contradictions)
    else:
        best = candidates[0]
        supporting_stages = {item.stage for item in best.evidences}
        radius_m = min(item.radius_m for item in best.evidences)
        confidence = "medium" if "exif" in supporting_stages else "low"
        if contradictions:
            confidence = "low"
        result = GeoResult(best.lat, best.lon, radius_m, confidence, candidates, contradictions)
    return result, candidates


def run_auto_stages(photo_path: str) -> dict:
    """Run the implemented local automatic stages for a photo."""
    exif_result = run_exif_stage(photo_path)
    evidence = list(exif_result["evidence"])
    stage_status = {"exif": "completed"}
    stage_errors = {}

    try:
        geoclip_evidence = run_geoclip_stage(photo_path)
        evidence.extend(geoclip_evidence)
        stage_status["geoclip"] = "completed" if geoclip_evidence else "no_candidates"
    except Exception as error:
        stage_status["geoclip"] = "unavailable" if isinstance(error, RuntimeError) else "failed"
        stage_errors["geoclip"] = str(error)

    result, candidates = _build_result(evidence)
    return {
        "photo": Path(photo_path).name,
        "status": "ready",
        "metadata": exif_result["metadata"],
        "evidence": evidence,
        "candidates": candidates,
        "result": result,
        "stages": stage_status,
        "stage_errors": stage_errors,
        "recommendations": recommend_tools(stage_status),
    }
