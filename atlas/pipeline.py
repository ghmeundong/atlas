from .evidence import Evidence


def run_auto_stages(photo_path: str) -> dict:
    """자동 단계의 최종 구현 지점을 제공하는 스캐폴드다."""
    return {
        "photo": photo_path,
        "status": "ready",
        "evidence": [],
    }
