from typing import Literal
from pydantic import BaseModel, Field


class LandmarkCandidate(BaseModel):
    class_key: str
    display_name: str
    confidence: float


class VisionRecognizeResponse(BaseModel):
    identified: bool
    source: Literal["resnet50", "openai_vision", "none"]
    class_key: str | None = None
    landmark_name: str = ""
    city_province: str = ""
    aliases: list[str] = Field(default_factory=list)
    description: str = ""
    confidence: float = 0.0
    gallery_similarity: float | None = None
    model_version: str | None = None
    candidates: list[LandmarkCandidate] = Field(default_factory=list)
    inference_ms: float | None = None
