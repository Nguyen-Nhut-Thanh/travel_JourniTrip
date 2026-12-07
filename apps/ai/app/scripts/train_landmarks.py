"""Train and export a complete bundle consumed by LandmarkPredictor."""
import argparse
import csv
import json
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn
from torch.utils.data import DataLoader, Dataset, TensorDataset
from torchvision import transforms

from app.modules.vision.bundles import AI_DIR, MODELS_DIR, REPO_ROOT, activate_bundle, resolve_bundle
from app.modules.vision.landmark_model import (
    PREPROCESSING, WEIGHTS, build_model, decode_image_bytes, device_for, eval_transform,
    extract_features, file_sha256, read_json,
)
from app.modules.vision.predictor import LandmarkPredictor
from app.modules.vision.rejection import assess, bind_policy, fit_policy, gallery_scores
from app.modules.vision.training_data import (
    SPLITS, TRAIN_POOL_FRACTIONS, FOLDER_SPLIT_STRATEGY, LEGACY_SPLIT_STRATEGY,
    dataset_report, prepare_dataset,
)

IMAGENET_CACHE_DIR = AI_DIR / "models" / ".torch-cache"


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def repo_path(value):
    path = Path(value)
    return path.resolve() if path.is_absolute() else (REPO_ROOT / path).resolve()


class LandmarkImages(Dataset):
    def __init__(self, root, rows, classes, transform):
        self.root, self.rows, self.transform = Path(root), rows, transform
        self.labels = {c["class_key"]: c["index"] for c in classes}

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, index):
        row = self.rows[index]
        with decode_image_bytes((self.root / row["relative_path"]).read_bytes()) as image:
            tensor = self.transform(image)
        return tensor, self.labels[row["class_key"]]


def features(model, loader, device):
    model.eval()
    values, labels = [], []
    with torch.inference_mode():
        for images, targets in loader:
            values.append(extract_features(model, images.to(device)).cpu())
            labels.append(targets)
    # Concatenate outside inference_mode so cached features can train the head.
    return torch.cat(values), torch.cat(labels)


def classification_metrics(logits, labels, n_classes):
    predictions = logits.argmax(1)
    confusion = torch.bincount(labels * n_classes + predictions, minlength=n_classes ** 2).reshape(n_classes, n_classes)
    tp = confusion.diag().float()
    f1 = 2 * tp / (confusion.sum(0) + confusion.sum(1)).clamp_min(1)
    return {"n": len(labels), "accuracy": float((predictions == labels).float().mean()),
            "macro_f1": float(f1.mean()), "nll": float(F.cross_entropy(logits, labels)),
            "confusion_matrix": confusion.tolist()}


def initial_model(classes, initialization, source, device):
    if initialization != "bundle":
        if initialization == "imagenet":
            torch.hub.set_dir(str(IMAGENET_CACHE_DIR))
            print(f"Loading {WEIGHTS} (download on first use); cache: {IMAGENET_CACHE_DIR}", flush=True)
        return build_model(len(classes), pretrained=initialization == "imagenet").to(device)
    predictor = LandmarkPredictor(bundle=source, device=str(device))
    model = predictor.model
    old_head = model.fc
    model.fc = nn.Linear(old_head.in_features, len(classes)).to(device)
    old_indices = {c["class_key"]: c["index"] for c in predictor.classes}
    with torch.no_grad():
        for c in classes:
            if c["class_key"] in old_indices:
                i = old_indices[c["class_key"]]
                model.fc.weight[c["index"]].copy_(old_head.weight[i])
                model.fc.bias[c["index"]].copy_(old_head.bias[i])
    return model


def train(args, classes, rows, report, source):
    device = device_for(args.device)
    torch.set_num_threads(args.torch_threads)
    torch.manual_seed(args.seed)
    random.seed(args.seed)
    np.random.seed(args.seed)
    if device.type == "cuda":
        torch.cuda.manual_seed_all(args.seed)
    bundle = repo_path(args.output) if args.output else MODELS_DIR / "runs" / (
        datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + uuid4().hex[:8])
    # Never overwrite a complete or partially written training run.
    bundle.mkdir(parents=True, exist_ok=False)
    started = time.perf_counter()
    version = args.model_version or f"resnet50-landmarks{len(classes)}-{bundle.name}"
    config = {"dataset_root": str(repo_path(args.dataset)), "classes": {c["class_key"]: c["display_name"] for c in classes},
              "model_version": version, "seed": args.seed, "epochs": args.epochs,
              "fine_tune_epochs": args.fine_tune_epochs, "batch_size": args.batch_size,
              "learning_rate": args.learning_rate, "fine_tune_lr": args.fine_tune_lr,
              "weight_decay": args.weight_decay, "patience": args.patience,
              "workers": args.workers, "torch_threads": args.torch_threads,
              "initialization": args.init, "initial_bundle": str(source) if args.init == "bundle" else None,
              "initial_weights": str(WEIGHTS) if args.init == "imagenet" else args.init,
              "device": str(device), "torch": str(torch.__version__), "phash_distance": args.phash_distance,
              "split_mode": args.split_mode,
              "split_strategy": FOLDER_SPLIT_STRATEGY if args.split_mode == "folders" else LEGACY_SPLIT_STRATEGY,
              "train_pool_fractions": TRAIN_POOL_FRACTIONS if args.split_mode == "folders" else None,
              "training_scope": "cached_head_then_layer4_and_head", "dataset_report": report}
    if args.init == "bundle":
        config["initial_checkpoint_sha256"] = file_sha256(source / "best_model.pth")
    write_json(bundle / "training_config.json", config)
    write_json(bundle / "classes.json", classes)
    write_json(bundle / "preprocessing.json", PREPROCESSING)
    with (bundle / "manifest.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    (bundle / "manifest_hash.txt").write_text(file_sha256(bundle / "manifest.csv") + "\n", encoding="utf-8")
    model = initial_model(classes, args.init, source, device)
    torch.set_num_threads(args.torch_threads)
    split_rows = {s: [r for r in rows if r["split"] == s and not r["excluded_reason"]] for s in SPLITS}

    def loader(split, augment=False):
        transform = (transforms.Compose([
            transforms.RandomResizedCrop(224, scale=(.75, 1.)), transforms.RandomHorizontalFlip(),
            transforms.ColorJitter(brightness=.15, contrast=.15, saturation=.1), transforms.ToTensor(),
            transforms.Normalize(PREPROCESSING["mean"], PREPROCESSING["std"]),
        ]) if augment else eval_transform())
        return DataLoader(LandmarkImages(config["dataset_root"], split_rows[split], classes, transform),
                          batch_size=args.batch_size, shuffle=augment, num_workers=args.workers,
                          generator=torch.Generator().manual_seed(args.seed))

    print(f"Device: {device}; output: {bundle}", flush=True)
    print("Extracting frozen-backbone training/validation features...", flush=True)
    cached_train = features(model, loader("train"), device)
    cached_val = features(model, loader("val"), device)
    head_loader = DataLoader(TensorDataset(*cached_train), batch_size=args.batch_size, shuffle=True,
                             generator=torch.Generator().manual_seed(args.seed))
    history, best_score, best_epoch, epoch = [], (-1., float("-inf")), 0, 0
    for phase, epochs, rate in (("head", args.epochs, args.learning_rate),
                                ("fine_tune", args.fine_tune_epochs, args.fine_tune_lr)):
        if not epochs:
            continue
        if phase == "fine_tune":
            model.load_state_dict(torch.load(bundle / "best_model.pth", map_location=device, weights_only=True))
        for name, parameter in model.named_parameters():
            parameter.requires_grad_(name.startswith("fc.") or (phase == "fine_tune" and name.startswith("layer4.")))
        optimizer = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=rate,
                                      weight_decay=args.weight_decay)
        stale = 0
        train_loader = head_loader if phase == "head" else loader("train", augment=True)
        for _ in range(epochs):
            epoch += 1
            model.eval()
            if phase == "fine_tune":
                model.layer4.train()
                # Small batches should not replace the pretrained batch statistics.
                for module in model.modules():
                    if isinstance(module, nn.modules.batchnorm._BatchNorm):
                        module.eval()
            loss_sum = 0.
            for inputs, labels in train_loader:
                inputs, labels = inputs.to(device), labels.to(device)
                optimizer.zero_grad(set_to_none=True)
                logits = model.fc(inputs) if phase == "head" else model(inputs)
                loss = F.cross_entropy(logits, labels)
                loss.backward()
                optimizer.step()
                loss_sum += float(loss.detach()) * len(labels)
            val_features, val_labels = cached_val if phase == "head" else features(model, loader("val"), device)
            model.eval()
            with torch.inference_mode():
                val_logits = model.fc(val_features.to(device)).cpu()
            metrics = classification_metrics(val_logits, val_labels, len(classes))
            history.append({"epoch": epoch, "phase": phase, "train_loss": loss_sum / len(train_loader.dataset),
                            "val_loss": metrics["nll"], "val_macro_f1": metrics["macro_f1"]})
            print(f"Epoch {epoch} [{phase}] loss={history[-1]['train_loss']:.4f} val_f1={metrics['macro_f1']:.4f}", flush=True)
            score = (metrics["macro_f1"], -metrics["nll"])
            if score > best_score:
                best_score, best_epoch, stale = score, epoch, 0
                torch.save(model.state_dict(), bundle / "best_model.pth")
            else:
                stale += 1
            write_json(bundle / "history.json", history)
            if stale >= args.patience:
                break

    model.load_state_dict(torch.load(bundle / "best_model.pth", map_location=device, weights_only=True))
    print("Exporting gallery, calibration, thresholds and held-out metrics...", flush=True)
    extracted = {s: features(model, loader(s), device) for s in SPLITS}
    model.eval()
    with torch.inference_mode():
        logits = {s: model.fc(values.to(device)).cpu() for s, (values, _) in extracted.items()}
    # Only the calibration split selects temperature; validation selects rejection floors.
    candidates = torch.linspace(.5, 10., 191)
    cal_labels = extracted["calibration"][1]
    losses = torch.stack([F.cross_entropy(logits["calibration"] / t, cal_labels) for t in candidates])
    temperature = float(candidates[losses.argmin()])
    write_json(bundle / "calibration.json", {"temperature": temperature, "calibrated": True,
        "method": "temperature_scaling_grid", "n": len(cal_labels), "split": "calibration", "bounds": [.5, 10.],
        "nll_before": float(F.cross_entropy(logits["calibration"], cal_labels)), "nll_after": float(losses.min())})
    gallery = F.normalize(extracted["train"][0], dim=1)
    gallery_labels = extracted["train"][1]
    np.savez_compressed(bundle / "gallery_embeddings.npz", embeddings=gallery.numpy(), labels=gallery_labels.numpy())
    write_json(bundle / "gallery_metadata.json", {"split": "train", "items": split_rows["train"]})
    val_similarities = gallery_scores(F.normalize(extracted["val"][0], dim=1), gallery, gallery_labels, len(classes))
    policy = bind_policy(fit_policy(val_similarities, extracted["val"][1], classes), bundle)
    write_json(bundle / "thresholds.json", policy)
    test_labels = extracted["test"][1]
    test_logits = logits["test"] / temperature
    similarities = gallery_scores(F.normalize(extracted["test"][0], dim=1), gallery, gallery_labels, len(classes))
    decisions = [assess(p, s, classes, policy) for p, s in zip(test_logits.softmax(1), similarities)]
    accepted = torch.tensor([d["accepted"] for d in decisions])
    metrics = classification_metrics(test_logits, test_labels, len(classes))
    metrics.update({"split": "test", "class_order": [c["class_key"] for c in classes],
                    "accepted": int(accepted.sum()), "coverage": float(accepted.float().mean()),
                    "accepted_accuracy": float((test_logits.argmax(1)[accepted] == test_labels[accepted]).float().mean()) if accepted.any() else None,
                    "ood_validated": False})
    write_json(bundle / "metrics.json", metrics)
    write_json(bundle / "training_summary.json", {"best_epoch": best_epoch, "best_val_macro_f1": best_score[0],
        "train_seconds": time.perf_counter() - started, "embedding_dim": 2048,
        "checkpoint_sha256": file_sha256(bundle / "best_model.pth")})
    # Reopen through the production loader before marking the run usable.
    predictor = LandmarkPredictor(bundle=bundle, device="cpu")
    with decode_image_bytes((repo_path(args.dataset) / split_rows["test"][0]["relative_path"]).read_bytes()) as image:
        predictor.predict(image)
    write_json(bundle / "complete.json", {"model_version": version, "test": metrics})
    if args.activate:
        activate_bundle(bundle)
        print("Activated. Restart the AI service to load this bundle.", flush=True)
    print(f"Bundle ready: {bundle}\nTest accuracy={metrics['accuracy']:.4f}, coverage={metrics['coverage']:.4f}", flush=True)
    return bundle


def parser():
    result = argparse.ArgumentParser(description=__doc__)
    result.add_argument("--dataset", default=str(REPO_ROOT / "dataset"))
    result.add_argument("--classes", default=str(AI_DIR / "training" / "landmarks.json"))
    result.add_argument("--output", help="New output directory; paths are relative to repository root")
    result.add_argument("--model-version")
    result.add_argument("--init", choices=("bundle", "imagenet", "random"), default="imagenet",
                        help="Default: fresh ImageNet weights, never the previously trained landmark model")
    result.add_argument("--split-mode", choices=("folders", "legacy"), default="folders",
                        help="Default: class/train and class/test; split only train into 75/12.5/12.5")
    result.add_argument("--initial-bundle", help="Warm-start bundle; defaults to the active/shipped bundle")
    result.add_argument("--device", choices=("auto", "cpu", "cuda"), default="auto")
    result.add_argument("--epochs", type=int, default=30, help="Epochs training the classifier on cached features")
    result.add_argument("--fine-tune-epochs", type=int, default=10, help="Epochs training layer4 and classifier")
    result.add_argument("--batch-size", type=int, default=16)
    result.add_argument("--learning-rate", type=float, default=.001)
    result.add_argument("--fine-tune-lr", type=float, default=.0001)
    result.add_argument("--weight-decay", type=float, default=.0001)
    result.add_argument("--patience", type=int, default=7)
    result.add_argument("--workers", type=int, default=0)
    result.add_argument("--torch-threads", type=int, default=4)
    result.add_argument("--seed", type=int, default=42)
    result.add_argument("--phash-distance", type=int, default=6)
    result.add_argument("--dry-run", action="store_true", help="Read and validate data without training or writing files")
    result.add_argument("--activate", action="store_true", help="Select the new bundle only after export and validation")
    result.add_argument("--activate-bundle", help="Validate and select an already trained bundle, without training")
    return result


def main(argv=None):
    # Windows redirected output can default to cp1252; dataset paths/errors contain Vietnamese.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    command = parser()
    args = command.parse_args(argv)
    if args.dry_run and (args.activate or args.activate_bundle):
        command.error("--dry-run cannot activate a model")
    if args.activate_bundle:
        activate_bundle(repo_path(args.activate_bundle))
        print("Bundle activated. Restart the AI service.")
        return
    if (args.epochs < 1 or args.fine_tune_epochs < 0 or args.batch_size < 1 or args.patience < 1
            or args.workers < 0 or args.torch_threads < 1 or not 0 <= args.phash_distance <= 16
            or not 0 < args.learning_rate < 1 or not 0 < args.fine_tune_lr < 1 or not 0 <= args.weight_decay < 1):
        command.error("Invalid training parameters")
    if args.split_mode == "folders" and args.init == "bundle":
        command.error("Manual train/test folders require --init imagenet (default) or random. Bundle warm-start requires --split-mode legacy to preserve its original hold-outs.")
    if args.initial_bundle and args.init != "bundle":
        command.error("--initial-bundle requires --init bundle")
    source = None
    reference = []
    if args.init == "bundle":
        source = repo_path(args.initial_bundle) if args.initial_bundle else resolve_bundle().resolve()
        with (source / "manifest.csv").open(encoding="utf-8-sig", newline="") as handle:
            reference = list(csv.DictReader(handle))
    classes, rows = prepare_dataset(repo_path(args.dataset), read_json(repo_path(args.classes)), args.seed,
                                    reference, args.phash_distance, split_mode=args.split_mode)
    report = dataset_report(classes, rows)
    report.update({"split_mode": args.split_mode, "initialization": args.init,
                   "train_pool_fractions": TRAIN_POOL_FRACTIONS if args.split_mode == "folders" else None})
    print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)
    if not args.dry_run:
        train(args, classes, rows, report, source)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as error:
        if hasattr(sys.stderr, "reconfigure"):
            sys.stderr.reconfigure(encoding="utf-8")
        print(f"Không thể chạy train/kiểm tra dữ liệu: {error}", file=sys.stderr)
        sys.exit(1)
