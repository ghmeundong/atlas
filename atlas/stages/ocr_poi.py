"""OCR and facility-ID parsing stage."""

from __future__ import annotations

import re


FACILITY_PATTERNS = (
    ("bus_stop", re.compile(r"(?:버스정류장|정류장)[^0-9A-Za-z가-힣]*([A-Z]?\d{5,7})", re.I)),
    ("bridge", re.compile(r"(?:교량명|교량)[^가-힣A-Za-z0-9]*([가-힣A-Za-z0-9 ]{2,30}교)")),
    ("utility_pole", re.compile(r"(?:전주|전봇대)[^0-9]*(\d{2,6}(?:-[0-9]+)?)")),
    ("road_sign", re.compile(r"(?:표지판|이정표|도로명|도로)[^가-힣A-Za-z0-9]*(.{2,20})")),
    ("phone", re.compile(r"(?:0(?:2|3[1-3]|4[1-4]|5[1-5]|6[1-4])-?\d{3,4}-?\d{4})")),
)


def extract_facility_ids(text: str) -> list[dict[str, str]]:
    """Extract reviewable facility identifiers from OCR text."""
    matches: list[dict[str, str]] = []
    normalized = " ".join((text or "").split())
    for kind, pattern in FACILITY_PATTERNS:
        for match in pattern.finditer(normalized):
            value = match.group(1).strip() if match.lastindex else match.group(0).strip()
            if value:
                matches.append({"kind": kind, "value": value})
    return matches


def extract_sign_names(text: str) -> list[str]:
    """Return short text candidates that are likely POI/sign names."""
    lines = [line.strip(" \t\r\n·ㆍ[]()") for line in (text or "").splitlines()]
    candidates = []
    for line in lines:
        compact = "".join(line.split())
        if 2 <= len(compact) <= 30:
            if re.search(r"[가-힣A-Za-z]", line):
                candidates.append(line)
    return list(dict.fromkeys(candidates))[:10]


def _run_paddleocr(photo_path: str) -> str:
    try:
        from paddleocr import PaddleOCR  # pyright: ignore[reportMissingImports]
    except Exception:
        return ""

    engine = PaddleOCR(use_angle_cls=True, lang="korean")
    result = engine.ocr(photo_path, cls=True)
    if not result:
        return ""

    lines = []
    for page in result:
        if not page:
            continue
        for item in page:
            if len(item) >= 2 and isinstance(item[1], tuple):
                lines.append(str(item[1][0]))
    return "\n".join(lines)


def _run_tesseract(photo_path: str) -> str:
    try:
        import pytesseract
        from PIL import Image
    except Exception:
        return ""

    try:
        with Image.open(photo_path) as image:
            return pytesseract.image_to_string(image, lang="kor+eng")
    except Exception:
        try:
            return pytesseract.image_to_string(photo_path, lang="eng")
        except Exception:
            return ""


def run_ocr_stage(photo_path: str) -> dict:
    """Run local OCR if an engine is available; never require OCR to continue."""
    text = _run_paddleocr(photo_path)
    if not text:
        text = _run_tesseract(photo_path)

    return {
        "text": text.strip(),
        "sign_names": extract_sign_names(text),
        "facility_ids": extract_facility_ids(text),
    }
