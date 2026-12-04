from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

Brief = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]
Count = Annotated[int, Field(ge=0, le=100)]
Money = Annotated[int, Field(gt=0, le=1_000_000_000_000)]


class TourIntent(BaseModel):
    intent: Literal["search", "advice", "quote", "offers", "greeting", "other"]
    topic: Literal["overview", "itinerary", "policies", "pickup"] = "overview"
    context_mode: Literal["new", "refine", "followup"] = "new"
    policy_key: Literal["included", "excluded", "children", "payment", "register", "cancel", "weekday", "holiday", "force", "contact"] | None = None
    destination: Brief | None = None
    departure: Brief | None = None
    destination_region: Literal["north", "central", "south"] | None = None
    departure_region: Literal["north", "central", "south"] | None = None
    tour_name: Brief | None = None
    tour_type: Literal["domestic", "outbound", "international"] | None = None
    themes: list[Brief] = Field(default_factory=list, max_length=5)
    departure_from: date | None = None
    departure_until: date | None = None
    duration_days: int | None = Field(default=None, gt=0, le=180)
    duration_days_until: int | None = Field(default=None, gt=0, le=180)
    duration_nights: int | None = Field(default=None, ge=0, le=180)
    duration_mode: Literal["around", "exact", "under"] | None = None
    max_per_person: Money | None = None
    max_total: Money | None = None
    target_budget: Money | None = None
    budget_type: Literal["around", "under", "exact"] | None = None
    off_topic_subject: Brief | None = None
    adults: Count | None = None
    children: Count | None = None
    infants: Count | None = None
    voucher_code: Annotated[str, StringConstraints(strip_whitespace=True, max_length=50)] | None = None
    tour_position: int | None = Field(default=None, ge=1, le=5)
    use_selected_tour: bool = False
    change_departure: bool = False


class InterpretRequest(BaseModel):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    previousQuestions: list[Annotated[str, StringConstraints(max_length=1000)]] = Field(default_factory=list, max_length=4)
    recentTourCount: int = Field(default=0, ge=0, le=5)
    hasSelectedTour: bool = False
    context: TourIntent | None = None
