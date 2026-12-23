from dataclasses import dataclass, field


@dataclass
class Evidence:
    stage: str
    lat: float | None
    lon: float | None
    radius_m: float
    weight: float
    detail: str
    network: bool = False
    source_group: str = "atlas"
    tool: str = ""
    run_id: str = ""
    tool_version: str = ""
    attachments: list[str] = field(default_factory=list)
    raw_output_ref: str | None = None


@dataclass
class Candidate:
    lat: float
    lon: float
    score: float
    evidences: list[Evidence] = field(default_factory=list)


@dataclass
class GeoResult:
    lat: float | None
    lon: float | None
    radius_m: float | None
    confidence: str
    candidates: list[Candidate] = field(default_factory=list)
    contradictions: list[str] = field(default_factory=list)
