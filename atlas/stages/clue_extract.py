"""Conditional local clue extraction for MVP-2.5.

This stage deliberately gates expensive model work.  When no local VLM runtime is
available, it uses lightweight OCR/text heuristics and records that fallback.
"""

from __future__ import annotations

import base64
import json
import os
import re
from pathlib import Path
from urllib.request import Request, urlopen


SIGN_TERMS = ("간판", "상호", "마트", "카페", "호텔", "역", "은행", "약국", "버스", "교회")
NIGHT_TERMS = ("야간", "밤", "별", "달", "조명")


def should_run_clue_extract(*, metadata: dict, evidence: list, candidates: list) -> tuple[bool, str]:
    gps = metadata.get("gps")
    if gps:
        return False, "GPS is present; first-pass result does not need a VLM clue pass"
    if not candidates:
        return True, "GPS is absent and GeoCLIP produced no location candidates"
    if len(candidates) >= 2:
        top_scores = sorted((candidate.score for candidate in candidates), reverse=True)
        if len(top_scores) == 1 or top_scores[0] - top_scores[1] < 0.25:
            return True, "GPS is absent and candidates remain split"
    return False, "No MVP-2.5 clue gate is currently satisfied"


def _run_ollama_vlm(photo_path: str, ocr_text: str) -> tuple[list[str], list[str], str, dict]:
    host = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")
    model = os.getenv("OLLAMA_VLM_MODEL", "qwen2.5vl:7b")
    image_bytes = Path(photo_path).read_bytes()
    prompt = (
        "Analyze this photo for location clues. Return only JSON with keys "
        "'clues' and 'rationale'. clues must be chosen from: sign_or_poi, "
        "night_or_sky, crosswalk_or_infrastructure, no_high_confidence_clue. "
        f"OCR text: {ocr_text[:2000] or '(none)'}"
    )
    payload = {
        "model": model,
        "stream": False,
        "messages": [{
            "role": "user",
            "content": prompt,
            "images": [base64.b64encode(image_bytes).decode("ascii")],
        }],
        "options": {"temperature": 0},
    }
    request = Request(
        f"{host}/api/chat",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urlopen(request, timeout=600) as response:
        response_body = json.loads(response.read().decode("utf-8"))
    content = response_body.get("message", {}).get("content", "")
    match = re.search(r"\{.*\}", content, re.DOTALL)
    parsed = json.loads(match.group(0)) if match else {}
    allowed = {"sign_or_poi", "night_or_sky", "crosswalk_or_infrastructure", "no_high_confidence_clue"}
    clues = [item for item in parsed.get("clues", []) if item in allowed]
    if not clues:
        clues = ["no_high_confidence_clue"]

    follow_up = []
    if "sign_or_poi" in clues:
        follow_up.append("ocr_poi")
    if "night_or_sky" in clues:
        follow_up.append("night_sky")
    if "crosswalk_or_infrastructure" in clues:
        follow_up.append("infra_filter")
    rationale = str(parsed.get("rationale", "")).strip()
    provenance = {"tool_version": f"ollama:{model}", "source_group": "local-vlm"}
    return clues, sorted(set(follow_up)), rationale, provenance


def run_clue_extract(photo_path: str, ocr_text: str = "") -> dict:
    """Return structured clue flags and preserve the stage's raw input/output source."""
    text = ocr_text or ""
    lower = text.lower()
    clues = []
    follow_up = []
    detail = ""
    tool_version = "clue_extract-heuristic-v1"
    source_group = "local-vlm-fallback"

    if os.getenv("ATLAS_ENABLE_VLM", "0") == "1":
        try:
            clues, follow_up, detail, provenance = _run_ollama_vlm(photo_path, text)
            tool_version = provenance["tool_version"]
            source_group = provenance["source_group"]
        except Exception as error:
            detail = f"Local VLM unavailable; heuristic fallback used: {error}"
            source_group = "local-vlm-fallback-after-error"

    if not clues:
        if any(term in text for term in SIGN_TERMS):
            clues.append("sign_or_poi")
            follow_up.append("ocr_poi")
        if any(term in lower for term in NIGHT_TERMS):
            clues.append("night_or_sky")
            follow_up.append("night_sky")
        if not clues:
            clues.append("no_high_confidence_clue")

    raw_output = " | ".join(clues)
    return {
        "clues": clues,
        "recommended_next_tools": sorted(set(follow_up)),
        "detail": detail or ("Local MVP-2.5 clue gate found: " + raw_output),
        "raw_output_ref": f"local://clue_extract/{Path(photo_path).name}",
        "tool_version": tool_version,
        "source_group": source_group,
    }
