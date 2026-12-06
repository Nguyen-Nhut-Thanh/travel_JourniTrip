from typing import Literal
from pydantic import BaseModel, Field


class TryOnGenerateRequest(BaseModel):
    user_image_url: str | None = Field(default=None, description="URL of user's personal photo")
    user_image_base64: str | None = Field(default=None, description="Base64 encoded string of user's photo")
    costume_id: int = Field(..., description="ID of the local costume")
    costume_name: str = Field(..., description="Name of the costume")
    costume_image_url: str | None = Field(default=None, description="Reference image URL for the costume")
    cloth_type: str = Field(default="overall", description="CatVTON cloth_type: overall, upper, lower")
    use_gpt_refine: bool = Field(default=True, description="Whether to refine CatVTON output with GPT image model")


class TryOnGenerateResponse(BaseModel):
    success: bool = True
    result_image_url: str
    costume_id: int
    message: str = "Tạo ảnh thử đồ thành công!"


TryOnStage = Literal["queued", "preparing", "catvton", "refining", "completed", "failed"]


class TryOnJobResponse(BaseModel):
    job_id: str
    status: Literal["queued", "running", "completed", "failed"]
    stage: TryOnStage
    costume_id: int
    costume_name: str
    message: str
    expires_at: float
    result: TryOnGenerateResponse | None = None
