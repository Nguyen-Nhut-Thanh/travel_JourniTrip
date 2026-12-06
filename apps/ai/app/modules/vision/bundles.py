"""Select complete model bundles without overwriting the shipped checkpoint."""
import os
from pathlib import Path
from uuid import uuid4

from app.modules.vision.landmark_model import read_json

AI_DIR = Path(__file__).resolve().parents[3]
REPO_ROOT = AI_DIR.parents[1]
MODELS_DIR = AI_DIR / "models"
DEFAULT_BUNDLE_DIR = MODELS_DIR / "resnet50-landmarks15-v2"
ACTIVE_MODEL_FILE = MODELS_DIR / "active_model.json"


def resolve_bundle():
    configured = os.getenv("AI_VISION_BUNDLE", "").strip()
    if configured:
        path = Path(configured)
        return path if path.is_absolute() else REPO_ROOT / path
    if ACTIVE_MODEL_FILE.exists():
        path = Path(read_json(ACTIVE_MODEL_FILE)["bundle"])
        return path if path.is_absolute() else MODELS_DIR / path
    return DEFAULT_BUNDLE_DIR


def activate_bundle(bundle):
    # Validate checkpoint, class mapping, gallery, calibration and policy first.
    from app.modules.vision.predictor import LandmarkPredictor
    import json

    bundle = Path(bundle).resolve()
    predictor = LandmarkPredictor(bundle=bundle, device="cpu")
    try:
        selected = bundle.relative_to(MODELS_DIR).as_posix()
    except ValueError:
        selected = str(bundle)
    temporary = ACTIVE_MODEL_FILE.with_name(f".active-{uuid4().hex}.json")
    try:
        temporary.write_text(json.dumps({"bundle": selected, "model_version": predictor.version}, indent=2), encoding="utf-8")
        temporary.replace(ACTIVE_MODEL_FILE)
    finally:
        temporary.unlink(missing_ok=True)
