import os
import io
import time
import base64
import threading
import secrets
import logging
from concurrent.futures import ThreadPoolExecutor
import torch
from PIL import Image
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from diffusers.image_processor import VaeImageProcessor
from huggingface_hub import snapshot_download

from model.pipeline import CatVTONPipeline
from model.cloth_masker import AutoMasker
from utils import resize_and_crop, resize_and_padding

app = FastAPI(title="JourniTrip CatVTON Worker")

DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
WEIGHT_DTYPE = torch.float16 if DEVICE == "cuda" else torch.float32
WIDTH, HEIGHT = 768, 1024
MODEL_DIR = "/content/checkpoints/CatVTON"

if not os.path.exists(os.path.join(MODEL_DIR, "DensePose")):
    snapshot_download(
        repo_id="zhengchong/CatVTON",
        local_dir=MODEL_DIR,
        allow_patterns=["DensePose/*", "SCHP/*", "mix-48k-1024/*"],
    )

pipeline = CatVTONPipeline(
    base_ckpt="booksforcharlie/stable-diffusion-inpainting",
    attn_ckpt=MODEL_DIR,
    attn_ckpt_version="mix",
    weight_dtype=WEIGHT_DTYPE,
    device=DEVICE,
    use_tf32=False,
)

automasker = AutoMasker(
    densepose_ckpt=os.path.join(MODEL_DIR, "DensePose"),
    schp_ckpt=os.path.join(MODEL_DIR, "SCHP"),
    device=DEVICE,
)

mask_processor = VaeImageProcessor(
    vae_scale_factor=8,
    do_normalize=False,
    do_binarize=True,
    do_convert_grayscale=True,
)

gpu_lock = threading.Lock()
jobs_lock = threading.Lock()
executor = ThreadPoolExecutor(max_workers=1)
jobs = {}
MAX_JOBS = 8
JOB_TIMEOUT = 600
RESULT_TTL = 1800
MAX_IMAGE_BYTES = 10 * 1024 * 1024


def prune_jobs():
    now = time.time()
    for key, job in list(jobs.items()):
        if job.get("finished_at") is not None and job["finished_at"] + RESULT_TTL <= now:
            del jobs[key]


def run_job(job_id, person_bytes, cloth_bytes, cloth_type, steps, guidance_scale, seed):
    # This function runs in a worker thread. The HTTP event loop stays free to poll.
    job = jobs[job_id]
    try:
        if time.time() >= job["deadline"]:
            raise TimeoutError("Expired in queue")
        with jobs_lock:
            job["status"] = "running"
        person_img = Image.open(io.BytesIO(person_bytes)).convert("RGB")
        cloth_img = Image.open(io.BytesIO(cloth_bytes)).convert("RGB")
        person_proc = resize_and_crop(person_img, (WIDTH, HEIGHT))
        cloth_proc = resize_and_padding(cloth_img, (WIDTH, HEIGHT))
        with gpu_lock:
            mask = automasker(person_proc, cloth_type)["mask"]
            mask = mask_processor.blur(mask, blur_factor=9)
            generator = torch.Generator(device=DEVICE).manual_seed(seed)
            with torch.inference_mode():
                result = pipeline(
                    image=person_proc, condition_image=cloth_proc, mask=mask,
                    num_inference_steps=steps, guidance_scale=guidance_scale,
                    width=WIDTH, height=HEIGHT, generator=generator,
                )[0]
            final_result = Image.composite(result.convert("RGB"), person_proc.convert("RGB"), mask.convert("L"))
        if time.time() >= job["deadline"]:
            raise TimeoutError("Inference exceeded deadline")
        buf = io.BytesIO()
        final_result.save(buf, format="PNG")
        image_b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        with jobs_lock:
            job.update(status="completed", image_base64=f"data:image/png;base64,{image_b64}")
    except Exception:
        logging.exception("CatVTON background job failed")
        with jobs_lock:
            job.update(status="failed", message="CatVTON could not process this image. Please try again.")
    finally:
        with jobs_lock:
            job["finished_at"] = time.time()


@app.get("/health")
def health():
    return {"status": "ok", "device": DEVICE, "async_jobs": True}


@app.post("/try-on/jobs", status_code=202)
async def create_job(
    person_image: UploadFile = File(...),
    cloth_image: UploadFile = File(...),
    cloth_type: str = Form("overall"),
    steps: int = Form(30),
    guidance_scale: float = Form(2.5),
    seed: int = Form(42),
):
    if cloth_type not in {"upper", "lower", "overall"} or not 1 <= steps <= 50 or not 0 <= guidance_scale <= 10:
        raise HTTPException(400, "Invalid inference settings")
    person_bytes = await person_image.read(MAX_IMAGE_BYTES + 1)
    cloth_bytes = await cloth_image.read(MAX_IMAGE_BYTES + 1)
    if not person_bytes or not cloth_bytes or max(len(person_bytes), len(cloth_bytes)) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "Each image must be non-empty and at most 10 MB")
    with jobs_lock:
        prune_jobs()
        if len(jobs) >= MAX_JOBS:
            finished = [(j["finished_at"], key) for key, j in jobs.items() if j.get("finished_at") is not None]
            if not finished:
                raise HTTPException(429, "GPU queue is full")
            del jobs[min(finished)[1]]
        job_id = secrets.token_urlsafe(32)
        jobs[job_id] = {"job_id": job_id, "status": "queued", "deadline": time.time() + JOB_TIMEOUT}
        executor.submit(run_job, job_id, person_bytes, cloth_bytes, cloth_type, steps, guidance_scale, seed)
    return {"job_id": job_id, "status": "queued"}


@app.get("/try-on/jobs/{job_id}")
def get_job(job_id: str):
    with jobs_lock:
        prune_jobs()
        job = jobs.get(job_id)
        if job is None:
            raise HTTPException(404, "Job not found or expired")
        return {key: value for key, value in job.items() if key not in {"deadline", "finished_at"}}
