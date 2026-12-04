from typing import Annotated, Any, Literal
from pydantic import BaseModel, Field, StringConstraints, model_validator


class CompareRequest(BaseModel):
    tour_ids: list[int] = Field(..., min_length=2, max_length=4, description="List of 2 to 4 tour IDs to compare")
    user_context: str | None = Field(default=None, description="Optional customer preference (e.g. đi với gia đình, thích nghỉ dưỡng)")


class ComparisonField(BaseModel):
    key: str
    label: str
    values: dict[str, Any]  # tour_id -> value string/number


class TourProsCons(BaseModel):
    pros: list[str] = Field(default_factory=list)
    cons: list[str] = Field(default_factory=list)
    best_for: str = ""


class CompareResponse(BaseModel):
    tours: list[dict[str, Any]]
    matrix: list[ComparisonField]
    analysis: dict[str, TourProsCons]  # tour_id -> Pros & Cons
    ai_verdict: str  # AI advice: Which tour to choose for whom


ShortText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=3000)]
InsightText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]


class TourCompareInput(BaseModel):
    tour_id: int = Field(gt=0)
    name: str = Field(max_length=255)
    code: str = Field(max_length=50)
    price: float | None = Field(default=None, ge=0)
    price_basis: Literal["schedule", "reference", "unpublished"]
    duration: str = Field(max_length=80)
    duration_days: int = Field(ge=1, le=180)
    departure: str = Field(max_length=150)
    departure_date: str | None = None
    bookable: bool
    summary: ShortText = ""
    best_for: ShortText = ""
    destinations: list[ShortText] = Field(default_factory=list, max_length=50)
    transport: ShortText = ""
    hotel: ShortText = ""
    cuisine: ShortText = ""
    itinerary_summary: list[ShortText] = Field(default_factory=list, max_length=20)
    included: list[ShortText] = Field(default_factory=list, max_length=12)
    excluded: list[ShortText] = Field(default_factory=list, max_length=12)


class TourCompareRequest(BaseModel):
    tours: list[TourCompareInput] = Field(min_length=2, max_length=4)
    comparison_summary: str = Field(default="", max_length=1000)

    @model_validator(mode="after")
    def unique_tour_ids(self):
        if len({tour.tour_id for tour in self.tours}) != len(self.tours):
            raise ValueError("Tour IDs must be unique")
        return self


class TourCompareBestFor(BaseModel):
    tour_id: int = Field(gt=0)
    tour_name: str = Field(max_length=255)
    recommendation: str = Field(min_length=1, max_length=500)
    strengths: list[InsightText] = Field(default_factory=list, max_length=3)
    considerations: list[InsightText] = Field(default_factory=list, max_length=3)


class TourCompareVerdict(BaseModel):
    summary: str = Field(min_length=1, max_length=1000)
    best_for: list[TourCompareBestFor] = Field(min_length=2, max_length=4)


class TourCompareAnalysis(BaseModel):
    verdict: TourCompareVerdict
    key_tradeoff: str = Field(min_length=1, max_length=800)

