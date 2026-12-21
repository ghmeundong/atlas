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
}


def recommend_tools(stage_status: dict[str, str]) -> list[dict[str, object]]:
    """Return MVP-1 tool cards in execution order with honest stage states."""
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
