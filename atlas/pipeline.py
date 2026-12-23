from math import asin, cos, exp, radians, sin, sqrt
from pathlib import Path
from uuid import uuid4
import re

from .config import (
    CANDIDATE_MERGE_DISTANCE_M,
    EVIDENCE_CONTRADICTION_DISTANCE_M,
    FACILITY_ID_RADIUS_M,
    FACILITY_ID_WEIGHT,
    OCR_POI_RADIUS_M,
    OCR_POI_WEIGHT,
    OVERPASS_DEFAULT_RADIUS_M,
)
from .adapters.api import search_address_nominatim, search_facility_id_overpass, search_poi_overpass
from .evidence import Candidate, Evidence, GeoResult
from .registry import recommend_tools
from .stages.exif import run_exif_stage
from .stages.geoclip_stage import run_geoclip_stage
from .stages.ocr_poi import extract_facility_ids, extract_sign_names, run_ocr_stage
from .stages.clue_extract import run_clue_extract, should_run_clue_extract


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
        if "facility_id" in supporting_stages or "ocr_poi" in supporting_stages:
            if best.score >= 3.0:
                confidence = "medium"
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

    try:
        ocr_result = run_ocr_stage(photo_path)
        stage_status["ocr"] = "completed" if ocr_result["text"] else "no_candidates"
        stage_errors.pop("ocr", None)
    except Exception as error:
        ocr_result = {"text": "", "sign_names": [], "facility_ids": []}
        stage_status["ocr"] = "failed"
        stage_errors["ocr"] = str(error)

    result, candidates = _build_result(evidence)

    candidates_for_gate = candidates if 'candidates' in locals() else []
    should_run, clue_reason = should_run_clue_extract(
        metadata=exif_result["metadata"],
        evidence=evidence,
        candidates=candidates_for_gate,
    )
    clue_result = {"clues": [], "recommended_next_tools": [], "detail": clue_reason, "ran": False}
    if should_run:
        try:
            clue_result = run_clue_extract(photo_path, ocr_result["text"])
            clue_result["ran"] = True
            clue_result["gate_reason"] = clue_reason
            stage_status["clue_extract"] = "completed"
        except Exception as error:
            clue_result.update({"ran": False, "gate_reason": clue_reason})
            stage_status["clue_extract"] = "failed"
            stage_errors["clue_extract"] = str(error)
    else:
        clue_result["gate_reason"] = clue_reason
        stage_status["clue_extract"] = "gated"

    stage_status.setdefault("reverse_image", "available")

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
        "ocr": ocr_result,
        "clue_extract": clue_result,
    }


def run_confirm_stages(
    photo_path: str,
    tool_id: str,
    *,
    text: str = "",
    lat: float | None = None,
    lon: float | None = None,
    radius_m: float = OVERPASS_DEFAULT_RADIUS_M,
    provider: str = "",
    result_urls: list[str] | None = None,
    result_text: str = "",
    result_lat: float | None = None,
    result_lon: float | None = None,
    outbound_image: str = "original",
) -> dict:
    """Run an explicitly approved network stage and merge evidence onto the board."""
    analysis = run_auto_stages(photo_path)
    evidence = list(analysis["evidence"])
    stage_status = dict(analysis["stages"])
    stage_errors = dict(analysis["stage_errors"])

    if tool_id not in {"ocr_poi", "facility_id_lookup", "reverse_image"}:
        raise ValueError(f"Unsupported confirm-stage tool: {tool_id}")

    if tool_id == "reverse_image":
        provider = provider.strip() or "Unknown provider"
        urls = [url.strip() for url in (result_urls or []) if url.strip()]
        pasted = result_text.strip()
        if not urls and not pasted:
            raise ValueError("Paste at least one reverse-image result URL or description")

        parsed_lat = result_lat
        parsed_lon = result_lon
        if parsed_lat is None or parsed_lon is None:
            coordinate_match = re.search(r"(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)", pasted)
            if coordinate_match:
                parsed_lat = float(coordinate_match.group(1))
                parsed_lon = float(coordinate_match.group(2))

        run_id = uuid4().hex
        detail = f"Manual reverse-image result submitted via {provider}"
        if outbound_image:
            detail += f" using the {outbound_image} image"
        if urls:
            detail += "; sources: " + ", ".join(urls)
        if pasted:
            detail += "; result: " + pasted

        evidence.append(Evidence(
            stage="reverse_image",
            lat=parsed_lat,
            lon=parsed_lon,
            radius_m=50.0,
            weight=5.0,
            detail=detail,
            network=True,
            source_group="user-confirmed-external",
            tool="reverse_image",
            run_id=run_id,
            tool_version="manual-paste-v1",
            attachments=[outbound_image, *urls],
            raw_output_ref=f"manual://{provider}/{run_id}",
        ))
        stage_status["reverse_image"] = "completed"
        result, candidates = _build_result(evidence)
        analysis.update({
            "status": "ready",
            "evidence": evidence,
            "candidates": candidates,
            "result": result,
            "stages": stage_status,
            "stage_errors": stage_errors,
            "recommendations": recommend_tools(stage_status),
            "confirm": {
                "tool_id": tool_id,
                "provider": provider,
                "result_urls": urls,
                "matches_added": 1,
                "automated_search": False,
                "outbound_image": outbound_image,
                "run_id": run_id,
            },
        })
        return analysis

    center_lat = lat
    center_lon = lon
    if center_lat is None or center_lon is None:
        result = analysis["result"]
        center_lat = result.lat
        center_lon = result.lon
    if center_lat is None or center_lon is None:
        raise ValueError("A candidate location is required before network POI search")

    ocr_result = run_ocr_stage(photo_path)
    recognized_text = (text or ocr_result["text"] or "").strip()
    sign_names = extract_sign_names(recognized_text)
    facility_ids = extract_facility_ids(recognized_text)

    if tool_id == "ocr_poi":
        queries = sign_names
        stage_status["ocr_poi"] = "completed" if queries else "no_candidates"
    else:
        unsupported_ids = [
            item["value"] for item in facility_ids if item["kind"] == "utility_pole"
        ]
        queries = [
            item for item in facility_ids if item["kind"] != "utility_pole"
        ]
        stage_status["facility_id_lookup"] = "completed" if queries else (
            "unavailable" if unsupported_ids else "no_candidates"
        )
        if unsupported_ids:
            stage_errors[tool_id] = (
                "No public coordinate lookup is available for utility-pole IDs: "
                + ", ".join(unsupported_ids)
            )
        queries = [item["value"] for item in queries]

    matches_added = 0
    for query in queries:
        try:
            if tool_id == "facility_id_lookup":
                matches = search_facility_id_overpass(
                    query, center_lat, center_lon, radius_m
                )
            else:
                matches = search_poi_overpass(query, center_lat, center_lon, radius_m)
                if not matches:
                    matches = search_address_nominatim(query, center_lat, center_lon, radius_m)
        except Exception as error:
            stage_errors[tool_id] = str(error)
            stage_status[tool_id] = "failed"
            continue

        for match in matches:
            if tool_id == "ocr_poi":
                evidence.append(Evidence(
                    "ocr_poi",
                    match["lat"],
                    match["lon"],
                    OCR_POI_RADIUS_M,
                    OCR_POI_WEIGHT,
                    f"OSM POI match for OCR sign/query '{query}': {match['name']}",
                    network=True,
                ))
            else:
                evidence.append(Evidence(
                    "facility_id",
                    match["lat"],
                    match["lon"],
                    FACILITY_ID_RADIUS_M,
                    FACILITY_ID_WEIGHT,
                    f"OSM reference '{query}' matched: {match['name']}",
                    network=True,
                ))
            matches_added += 1

    result, candidates = _build_result(evidence)
    analysis.update({
        "status": "ready",
        "evidence": evidence,
        "candidates": candidates,
        "result": result,
        "stages": stage_status,
        "stage_errors": stage_errors,
        "recommendations": recommend_tools(stage_status),
        "ocr": ocr_result,
        "confirm": {
            "tool_id": tool_id,
            "queries": queries,
            "matches_added": matches_added,
            "unsupported_ids": unsupported_ids if tool_id == "facility_id_lookup" else [],
        },
    })
    return analysis
