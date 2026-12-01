import time
import uuid
from pathlib import Path
from threading import Lock

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

from app.modules.vision.landmark_model import (
    PREPROCESSING,
    build_model,
    device_for,
    eval_transform,
    extract_features,
    file_sha256,
    read_json,
)

DEFAULT_BUNDLE_DIR = Path(__file__).resolve().parents[3] / "models" / "resnet50-landmarks15-v2"


class LandmarkPredictor:
    """Thread-safe ResNet50 landmark classifier loaded from a model bundle."""

    def __init__(self, bundle: Path | str | None = None, device: str = "auto", torch_threads: int = 4):
        torch.set_num_threads(torch_threads)
        self.bundle = Path(bundle or DEFAULT_BUNDLE_DIR)
        if not self.bundle.exists():
            raise FileNotFoundError(f"Model bundle not found at {self.bundle}")

        self.classes = read_json(self.bundle / "classes.json")
        if [c["index"] for c in self.classes] != list(range(len(self.classes))):
            raise ValueError("Invalid class indices")
        if len({c["class_key"] for c in self.classes}) != len(self.classes):
            raise ValueError("Duplicate class keys")
        if read_json(self.bundle / "preprocessing.json") != PREPROCESSING:
            raise ValueError("Unsupported preprocessing configuration")

        training_cfg = read_json(self.bundle / "training_config.json")
        if [c["class_key"] for c in self.classes] != sorted(training_cfg["classes"]):
            raise ValueError("Class mapping differs from training configuration")
        if any(c["display_name"] != training_cfg["classes"][c["class_key"]] for c in self.classes):
            raise ValueError("Display names differ from training configuration")

        self.version = training_cfg["model_version"]
        summary = read_json(self.bundle / "training_summary.json")
        if file_sha256(self.bundle / "best_model.pth") != summary["checkpoint_sha256"]:
            raise ValueError("Checkpoint checksum mismatch")

        self.calibration = read_json(self.bundle / "calibration.json")
        self.temperature = float(self.calibration["temperature"])
        if not 0.5 <= self.temperature <= 10:
            raise ValueError("Invalid temperature")

        self.device = device_for(device)
        self.model = build_model(len(self.classes)).to(self.device)
        state = torch.load(self.bundle / "best_model.pth", map_location=self.device, weights_only=True)
        self.model.load_state_dict(state)
        self.model.eval()
        self.transform = eval_transform()
        self.lock = Lock()

        with np.load(self.bundle / "gallery_embeddings.npz", allow_pickle=False) as gallery:
            self.gallery = torch.from_numpy(gallery["embeddings"].copy())
            self.gallery_labels = torch.from_numpy(gallery["labels"].copy())
        if self.gallery.ndim != 2 or self.gallery.shape[1] != 2048 or len(self.gallery_labels) != len(self.gallery):
            raise ValueError("Invalid gallery shape")
        if set(self.gallery_labels.tolist()) != set(range(len(self.classes))):
            raise ValueError("Gallery class coverage differs from model classes")

    def predict(self, image: Image.Image) -> dict:
        tick = time.perf_counter()
        x = self.transform(image)[None].to(self.device)
        with self.lock, torch.inference_mode():
            z = extract_features(self.model, x)
            probabilities = torch.softmax(self.model.fc(z) / self.temperature, dim=1)[0].cpu()
            normalized = F.normalize(z, dim=1).cpu()
            values, indices = probabilities.topk(min(3, len(self.classes)))
            candidates = [
                {
                    "class_key": self.classes[int(i)]["class_key"],
                    "display_name": self.classes[int(i)]["display_name"],
                    "confidence": float(v),
                }
                for v, i in zip(values, indices)
            ]
            matching = self.gallery[self.gallery_labels == int(indices[0])]
            similarities = (matching @ normalized[0]).topk(min(3, len(matching))).values

        return {
            "request_id": str(uuid.uuid4()),
            "model_version": self.version,
            "prediction": candidates[0],
            "candidates": candidates,
            "calibrated": bool(self.calibration["calibrated"]),
            "gallery_similarity": float(similarities.mean()),
            "inference_ms": round((time.perf_counter() - tick) * 1000, 2),
        }
