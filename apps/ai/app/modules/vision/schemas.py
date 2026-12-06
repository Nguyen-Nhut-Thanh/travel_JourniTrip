from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator


class LandmarkCandidate(BaseModel):
    class_key: str
    display_name: str
    confidence: float = Field(ge=0, le=1, allow_inf_nan=False)


class OpenAIVisionResult(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", str_strip_whitespace=True)
    identified: StrictBool
    name: str = Field(max_length=160)
    city_province: str = Field(max_length=160)
    aliases: list[str] = Field(max_length=20)
    description: str = Field(max_length=800)
    visual_evidence: str = Field(max_length=800)

    @model_validator(mode="after")
    def consistent_identification(self):
        if self.identified and (not self.name or not self.visual_evidence):
            raise ValueError("An identified landmark requires a name and visual evidence")
        if not self.identified and (self.name or self.city_province or self.aliases):
            raise ValueError("An unidentified image must not carry a guessed location")
        if any(not alias.strip() or len(alias) > 160 for alias in self.aliases):
            raise ValueError("Invalid landmark alias")
        return self


class VisionRecognizeResponse(BaseModel):
    identified: bool
    accepted: bool
    status: Literal["recognized", "unknown", "uncertain"]
    source: Literal["resnet50", "openai_vision", "none"]
    class_key: str | None = None
    landmark_name: str = ""
    city_province: str = ""
    aliases: list[str] = Field(default_factory=list)
    description: str = ""
    confidence: float | None = Field(default=None, ge=0, le=1, allow_inf_nan=False)
    resnet_confidence: float | None = Field(default=None, ge=0, le=1, allow_inf_nan=False)
    gallery_similarity: float | None = None
    model_version: str | None = None
    candidates: list[LandmarkCandidate] = Field(default_factory=list)
    inference_ms: float | None = None
    rejection_reasons: list[str] = Field(default_factory=list)
    ood_validated: Literal[False] = False
