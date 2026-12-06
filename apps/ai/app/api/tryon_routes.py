import logging
from fastapi import APIRouter, Depends, HTTPException

from app.core.internal import require_service_token
from app.modules.virtual_tryon.jobs import tryon_jobs
from app.modules.virtual_tryon.schemas import TryOnGenerateRequest, TryOnGenerateResponse, TryOnJobResponse
from app.modules.virtual_tryon.tryon_service import process_virtual_tryon

router = APIRouter(prefix="/try-on", tags=["Virtual Try-On AI"], dependencies=[Depends(require_service_token)])
logger = logging.getLogger(__name__)


@router.post('/jobs', status_code=202, response_model=TryOnJobResponse)
async def create_tryon_job(request: TryOnGenerateRequest) -> TryOnJobResponse:
    return tryon_jobs.create(request)


@router.get('/jobs/{job_id}', response_model=TryOnJobResponse)
async def get_tryon_job(job_id: str) -> TryOnJobResponse:
    return tryon_jobs.get(job_id)


@router.post('/generate', response_model=TryOnGenerateResponse)
async def generate_virtual_tryon_endpoint(request: TryOnGenerateRequest) -> TryOnGenerateResponse:
    try:
        return await process_virtual_tryon(request)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        logger.exception("Virtual Try-On generation failed: %s", e)
        raise HTTPException(500, f"Không thể xử lý thử đồ lúc này: {str(e)}")
