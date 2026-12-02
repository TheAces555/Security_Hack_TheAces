from pydantic import BaseModel, Field, ConfigDict, StringConstraints
from typing import Annotated, List, Optional, Literal


class EventItem(BaseModel):

    type: Literal[
        "power_outage",
        "traffic_light_failure",
        "communication_failure",
        "cyber_incident",
        "water_failure",
        "fire_incident",
        "security_incident",
        "road_blockage",
        "unknown_incident"
    ]

    source: Literal[
        "field_team",
        "municipal_hotline",
        "soc",
        "transportation_department",
        "security_department",
        "monitoring_system",
        "citizen_report",
        "maintenance_team",
        "unknown_source"
    ]

    time: Optional[str] = None

    location: Optional[str] = None

    status: Literal[
        "active",
        "suspected",
        "resolved",
        "operational",
        "unknown"
    ]

    verification_status: Literal[
        "reported",
        "suspected",
        "verified"
    ]

    affected_infrastructure: Optional[str] = None

    affected_units: Optional[int] = Field(
        default=None,
        ge=0
    )

    cause: Optional[str] = None

    description: str

    evidence: str


class ExtractedReport(BaseModel):

    events: List[EventItem]

class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

class FusionFinding(StrictModel):
    finding_id: str
    event_ids: list[str] = Field(min_length=1)
    summary: str
    certainty: Literal["reported", "suspected", "verified", "conflicting"]

class RankedEvent(StrictModel):
    event_id: str
    rank: int = Field(ge=1)
    score: float = Field(ge=0, le=1)  # proposed normalized scale, not a probability

class Dependency(StrictModel):
    dependency_id: str
    from_event_id: str
    affected_infrastructure: str
    status: Literal["possible", "confirmed"]

class Allocation(StrictModel):
    allocation_id: str
    event_id: str
    resource_id: str
    units: int = Field(gt=0)
    status: Literal["proposed", "unavailable"]

class Candidate(StrictModel):
    candidate_id: str
    event_ids: list[str] = Field(min_length=1)
    action: str
    kind: Literal["verify", "coordinate", "review_allocation", "technical"]
    allocation_id: str | None = None
    technical_action_key: str | None = None

class DecisionInput(StrictModel):
    scenario_id: str
    synthetic: Literal[True] = True
    extracted_report: ExtractedReport
    event_ids: list[str]
    fusion: list[FusionFinding]
    ranking: list[RankedEvent]
    dependencies: list[Dependency]
    allocations: list[Allocation]
    candidates: list[Candidate]
    missing_information: list[str]

class Evidence(StrictModel):
    chunk_id: str
    quote: str

class Recommendation(StrictModel):
    candidate_id: str
    rationale: str
    evidence: list[Evidence] = Field(min_length=1)

DecisionStatus = Literal["supported", "partial", "insufficient_evidence"]

class DecisionDraft(StrictModel):
    status: DecisionStatus
    recommendations: list[Recommendation]
    missing_information: list[str]


class SelectedRecommendation(StrictModel):
    candidate_id: str
    rationale: str
    evidence_ids: list[Annotated[str, StringConstraints(strip_whitespace=False)]] = Field(min_length=1)


class DecisionSelectionDraft(StrictModel):
    """Internal Gemini response. Only the server can construct citations."""

    status: DecisionStatus
    recommendations: list[SelectedRecommendation]
    missing_information: list[str]
