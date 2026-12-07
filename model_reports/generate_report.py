"""Export reproducible test metrics and figures from a trained landmark bundle.

Reads saved results only: no model training, inference, API calls or dataset edits.
Confusion matrix orientation: rows = actual, columns = predicted.
"""
import argparse
import csv
import hashlib
import html
import json
import math
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
RUNS = ROOT / "apps/ai/models/runs"
SOURCE_FILES = ("metrics.json", "classes.json", "training_config.json", "training_summary.json", "history.json")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def resolve_path(value):
    path = Path(value)
    return path.resolve() if path.is_absolute() else (ROOT / path).resolve()


def latest_bundle():
    candidates = [p for p in RUNS.glob("*") if p.is_dir() and (p / "complete.json").is_file()
                  and all((p / f).is_file() for f in SOURCE_FILES)]
    if not candidates:
        raise ValueError("Chưa có lần train hoàn tất. Dùng --bundle để chỉ định thư mục model.")
    return max(candidates, key=lambda p: p.name)


def safe_divide(numerator, denominator):
    # Same convention as classification_report(zero_division=0).
    return numerator / denominator if denominator else 0.0


def calculate_report(matrix, classes):
    size = len(classes)
    if not size or len(matrix) != size or any(len(row) != size for row in matrix):
        raise ValueError("Kích thước confusion_matrix không khớp danh sách lớp.")
    if any(type(value) is not int or value < 0 for row in matrix for value in row):
        raise ValueError("Confusion matrix phải chứa số nguyên không âm.")
    support = [sum(row) for row in matrix]
    predicted = [sum(matrix[r][c] for r in range(size)) for c in range(size)]
    total = sum(support)
    if not total:
        raise ValueError("Tập test rỗng.")
    rows = []
    for i, c in enumerate(classes):
        tp = matrix[i][i]
        precision = safe_divide(tp, predicted[i])
        recall = safe_divide(tp, support[i])
        rows.append({"class_key": c["class_key"], "display_name": c["display_name"],
                     "precision": precision, "recall": recall,
                     "f1_score": safe_divide(2 * precision * recall, precision + recall),
                     "support": support[i], "predicted_count": predicted[i], "correct": tp})
    averages = {
        "macro_avg": {metric: sum(r[metric] for r in rows) / size for metric in ("precision", "recall", "f1_score")},
        "weighted_avg": {metric: sum(r[metric] * r["support"] for r in rows) / total
                         for metric in ("precision", "recall", "f1_score")},
    }
    return {"n": total, "correct": sum(matrix[i][i] for i in range(size)),
            "accuracy": sum(matrix[i][i] for i in range(size)) / total,
            "per_class": rows, **averages}


def load_results(bundle):
    sources = {name: read_json(bundle / name) for name in SOURCE_FILES}
    metrics, classes = sources["metrics.json"], sources["classes.json"]
    classes = sorted(classes, key=lambda c: c["index"])
    if [c["index"] for c in classes] != list(range(len(classes))):
        raise ValueError("Chỉ số lớp không liên tục.")
    keys = [c["class_key"] for c in classes]
    if len(set(keys)) != len(keys) or metrics.get("class_order") != keys:
        raise ValueError("Thứ tự lớp trong metrics.json khác classes.json; không xuất bảng sai nhãn.")
    if metrics.get("split") != "test":
        raise ValueError("Báo cáo này chỉ nhận kết quả trên tập test.")
    report = calculate_report(metrics["confusion_matrix"], classes)
    for name, actual in (("accuracy", report["accuracy"]), ("macro_f1", report["macro_avg"]["f1_score"])):
        value = metrics.get(name)
        if not isinstance(value, (int, float)) or not math.isclose(value, actual, abs_tol=1e-6):
            raise ValueError(f"{name} không khớp confusion_matrix.")
    if metrics.get("n") != report["n"]:
        raise ValueError("Số ảnh test không khớp tổng confusion_matrix.")
    accepted, coverage = metrics.get("accepted"), metrics.get("coverage")
    if (type(accepted) is not int or not 0 <= accepted <= report["n"]
            or not isinstance(coverage, (int, float))
            or not math.isclose(coverage, accepted / report["n"], abs_tol=1e-6)):
        raise ValueError("Coverage hoặc số ảnh được chấp nhận không hợp lệ.")
    accepted_accuracy = metrics.get("accepted_accuracy")
    if accepted and (not isinstance(accepted_accuracy, (int, float)) or not 0 <= accepted_accuracy <= 1):
        raise ValueError("Accepted accuracy không hợp lệ.")
    if not accepted and accepted_accuracy is not None:
        raise ValueError("Không có ảnh được chấp nhận thì accepted_accuracy phải là null.")
    report["rejection_filter"] = {"accepted": accepted, "rejected": report["n"] - accepted,
                                   "coverage": accepted / report["n"], "accepted_accuracy": accepted_accuracy,
                                   "ood_validated": metrics.get("ood_validated", False)}
    return sources, classes, report


def export_csv(output, matrix, classes, report, history):
    fields = ["class_key", "display_name", "precision", "recall", "f1_score", "support"]
    with (output / "classification_report.csv").open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in report["per_class"]:
            writer.writerow({key: f"{row[key]:.6f}" if key in ("precision", "recall", "f1_score") else row[key]
                             for key in fields})
        for key, label in (("macro_avg", "Macro avg"), ("weighted_avg", "Weighted avg")):
            writer.writerow({"class_key": key, "display_name": label, "support": report["n"],
                             **{k: f"{v:.6f}" for k, v in report[key].items()}})
    with (output / "confusion_matrix.csv").open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["actual / predicted", *[c["class_key"] for c in classes]])
        writer.writerows([c["class_key"], *row] for c, row in zip(classes, matrix))
    if history:
        with (output / "training_history.csv").open("w", encoding="utf-8-sig", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=["epoch", "phase", "train_loss", "val_loss", "val_macro_f1"])
            writer.writeheader()
            writer.writerows({k: row[k] for k in writer.fieldnames} for row in history)


def plotting():
    os.environ.setdefault("MPLCONFIGDIR", str(HERE / ".cache" / "matplotlib"))
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        from matplotlib.ticker import MaxNLocator
    except ImportError as exc:
        raise ValueError("Thiếu matplotlib. Chạy npm run ai:report:setup rồi chạy lại.") from exc
    plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10, "axes.spines.top": False,
                         "axes.spines.right": False, "savefig.facecolor": "white"})
    return plt, MaxNLocator


def figures(output, matrix, classes, report, history, summary):
    plt, integer_ticks = plotting()
    labels = [c["display_name"] for c in classes]
    # Tables use a fixed scale [0, 1], not percentages.
    table_rows = [[r["display_name"], f"{r['precision']:.4f}", f"{r['recall']:.4f}",
                   f"{r['f1_score']:.4f}", str(r["support"])] for r in report["per_class"]]
    for key, label in (("macro_avg", "Macro avg"), ("weighted_avg", "Weighted avg")):
        row = report[key]
        table_rows.append([label, f"{row['precision']:.4f}", f"{row['recall']:.4f}", f"{row['f1_score']:.4f}", str(report["n"])])
    fig, ax = plt.subplots(figsize=(11, max(5, len(table_rows) * .32 + 1.8)))
    ax.axis("off")
    ax.set_title("Kết quả phân loại trên tập test", loc="left", fontsize=19, weight="bold", pad=42)
    ax.text(0, 1.025, f"{len(classes)} địa điểm · {report['n']} ảnh · Accuracy {report['accuracy']:.2%} · Chưa áp dụng bộ lọc từ chối",
            transform=ax.transAxes, color="#475569", fontsize=10)
    table = ax.table(cellText=table_rows, colLabels=["Địa điểm", "Precision", "Recall", "F1-score", "Số ảnh"],
                     colWidths=[.46, .14, .14, .14, .12], cellLoc="center", loc="upper center", bbox=[0, 0, 1, .99])
    table.auto_set_font_size(False)
    table.set_fontsize(10)
    for (r, c), cell in table.get_celld().items():
        cell.set_edgecolor("#e2e8f0")
        cell.set_linewidth(.5)
        if r == 0:
            cell.set_facecolor("#163457")
            cell.set_text_props(color="white", weight="bold")
        else:
            cell.set_facecolor("#eff6ff" if r > len(classes) else "#f8fafc" if r % 2 == 0 else "white")
            if r > len(classes):
                cell.set_text_props(weight="bold")
            if c == 0:
                cell.set_text_props(ha="left")
    fig.text(.125, .035, "Precision / Recall / F1: thang 0–1. Macro: trung bình các lớp; Weighted: theo số ảnh mỗi lớp.", fontsize=9, color="#475569")
    fig.savefig(output / "classification_report.png", dpi=240, bbox_inches="tight")
    plt.close(fig)
    for normalized in (False, True):
        values = [[safe_divide(v, sum(row)) for v in row] for row in matrix] if normalized else matrix
        fig, ax = plt.subplots(figsize=(14, 12))
        image = ax.imshow(values, cmap="Blues", vmin=0, vmax=1 if normalized else max(map(max, matrix)))
        ax.set_xticks(range(len(labels)), labels, rotation=55, ha="right", fontsize=9)
        ax.set_yticks(range(len(labels)), labels, fontsize=9)
        ax.set_xlabel("Địa điểm dự đoán", labelpad=14)
        ax.set_ylabel("Địa điểm thực tế", labelpad=14)
        ax.set_title("Ma trận nhầm lẫn trên tập test" + (" — chuẩn hóa theo hàng" if normalized else " — số ảnh"),
                     fontsize=17, weight="bold", pad=20)
        limit = 1 if normalized else max(map(max, matrix))
        for i, row in enumerate(values):
            for j, value in enumerate(row):
                ax.text(j, i, f"{value:.0%}" if normalized else str(value), ha="center", va="center", fontsize=8,
                        color="white" if value > limit / 2 else "#334155")
        fig.colorbar(image, ax=ax, shrink=.76, label="Tỷ lệ trong lớp thực tế" if normalized else "Số ảnh")
        fig.tight_layout()
        fig.savefig(output / ("confusion_matrix_normalized.png" if normalized else "confusion_matrix.png"), dpi=240, bbox_inches="tight")
        plt.close(fig)
    if history:
        epochs = [r["epoch"] for r in history]
        fig, axes = plt.subplots(1, 2, figsize=(13, 4.8))
        axes[0].plot(epochs, [r["train_loss"] for r in history], label="Train loss", color="#2563eb", linewidth=2)
        axes[0].plot(epochs, [r["val_loss"] for r in history], label="Validation loss", color="#d97706", linewidth=2)
        axes[0].set(title="Loss theo epoch", ylabel="Cross-entropy loss")
        axes[1].plot(epochs, [r["val_macro_f1"] for r in history], label="Validation Macro F1", color="#0f766e", linewidth=2)
        axes[1].set(title="Macro F1 trên validation", ylabel="F1-score", ylim=(0, 1.03))
        fine = next((r["epoch"] for r in history if r["phase"] == "fine_tune"), None)
        for ax in axes:
            if fine is not None:
                ax.axvline(fine - .5, linestyle=":", color="#64748b", label="Bắt đầu fine-tune")
            ax.axvline(summary["best_epoch"], linestyle="--", color="#a21caf", label=f"Checkpoint tốt nhất: {summary['best_epoch']}")
            ax.set_xlabel("Epoch")
            ax.xaxis.set_major_locator(integer_ticks(integer=True))
            ax.grid(alpha=.18)
            ax.legend(fontsize=8, loc="best")
        fig.suptitle("Quá trình huấn luyện ResNet50", fontsize=17, weight="bold")
        fig.tight_layout()
        fig.savefig(output / "training_curves.png", dpi=240, bbox_inches="tight")
        plt.close(fig)


def number(value):
    return f"{value:.4f}"


def make_html(output, bundle, sources, report):
    config, summary = sources["training_config.json"], sources["training_summary.json"]
    escape = lambda value: html.escape(str(value), quote=True)
    rows = []
    for row in report["per_class"]:
        rows.append(f"<tr><td>{escape(row['display_name'])}</td><td>{number(row['precision'])}</td>"
                    f"<td>{number(row['recall'])}</td><td>{number(row['f1_score'])}</td><td>{row['support']}</td></tr>")
    for key, label in (("macro_avg", "Macro avg"), ("weighted_avg", "Weighted avg")):
        row = report[key]
        rows.append(f"<tr class='average'><td>{label}</td><td>{number(row['precision'])}</td>"
                    f"<td>{number(row['recall'])}</td><td>{number(row['f1_score'])}</td><td>{report['n']}</td></tr>")
    filt = report["rejection_filter"]
    accepted_accuracy = f"{filt['accepted_accuracy']:.2%}" if filt["accepted_accuracy"] is not None else "Không có"
    dataset = config.get("dataset_report", {})
    split_counts = {}
    for counts in dataset.get("classes", {}).values():
        for split, count in counts.items():
            split_counts[split] = split_counts.get(split, 0) + count
    split_table = "".join(f"<tr><td>{escape(k)}</td><td>{v}</td></tr>" for k, v in split_counts.items())
    split_description = (
        "Test được giữ riêng theo thư mục test/ của từng địa điểm. Ảnh hợp lệ trong train/ được chia theo từng lớp: "
        "75% train, 12,5% validation, 12,5% calibration, làm tròn theo số ảnh. "
        if config.get("split_mode") == "folders" else
        "Luồng chia legacy; nếu khởi tạo từ bundle cũ, tập test được bảo toàn theo manifest nguồn. "
    )
    files = ["classification_report.png", "classification_report.csv", "confusion_matrix.png",
             "confusion_matrix_normalized.png", "confusion_matrix.csv", "training_curves.png",
             "training_history.csv", "summary.json"]
    links = "".join(f"<a href='{name}'>{name}</a>" for name in files if (output / name).exists())
    curves = "<section><h2>4. Quá trình huấn luyện</h2><img src='training_curves.png' alt='Loss và validation Macro F1 theo epoch'></section>" if sources["history.json"] else ""
    text = f"""<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Báo cáo nhận dạng địa điểm — {escape(bundle.name)}</title><style>
*{{box-sizing:border-box}}body{{margin:0;background:#f1f5f9;color:#172b45;font:15px/1.6 'Segoe UI',Arial,sans-serif}}
main{{max-width:1160px;margin:32px auto;padding:0 24px 48px}}header,section{{background:white;border:1px solid #dbe3ed;border-radius:12px;padding:28px 32px;margin:20px 0}}
h1{{font-size:28px;margin:4px 0 10px}}h2{{font-size:21px;margin:0 0 16px}}h3{{font-size:16px}}p{{margin:10px 0}}.eyebrow{{font-size:12px;font-weight:700;letter-spacing:1.5px;color:#2563eb}}.muted{{color:#64748b}}.path{{overflow-wrap:anywhere;font-size:12px}}
.cards{{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin:24px 0}}.card{{border:1px solid #dbe3ed;border-radius:8px;padding:16px}}.card strong{{display:block;font-size:28px;color:#163457}}.card span{{color:#64748b;font-size:13px}}
table{{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}}th,td{{padding:9px 14px;border-bottom:1px solid #e2e8f0;text-align:right}}th{{background:#163457;color:white;font-weight:600}}td:first-child,th:first-child{{text-align:left}}tbody tr:nth-child(even){{background:#f8fafc}}tr.average{{background:#eff6ff!important;font-weight:700}}img{{display:block;width:100%;height:auto}}
.notice{{border-left:3px solid #2563eb;background:#f8fafc;padding:12px 16px;font-size:13px}}.downloads{{display:flex;flex-wrap:wrap;gap:8px}}a{{color:#1d4ed8}}.downloads a{{border:1px solid #cbd5e1;border-radius:6px;padding:5px 10px;font-size:12px;text-decoration:none}}
@media(max-width:700px){{main{{padding:0 10px}}header,section{{padding:18px 12px}}.cards{{grid-template-columns:repeat(2,1fr)}}th,td{{padding:7px 5px;font-size:12px}}}}
@media print{{body{{background:white}}main{{max-width:none;margin:0;padding:0}}header,section{{break-inside:avoid;border:0;padding:12px 0}}.downloads{{display:none}}}}
</style></head><body><main>
<header><div class="eyebrow">JOURNITRIP · ĐÁNH GIÁ MÔ HÌNH</div><h1>Nhận dạng địa điểm bằng ResNet50</h1>
<p class="muted">Kết quả trên tập test được giữ lại trong quá trình train · {len(report['per_class'])} địa điểm</p>
<p class="path">Model: {escape(config['model_version'])}<br>Nguồn: {escape(bundle)}</p>
<div class="cards"><div class="card"><strong>{report['accuracy']:.2%}</strong><span>Accuracy toàn bộ test</span></div>
<div class="card"><strong>{report['macro_avg']['f1_score']:.4f}</strong><span>Macro F1 toàn bộ test</span></div>
<div class="card"><strong>{report['n']}</strong><span>Số ảnh test</span></div>
<div class="card"><strong>{summary['best_epoch']}</strong><span>Epoch checkpoint tốt nhất</span></div></div>
<p class="notice">Các chỉ số phân loại bên dưới dùng toàn bộ ảnh test, trước bộ lọc từ chối. Không bao gồm OpenAI fallback hoặc kết quả tìm tour.</p></header>
<section><h2>1. Precision, Recall và F1 theo địa điểm</h2><p class="muted">Thang điểm 0–1; số ảnh là support trên tập test.</p>
<table><thead><tr><th>Địa điểm</th><th>Precision</th><th>Recall</th><th>F1-score</th><th>Số ảnh</th></tr></thead><tbody>{''.join(rows)}</tbody></table>
<p class="muted">Accuracy: {report['correct']}/{report['n']} ảnh đúng ({report['accuracy']:.2%}). Macro avg: mỗi lớp có trọng số bằng nhau. Weighted avg: theo số ảnh từng lớp. Chỉ số không xác định do mẫu số 0 được ghi là 0.</p></section>
<section><h2>2. Kết quả sau bộ lọc từ chối</h2><table><tbody>
<tr><td>Coverage — tỷ lệ ảnh được chấp nhận</td><td>{filt['coverage']:.2%}</td></tr>
<tr><td>Số ảnh được chấp nhận / tổng ảnh test</td><td>{filt['accepted']} / {report['n']}</td></tr>
<tr><td>Số ảnh bị từ chối</td><td>{filt['rejected']}</td></tr>
<tr><td>Accuracy chỉ trên ảnh được chấp nhận</td><td>{accepted_accuracy}</td></tr></tbody></table>
<p class="notice">Accuracy sau lọc chỉ áp dụng cho {filt['accepted']} ảnh được chấp nhận, không phải toàn bộ {report['n']} ảnh. Chưa có đánh giá độc lập với ảnh ngoài các lớp được hỗ trợ (OOD).</p></section>
<section><h2>3. Ma trận nhầm lẫn</h2><p class="muted">Hàng: nhãn thực tế. Cột: nhãn dự đoán. Đường chéo là dự đoán đúng.</p>
<img src="confusion_matrix.png" alt="Ma trận nhầm lẫn dạng số ảnh"><img src="confusion_matrix_normalized.png" alt="Ma trận nhầm lẫn chuẩn hóa theo từng lớp thực tế"></section>
{curves}<section><h2>5. Dữ liệu và cấu hình đối chiếu</h2><table><tbody>{split_table}
<tr><td>Ảnh đầu vào trong lần train</td><td>{dataset.get('total_files', '—')}</td></tr>
<tr><td>Ảnh sử dụng sau kiểm tra và loại trùng</td><td>{dataset.get('usable_images', '—')}</td></tr>
<tr><td>Khởi tạo</td><td>{escape(config.get('initialization', '—'))}</td></tr>
<tr><td>Seed</td><td>{config.get('seed', '—')}</td></tr>
<tr><td>Best validation Macro F1 (khác chỉ số test)</td><td>{summary['best_val_macro_f1']:.4f}</td></tr></tbody></table>
<p class="muted">Số liệu được đọc từ bundle đã train, không phải từ dataset hiện tại. {split_description}Đây là đánh giá trên bộ dữ liệu nội bộ, chưa phải một bộ test bên ngoài độc lập.</p>
<p class="path">Checkpoint SHA256: {escape(summary['checkpoint_sha256'])}</p></section>
<section><h2>Tệp dùng cho báo cáo</h2><p>Ảnh PNG độ phân giải cao có thể chèn trực tiếp vào Word; cũng có thể chụp từng phần trang này.</p><div class="downloads">{links}</div></section>
</main></body></html>"""
    (output / "report.html").write_text(text, encoding="utf-8")


def print_results(bundle, output, report):
    print(f"\nMODEL: {bundle}\nTẬP TEST: {report['n']} ảnh; {len(report['per_class'])} địa điểm\n")
    print(f"{'Địa điểm':<32} {'Precision':>10} {'Recall':>10} {'F1-score':>10} {'Số ảnh':>8}")
    print("-" * 76)
    for row in report["per_class"]:
        print(f"{row['display_name']:<32} {row['precision']:>10.4f} {row['recall']:>10.4f} {row['f1_score']:>10.4f} {row['support']:>8}")
    print("-" * 76)
    for key, label in (("macro_avg", "Macro avg"), ("weighted_avg", "Weighted avg")):
        row = report[key]
        print(f"{label:<32} {row['precision']:>10.4f} {row['recall']:>10.4f} {row['f1_score']:>10.4f} {report['n']:>8}")
    print(f"\nAccuracy toàn bộ test: {report['accuracy']:.2%} ({report['correct']}/{report['n']})")
    filt = report["rejection_filter"]
    print(f"Coverage sau lọc: {filt['coverage']:.2%} ({filt['accepted']}/{report['n']})")
    if filt["accepted_accuracy"] is not None:
        print(f"Accuracy chỉ trên ảnh được chấp nhận: {filt['accepted_accuracy']:.2%}")
    print(f"\nĐã xuất: {output}\nMở để chụp báo cáo: {output / 'report.html'}")


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", help="Bundle đã train; mặc định chọn lần train hoàn tất mới nhất")
    parser.add_argument("--output", help="Thư mục kết quả; mặc định model_reports/output/<tên bundle>")
    args = parser.parse_args(argv)
    bundle = resolve_path(args.bundle) if args.bundle else latest_bundle()
    sources, classes, report = load_results(bundle)
    plotting()  # Check dependencies before writing any output.
    output = resolve_path(args.output) if args.output else HERE / "output" / bundle.name
    if output == bundle or output in bundle.parents or bundle in output.parents:
        raise ValueError("Thư mục báo cáo phải tách khỏi bundle model nguồn.")
    output.mkdir(parents=True, exist_ok=True)
    provenance = {"model_version": sources["training_config.json"]["model_version"], "source_bundle": str(bundle),
                  "generated_at_utc": datetime.now(timezone.utc).isoformat(),
                  "source_sha256": {name: hashlib.sha256((bundle / name).read_bytes()).hexdigest() for name in SOURCE_FILES}}
    write_json(output / "summary.json", {**report, "provenance": provenance})
    export_csv(output, sources["metrics.json"]["confusion_matrix"], classes, report, sources["history.json"])
    figures(output, sources["metrics.json"]["confusion_matrix"], classes, report, sources["history.json"], sources["training_summary.json"])
    make_html(output, bundle, sources, report)
    print_results(bundle, output, report)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError) as error:
        print(f"Không xuất được báo cáo: {error}", file=sys.stderr)
        sys.exit(1)
