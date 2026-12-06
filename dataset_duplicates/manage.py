"""Quarantine duplicate images outside dataset; originals can be restored by manifest."""
import argparse
import csv
import hashlib
import html
import json
import shutil
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps/ai"))
from PIL import Image, ImageDraw, ImageFont
from app.modules.vision.bundles import resolve_bundle
from app.modules.vision.landmark_model import decode_image_bytes
from app.modules.vision.training_data import EXTENSIONS, perceptual_hash


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_json(path, data):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def within(path, root):
    resolved, boundary = path.resolve(), root.resolve()
    if resolved == boundary or not resolved.is_relative_to(boundary):
        raise ValueError(f"Path outside intended directory: {path}")
    return resolved


def scan(dataset, distance=6, reference=()):
    dataset = dataset.resolve()
    records, invalid = [], []
    for path in sorted(dataset.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in EXTENSIONS:
            continue
        relative = path.relative_to(dataset)
        if len(relative.parts) < 2:
            continue
        within(path, dataset)
        try:
            data = path.read_bytes()
            with decode_image_bytes(data) as image:
                width, height = image.size
                phash = perceptual_hash(image)
            records.append({"relative_path": relative.as_posix(), "class_key": relative.parts[0],
                            "sha256": hashlib.sha256(data).hexdigest(), "phash": phash,
                            "width": width, "height": height, "bytes": len(data)})
        except (OSError, ValueError) as error:
            invalid.append({"relative_path": relative.as_posix(), "reason": str(error)})
    parents = list(range(len(records)))

    def find(index):
        while index != parents[index]:
            parents[index] = parents[parents[index]]
            index = parents[index]
        return index

    for i, row in enumerate(records):
        for j, other in enumerate(records[:i]):
            if row["sha256"] == other["sha256"] or (row["phash"] ^ other["phash"]).bit_count() <= distance:
                parents[find(i)] = find(j)
    grouped = defaultdict(list)
    for i, row in enumerate(records):
        grouped[find(i)].append(row)
    old = {row["relative_path"]: row for row in reference}

    def preference(row):
        previous = old.get(row["relative_path"], {})
        known = not previous.get("excluded_reason") and previous.get("exact_hash") == row["sha256"]
        priority = {"test": 0, "val": 1, "calibration": 1, "train": 2}.get(previous.get("split"), 3) if known else 3
        return priority, -row["width"] * row["height"], -row["bytes"], row["relative_path"]

    groups, conflicts = [], []
    for members in grouped.values():
        if len(members) < 2:
            continue
        members.sort(key=preference)
        group = {"id": f"group-{len(groups) + len(conflicts) + 1:04d}", "members": members,
                 "kind": "exact" if len({m["sha256"] for m in members}) == 1 else "near"}
        if len({m["class_key"] for m in members}) > 1:
            conflicts.append(group)
        else:
            groups.append(group)
    return {"dataset": str(dataset), "scanned_images": len(records) + len(invalid), "phash_distance": distance,
            "groups": groups, "cross_label_groups_not_moved": conflicts, "invalid_images_not_moved": invalid}


def verify_moves(dataset, run, files, restoring=False):
    within(run / "files", run)
    operations = []
    for row in files:
        original = within(dataset / row["original"], dataset)
        quarantined = within(run / row["quarantined"], run / "files")
        source, target = (quarantined, original) if restoring else (original, quarantined)
        if restoring and not source.exists() and target.is_file() and digest(target) == row["sha256"]:
            continue  # Already restored, or never moved after an interrupted run.
        if not source.is_file() or digest(source) != row["sha256"]:
            raise ValueError(f"Missing or changed image; no files moved: {source}")
        if target.exists():
            raise ValueError(f"Destination already exists; refusing to overwrite: {target}")
        operations.append((source, target))
    return operations


def quarantine(plan, run):
    dataset = Path(plan["dataset"]).resolve()
    run = run.resolve()
    if run.is_relative_to(dataset) or dataset.is_relative_to(run):
        raise ValueError("Quarantine must be separate from dataset")
    files = []
    for group in plan["groups"]:
        # Check representatives too: never move copies if the retained image changed.
        for member in group["members"]:
            path = within(dataset / member["relative_path"], dataset)
            if not path.is_file() or digest(path) != member["sha256"]:
                raise ValueError(f"Missing or changed image; no files moved: {path}")
        for member in group["members"][1:]:
            relative = Path(member["relative_path"])
            files.append({"group_id": group["id"], "original": member["relative_path"],
                          "quarantined": (Path("files") / relative.parts[0] / group["id"] / Path(*relative.parts[1:])).as_posix(),
                          "sha256": member["sha256"], "kind": group["kind"],
                          "kept_in_dataset": group["members"][0]["relative_path"]})
    operations = verify_moves(dataset, run, files)
    # Check every destination and source before the first mutation.
    run.mkdir(parents=True, exist_ok=False)
    manifest = {**plan, "files": files, "status": "planned", "created_at_utc": datetime.now(timezone.utc).isoformat()}
    write_json(run / "manifest.json", manifest)
    for source, target in operations:
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(source), str(target))
    manifest["status"] = "moved"
    write_json(run / "manifest.json", manifest)
    return manifest


def restore(manifest_path, expected_dataset=None):
    manifest_path = manifest_path.resolve()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    dataset = Path(manifest["dataset"]).resolve()
    if expected_dataset is not None and dataset != expected_dataset.resolve():
        raise ValueError("Manifest dataset does not match this project's dataset")
    operations = verify_moves(dataset, manifest_path.parent, manifest["files"], restoring=True)
    for source, target in operations:
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(source), str(target))
    manifest["status"] = "restored"
    write_json(manifest_path, manifest)
    return len(operations)


def previews(run, manifest):
    dataset = Path(manifest["dataset"])
    font_path = Path("C:/Windows/Fonts/arial.ttf")
    font = ImageFont.truetype(str(font_path), 16) if font_path.exists() else ImageFont.load_default(size=16)
    moved = {r["original"]: r for r in manifest["files"]}
    sections = []
    for group in manifest["groups"]:
        members = group["members"]
        columns = min(4, len(members))
        sheet = Image.new("RGB", (columns * 260, ((len(members) + columns - 1) // columns) * 235), "white")
        draw = ImageDraw.Draw(sheet)
        paths = []
        for i, row in enumerate(members):
            original = row["relative_path"]
            path = run / moved[original]["quarantined"] if original in moved else dataset / original
            with decode_image_bytes(path.read_bytes()) as image:
                image.thumbnail((244, 170))
                x, y = (i % columns) * 260, (i // columns) * 235
                sheet.paste(image, (x + (260 - image.width) // 2, y + 32))
            label = "GIỮ TRONG DATASET" if i == 0 else "ĐÃ CHUYỂN RA"
            draw.text((x + 8, y + 6), label, fill="#166534" if i == 0 else "#b45309", font=font)
            name = Path(original).name
            draw.text((x + 8, y + 205), name[:25] + ("…" if len(name) > 25 else ""), fill="#334155", font=font)
            paths.append(f"<li><b>{html.escape(label)}</b>: {html.escape(original)}</li>")
        preview = f"previews/{group['id']}.jpg"
        (run / "previews").mkdir(exist_ok=True)
        sheet.save(run / preview, quality=90)
        sections.append(f"<section><h2>{group['id']} · {html.escape(members[0]['class_key'])} · {'Trùng nội dung' if group['kind'] == 'exact' else 'Gần trùng — cần xem lại'}</h2><img src='{preview}'><ul>{''.join(paths)}</ul></section>")
    text = f"""<!doctype html><html lang='vi'><meta charset='utf-8'><title>Ảnh trùng đã chuyển ra</title>
<style>body{{font:15px/1.6 'Segoe UI',sans-serif;background:#f1f5f9;color:#172b45;margin:24px auto;max-width:1150px;padding:0 16px}}header,section{{padding:20px;background:white;border:1px solid #dbe3ed;border-radius:10px;margin:16px 0}}h1{{font-size:26px}}h2{{font-size:18px}}img{{max-width:100%;height:auto}}li{{overflow-wrap:anywhere}}</style>
<header><h1>Ảnh trùng / gần trùng đã chuyển ra</h1><p>{len(manifest['files'])} ảnh trong {len(manifest['groups'])} nhóm. Ảnh đánh dấu GIỮ vẫn nằm trong dataset; ảnh ĐÃ CHUYỂN RA nằm trong thư mục files của lần quét này.</p>
<p>pHash có thể gom những ảnh giống nhau về bố cục. Hãy xem ảnh trước khi xóa. Không xóa manifest.json nếu còn muốn khôi phục bằng lệnh.</p></header>{''.join(sections)}</html>"""
    (run / "review.html").write_text(text, encoding="utf-8")


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--move", action="store_true", help="Chuyển ảnh dư ra dataset_duplicates/runs; mặc định chỉ kiểm tra")
    parser.add_argument("--restore", type=Path, help="Khôi phục từ đường dẫn manifest.json")
    parser.add_argument("--distance", type=int, default=6)
    args = parser.parse_args()
    dataset = (ROOT / "dataset").resolve()
    within(dataset, ROOT)
    if args.restore:
        if args.move:
            parser.error("Không dùng --move cùng --restore")
        manifest = args.restore if args.restore.is_absolute() else ROOT / args.restore
        within(manifest, ROOT / "dataset_duplicates/runs")
        print(f"Đã khôi phục {restore(manifest, dataset)} ảnh về dataset.")
        return
    if not dataset.is_dir() or not 0 <= args.distance <= 16:
        parser.error("Thiếu dataset hoặc distance không hợp lệ")
    reference_file = resolve_bundle() / "manifest.csv"
    reference = []
    if reference_file.is_file():
        with reference_file.open(encoding="utf-8-sig", newline="") as handle:
            reference = list(csv.DictReader(handle))
    plan = scan(dataset, args.distance, reference)
    count = sum(len(g["members"]) - 1 for g in plan["groups"])
    print(f"Đã quét {plan['scanned_images']} ảnh. Có {count} ảnh dư trong {len(plan['groups'])} nhóm trùng/gần trùng.")
    print(f"Nhóm khác nhãn để kiểm tra riêng: {len(plan['cross_label_groups_not_moved'])}; ảnh không hợp lệ giữ nguyên: {len(plan['invalid_images_not_moved'])}.")
    if not args.move:
        print("Chỉ kiểm tra, chưa chuyển ảnh. Chạy npm run ai:duplicates -- --move để gom ảnh ra thư mục riêng.")
        return
    if not count:
        print("Không có ảnh dư để chuyển.")
        return
    run = ROOT / "dataset_duplicates/runs" / (datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + uuid4().hex[:8])
    within(run, ROOT / "dataset_duplicates/runs")
    manifest = quarantine(plan, run)
    previews(run, manifest)
    print(f"Đã chuyển {len(manifest['files'])} ảnh. Xem: {run / 'review.html'}\nẢnh gốc đã chuyển: {run / 'files'}\nKhôi phục: npm run ai:duplicates -- --restore { (run / 'manifest.json').relative_to(ROOT).as_posix() }")


if __name__ == "__main__":
    main()
