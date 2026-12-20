from dataclasses import dataclass


@dataclass(frozen=True)
class ToolDefinition:
    name: str
    category: str
    cost: float
    network: bool
    prerequisites: tuple[str, ...]
    produced_clues: tuple[str, ...]


TOOL_REGISTRY: dict[str, ToolDefinition] = {}
