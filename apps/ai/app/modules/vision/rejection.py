"""Experimental abstention; known-only validation does not establish OOD accuracy."""
import math

import torch

from app.modules.vision.landmark_model import file_sha256 as digest


METHOD = "confidence_margin_gallery_v1"
POLICY_FILES = ("best_model.pth", "classes.json", "gallery_embeddings.npz", "calibration.json", "manifest.csv")


def gallery_scores(embeddings, gallery, labels, n_classes, k=3):
    """Mean top-k cosine per class, using only the training gallery."""
    return torch.stack([
        (embeddings @ gallery[labels == i].T).topk(min(k, int((labels == i).sum())), dim=1).values.mean(1)
        for i in range(n_classes)
    ], dim=1)


def fit_policy(similarities, targets, classes):
    """Fit per-class similarity floors on validation, never on test or OOD-test."""
    floors, counts = {}, {}
    for c in classes:
        scores = similarities[targets == c["index"], c["index"]]
        if not len(scores) or not torch.isfinite(scores).all():
            raise ValueError(f"Missing/invalid validation examples for {c['class_key']}")
        floors[c["class_key"]] = max(0.60, float(torch.quantile(scores, 0.05)) - 0.02)
        counts[c["class_key"]] = len(scores)
    return {
        "enabled": True, "method": METHOD, "ood_validated": False,
        "min_confidence": 0.80, "min_margin": 0.20, "gallery_top_k": 3,
        "require_gallery_agreement": True, "min_gallery_similarity": floors,
        "development": {"split": "val", "n": len(targets), "class_counts": counts,
                        "similarity_quantile": 0.05, "similarity_slack": 0.02, "similarity_floor": 0.60},
        "limitation": "Heuristic thresholds from a small known-only validation set; no independent OOD-dev/OOD-test evaluation.",
    }


def bind_policy(policy, bundle):
    return {**policy, "bundle_sha256": {name: digest(bundle / name) for name in POLICY_FILES}}


def validate_policy(policy, classes, bundle):
    if (policy.get("enabled") is not True or policy.get("method") != METHOD
            or policy.get("ood_validated") is not False):
        raise ValueError("Missing/unsupported rejection policy. Install matching thresholds.json with the model bundle.")
    floors = policy.get("min_gallery_similarity", {})
    if set(floors) != {c["class_key"] for c in classes}:
        raise ValueError("Rejection policy class mapping mismatch")
    values = [policy.get("min_confidence"), policy.get("min_margin"), *floors.values()]
    if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not 0 <= v <= 1
           for v in values):
        raise ValueError("Invalid rejection thresholds")
    if policy.get("gallery_top_k") != 3 or policy.get("require_gallery_agreement") is not True:
        raise ValueError("Unsupported gallery rejection configuration")
    if policy.get("bundle_sha256") != {name: digest(bundle / name) for name in POLICY_FILES}:
        raise ValueError("Rejection policy belongs to a different model/gallery/calibration/manifest")


def assess(probabilities, similarities, classes, policy):
    if not torch.isfinite(probabilities).all() or not torch.isfinite(similarities).all():
        raise ValueError("Non-finite prediction scores")
    values, indices = probabilities.topk(min(2, len(classes)))
    index = int(indices[0])
    key = classes[index]["class_key"]
    confidence = float(values[0])
    margin = confidence - (float(values[1]) if len(values) > 1 else 0)
    similarity = float(similarities[index])
    gallery_index = int(similarities.argmax())
    reasons = []
    if similarity < policy["min_gallery_similarity"][key]:
        reasons.append("low_gallery_similarity")
    if gallery_index != index:
        reasons.append("gallery_disagreement")
    if confidence < policy["min_confidence"]:
        reasons.append("low_confidence")
    if margin < policy["min_margin"]:
        reasons.append("small_margin")
    status = ("unknown" if "low_gallery_similarity" in reasons
              else "uncertain" if reasons else "recognized")
    return {"status": status, "accepted": status == "recognized", "reasons": reasons,
            "confidence_margin": margin, "gallery_similarity": similarity,
            "gallery_class_key": classes[gallery_index]["class_key"],
            "thresholds": {"min_confidence": policy["min_confidence"], "min_margin": policy["min_margin"],
                           "min_gallery_similarity": policy["min_gallery_similarity"][key]}}
