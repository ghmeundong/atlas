from dataclasses import dataclass


@dataclass(frozen=True)
class ToolDefinition:
    name: str
    category: str
    cost: float
    network: bool
    prerequisites: tuple[str, ...]
    produced_clues: tuple[str, ...]
    summary: str


TOOL_REGISTRY: dict[str, ToolDefinition] = {
    "exif": ToolDefinition(
        name="EXIF Metadata",
        category="metadata",
        cost=0.1,
        network=False,
        prerequisites=("photo",),
        produced_clues=("gps", "capture_time", "camera_direction", "focal_length"),
        summary="Extract GPS and capture metadata locally.",
    ),
    "geoclip": ToolDefinition(
        name="GeoCLIP Global + Korea",
        category="candidate generation",
        cost=2.0,
        network=False,
        prerequisites=("photo",),
        produced_clues=("location_candidates",),
        summary="Rank global locations and refine likely Korean candidates.",
    ),
    "ocr_poi": ToolDefinition(
        name="OCR + POI Search",
        category="text/POI",
        cost=1.5,
        network=True,
        prerequisites=("photo", "location_candidates",),
        produced_clues=("text", "poi_matches",),
        summary="Read local text, then search matching POI candidates within the selected region.",
    ),
    "facility_id_lookup": ToolDefinition(
        name="Facility ID Pattern Match",
        category="infrastructure",
        cost=1.2,
        network=True,
        prerequisites=("photo", "text",),
        produced_clues=("facility_id", "poi_matches",),
        summary="Match facility references in OSM; utility-pole IDs have no public coordinate lookup.",
    ),
    "clue_extract": ToolDefinition(
        name="Conditional Local Clue Extract",
        category="local clue/VLM",
        cost=3.0,
        network=False,
        prerequisites=("photo", "first_pass_analysis"),
        produced_clues=("sign_or_poi", "night_or_sky", "follow_up_tools"),
        summary="Run a local clue model only after lightweight analysis opens a relevant clue gate.",
    ),
    "reverse_image": ToolDefinition(
        name="Manual Reverse-Image Search",
        category="external search",
        cost=1.0,
        network=True,
        prerequisites=("photo", "privacy_approval"),
        produced_clues=("reverse_image_result", "source_url"),
        summary="Open Google Lens or Yandex manually, then paste approved results as source-linked evidence.",
    ),
}


def recommend_tools(stage_status: dict[str, str]) -> list[dict[str, object]]:
    """Return tool cards in execution order with honest stage states."""
    cards = []
    for tool_id, definition in TOOL_REGISTRY.items():
        status = stage_status.get(tool_id, "available")
        cards.append({
            "id": tool_id,
            "name": definition.name,
            "category": definition.category,
            "summary": definition.summary,
            "network": definition.network,
            "status": status,
        })
    return cards
