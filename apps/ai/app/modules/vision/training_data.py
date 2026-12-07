"""Deterministic image splits, with duplicate groups kept out of other splits."""
import hashlib
import random
import re
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image

from app.modules.vision.landmark_model import decode_image_bytes

EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
SPLITS = ("train", "val", "calibration", "test")
TRAIN_POOL_FRACTIONS = {"train": .75, "val": .125, "calibration": .125}
FOLDER_SPLIT_STRATEGY = "manual_test_train_pool_75_12.5_12.5_per_class"
LEGACY_SPLIT_STRATEGY = "reference_splits_then_filename_test_then_seeded_group_split"


def perceptual_hash(image):
    """64-bit pHash, using a 32x32 DCT (no additional dependency)."""
    pixels = np.asarray(image.convert("L").resize((32, 32), Image.Resampling.LANCZOS), dtype=float)
    basis = np.cos(np.pi * (2 * np.arange(32) + 1) * np.arange(8)[:, None] / 64)
    block = (basis @ pixels @ basis.T).flatten()
    bits = block > np.median(block[1:])
    return sum(int(bit) << i for i, bit in enumerate(bits))


def prepare_dataset(root, class_names, seed=42, reference_rows=(), phash_distance=6, split_mode="legacy"):
    root = Path(root).resolve()
    if split_mode not in {"folders", "legacy"}:
        raise ValueError(f"Unknown split mode: {split_mode}")
    if split_mode == "folders" and reference_rows:
        raise ValueError("Manual train/test folders cannot reuse splits from a trained bundle. Use ImageNet initialization.")
    if not root.is_dir():
        raise ValueError(f"Dataset directory not found: {root}")
    directories = sorted(p for p in root.iterdir() if p.is_dir() and not p.name.startswith("."))
    if len(directories) < 2:
        raise ValueError("Dataset needs at least two class directories")
    unknown = {p.name for p in directories} - class_names.keys()
    if unknown:
        raise ValueError(f"Add display names to the classes JSON for: {', '.join(sorted(unknown))}")
    classes = [{"index": i, "class_key": p.name, "display_name": class_names[p.name]}
               for i, p in enumerate(directories)]
    reference = {r["relative_path"]: r for r in reference_rows}
    reference_by_hash = defaultdict(list)
    for old in reference.values():
        reference_by_hash[old.get("exact_hash", "")].append(old)
    rows, hashes, fixed, matched_reference, exact_paths = [], [], {}, {}, set()
    for directory in directories:
        if split_mode == "folders" and any(not (directory / part).is_dir() for part in ("train", "test")):
            raise ValueError(f"{directory.name}: expected train/ and test/ directories")
        for path in sorted(directory.rglob("*")):
            if not path.is_file() or path.suffix.lower() not in EXTENSIONS:
                continue
            relative = path.relative_to(root).as_posix()
            row = {"relative_path": relative, "class_key": directory.name, "exact_hash": "",
                   "phash": "", "group_id": "", "width": "", "height": "",
                   "source_partition": "", "split": "", "excluded_reason": ""}
            rows.append(row)
            if split_mode == "folders":
                parts = path.relative_to(directory).parts
                if len(parts) < 2 or parts[0] not in {"train", "test"}:
                    raise ValueError(f"Image outside the declared train/test folders: {relative}")
                # Folder membership wins over old _train_/_test_ tokens in filenames.
                row["source_partition"] = parts[0]
            try:
                data = path.read_bytes()
                row["exact_hash"] = hashlib.sha256(data).hexdigest()
                with decode_image_bytes(data) as image:
                    row["width"], row["height"] = image.size
                    fingerprint = perceptual_hash(image)
                row["phash"] = f"{fingerprint:016x}"
            except (OSError, ValueError) as exc:
                if split_mode == "folders" and row["source_partition"] == "test":
                    raise ValueError(f"Invalid manual test image: {relative}: {exc}") from exc
                row["excluded_reason"] = f"invalid_image: {exc}"
                continue
            old = reference.get(relative)
            if old and old.get("exact_hash") == row["exact_hash"]:
                exact_paths.add(len(rows) - 1)
            else:
                matches = reference_by_hash.get(row["exact_hash"], [])
                valid = [r for r in matches if not r.get("excluded_reason") and r.get("split") in SPLITS]
                if len({r["split"] for r in valid}) > 1:
                    row["excluded_reason"] = "conflicting_reference_splits"
                    continue
                old = next(iter(valid or matches), None)
            if old:
                matched_reference[len(rows) - 1] = old
                if old["class_key"] != row["class_key"]:
                    row["excluded_reason"] = "reference_label_changed"
                    continue
                if old.get("excluded_reason"):
                    row["excluded_reason"] = "reference_exclusion: " + old["excluded_reason"]
                    continue
                if old.get("split") in SPLITS:
                    fixed[len(rows) - 1] = old["split"]
                    row["source_partition"] = "reference:" + old["split"]
            if not row["source_partition"]:
                tokens = re.split(r"[_\W]+", path.stem.lower())
                tokens += [part.lower() for part in path.relative_to(directory).parts[:-1]]
                row["source_partition"] = next((s for s in reversed(SPLITS) if s in tokens), "")
            hashes.append((len(rows) - 1, fingerprint))

    parents = list(range(len(rows)))

    def find(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i

    def union(i, j):
        parents[find(j)] = find(i)

    reference_groups = {}
    for pos, (i, fingerprint) in enumerate(hashes):
        old = matched_reference.get(i, {})
        if i in fixed and old.get("group_id"):
            key = old["group_id"]
            if key in reference_groups:
                union(i, reference_groups[key])
            reference_groups[key] = i
        for j, other in hashes[:pos]:
            if (rows[i]["exact_hash"] == rows[j]["exact_hash"]
                    or (fingerprint ^ other).bit_count() <= phash_distance):
                union(i, j)
    groups = defaultdict(list)
    for i, _ in hashes:
        groups[find(i)].append(i)
    by_class = defaultdict(list)
    for members in groups.values():
        group_id = min(rows[i]["exact_hash"] for i in members)[:16]
        keys = {rows[i]["class_key"] for i in members}
        pinned = {fixed[i] for i in members if i in fixed}
        reason = ("conflicting_class_labels" if len(keys) > 1 else
                  "conflicting_reference_splits" if len(pinned) > 1 else "")
        for i in members:
            rows[i]["group_id"] = group_id
        if (split_mode == "folders" and len(members) > 1
                and any(rows[i]["source_partition"] == "test" for i in members)):
            paths = ", ".join(rows[i]["relative_path"] for i in members)
            raise ValueError(f"Duplicate/near-duplicate group touches the manual test set; review these images before training: {paths}")
        if reason:
            for i in members:
                rows[i]["excluded_reason"] = reason
            continue
        # Prefer the explicit held-out example when duplicate filenames differ.
        representative = min(members, key=lambda i: (
            0 if i in fixed and i in exact_paths else 1 if i in fixed else 2,
            0 if rows[i]["source_partition"] == "test" else 1, rows[i]["relative_path"]))
        for i in members:
            if i != representative:
                rows[i]["excluded_reason"] = "duplicate_group"
        split = next(iter(pinned), "")
        if not split:
            split = next((s for s in ("test", "calibration", "val")
                          if any(rows[i]["source_partition"] == s for i in members)), "")
        rows[representative]["split"] = split
        by_class[next(iter(keys))].append(representative)

    for c in classes:
        indices = by_class[c["class_key"]]
        pool = [i for i in indices if not rows[i]["split"]]
        random.Random(f"{seed}:{c['class_key']}").shuffle(pool)
        if split_mode == "folders":
            if not any(rows[i]["split"] == "test" for i in indices):
                raise ValueError(f"{c['class_key']}: manual test/ has no usable images; no test images will be taken from train/")
            if len(pool) < 3:
                raise ValueError(f"{c['class_key']}: not enough independent train/ images for train, val and calibration (need at least 3)")
            # Compute both hold-outs from the original training pool, excluding test.
            n_val = max(1, round(len(pool) * TRAIN_POOL_FRACTIONS["val"]))
            n_cal = max(1, round(len(pool) * TRAIN_POOL_FRACTIONS["calibration"]))
            for split, selected in (("val", pool[:n_val]), ("calibration", pool[n_val:n_val + n_cal]),
                                    ("train", pool[n_val + n_cal:])):
                for i in selected:
                    rows[i]["split"] = split
            continue
        for split, fraction in (("test", .20), ("val", .125), ("calibration", .125)):
            if any(rows[i]["split"] == split for i in indices):
                continue
            count = max(1, round(len(indices) * fraction))
            for i in pool[:count]:
                rows[i]["split"] = split
            pool = pool[count:]
        for i in pool:
            rows[i]["split"] = "train"
        counts = Counter(rows[i]["split"] for i in indices)
        if any(not counts[s] for s in SPLITS):
            raise ValueError(f"{c['class_key']}: not enough independent valid images for all four splits ({dict(counts)})")
    return classes, rows


def dataset_report(classes, rows):
    return {
        "total_files": len(rows),
        "usable_images": sum(not r["excluded_reason"] for r in rows),
        "split_counts": dict(Counter(r["split"] for r in rows if not r["excluded_reason"])),
        "excluded": dict(Counter(r["excluded_reason"].split(":")[0] for r in rows if r["excluded_reason"])),
        "invalid_files": [{"path": r["relative_path"], "reason": r["excluded_reason"]}
                          for r in rows if r["excluded_reason"].startswith("invalid_image:")],
        "classes": {c["class_key"]: dict(Counter(r["split"] for r in rows
                    if r["class_key"] == c["class_key"] and not r["excluded_reason"])) for c in classes},
    }
