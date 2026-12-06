"""Bounded, process-local try-on jobs. Polling never waits for inference."""
import asyncio
import logging
import secrets
import time
from dataclasses import dataclass

from fastapi import HTTPException

from app.config import settings
from app.modules.virtual_tryon.schemas import TryOnGenerateRequest, TryOnJobResponse, TryOnStage
from app.modules.virtual_tryon.tryon_service import process_virtual_tryon

logger = logging.getLogger(__name__)
MESSAGES = {
    "queued": "Đang chờ đến lượt xử lý.",
    "preparing": "Đang chuẩn bị ảnh.",
    "catvton": "Đang ghép trang phục lên ảnh của bạn.",
    "refining": "Đang tinh chỉnh chi tiết ảnh.",
}


@dataclass
class Job:
    response: TryOnJobResponse
    task: asyncio.Task | None = None
    finished_at: float | None = None


class TryOnJobs:
    def __init__(self):
        self.jobs: dict[str, Job] = {}
        self.capacity = asyncio.Semaphore(settings.TRYON_MAX_CONCURRENT_JOBS)

    def prune(self):
        now = time.time()
        for key, job in list(self.jobs.items()):
            if job.finished_at is not None and job.response.expires_at <= now:
                del self.jobs[key]

    def create(self, request: TryOnGenerateRequest) -> TryOnJobResponse:
        self.prune()
        if len(self.jobs) >= settings.TRYON_MAX_JOBS:
            # Keep running work; evict the oldest finished result when full.
            finished = [(job.finished_at, key) for key, job in self.jobs.items() if job.finished_at is not None]
            if not finished:
                raise HTTPException(429, "Hàng đợi thử đồ đang đầy. Vui lòng thử lại sau.")
            del self.jobs[min(finished)[1]]
        job_id = secrets.token_urlsafe(32)
        response = TryOnJobResponse(
            job_id=job_id, status="queued", stage="queued", costume_id=request.costume_id,
            costume_name=request.costume_name, message=MESSAGES["queued"],
            expires_at=time.time() + settings.TRYON_JOB_TIMEOUT_SECONDS + settings.TRYON_JOB_TTL_SECONDS,
        )
        job = Job(response=response)
        self.jobs[job_id] = job
        job.task = asyncio.create_task(self.run(job, request))
        return response.model_copy(deep=True)

    def get(self, job_id: str) -> TryOnJobResponse:
        self.prune()
        job = self.jobs.get(job_id)
        if job is None:
            raise HTTPException(404, "Tác vụ không tồn tại hoặc đã hết hạn. Vui lòng tạo lại ảnh.")
        return job.response.model_copy(deep=True)

    async def run(self, job: Job, request: TryOnGenerateRequest):
        started = time.monotonic()
        def progress(stage: TryOnStage):
            job.response.status = "running"
            job.response.stage = stage
            job.response.message = MESSAGES[stage]
            logger.info("Try-on job %s stage=%s elapsed=%.1fs", job.response.job_id, stage, time.monotonic() - started)

        try:
            # Includes time spent waiting in the local queue.
            async with asyncio.timeout(settings.TRYON_JOB_TIMEOUT_SECONDS):
                async with self.capacity:
                    progress("preparing")
                    result = await process_virtual_tryon(request, on_progress=progress)
            job.response.result = result
            job.response.status = "completed"
            job.response.stage = "completed"
            job.response.message = result.message
        except asyncio.CancelledError:
            job.response.status = "failed"
            job.response.stage = "failed"
            job.response.message = "Dịch vụ AI vừa khởi động lại. Vui lòng tạo lại ảnh."
            raise
        except Exception as error:
            logger.warning("Try-on job %s failed at %s after %.1fs (%s)", job.response.job_id,
                           job.response.stage, time.monotonic() - started, type(error).__name__)
            job.response.status = "failed"
            job.response.stage = "failed"
            job.response.message = (
                "Quá thời gian xử lý thử đồ. Vui lòng thử lại sau."
                if isinstance(error, TimeoutError)
                else "Không thể xử lý ảnh thử đồ. Vui lòng kiểm tra dịch vụ CatVTON và thử lại."
            )
        finally:
            job.finished_at = time.time()
            job.response.expires_at = job.finished_at + settings.TRYON_JOB_TTL_SECONDS

    async def close(self):
        tasks = [job.task for job in self.jobs.values() if job.task and not job.task.done()]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


tryon_jobs = TryOnJobs()
