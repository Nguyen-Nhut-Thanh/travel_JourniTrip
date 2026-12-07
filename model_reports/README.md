# Xuất kết quả mô hình nhận dạng địa điểm

Thư mục này chứa mã chạy báo cáo. Kết quả được lưu riêng trong `output/<tên-lần-train>/`. Công cụ chỉ đọc kết quả đã train, không train lại, không sửa model và không gọi API.

## Chạy từ gốc dự án

Chỉ cần cài thư viện vẽ biểu đồ một lần, dùng chung môi trường Python AI:

```powershell
cd D:\travel_v1
npm run ai:report:setup
```

Xuất báo cáo cho **lần train hoàn tất mới nhất** trong `apps/ai/models/runs/`:

```powershell
npm run ai:report
```

Hoặc chọn chính xác lần train đã hoàn tất:

```powershell
npm run ai:report -- --bundle apps/ai/models/runs/20261206T085853Z-922a7a9d
```

Mở file `model_reports/output/20261206T085853Z-922a7a9d/report.html` bằng trình duyệt để chụp từng phần. Có thể chèn thẳng các ảnh PNG vào Word để chữ rõ hơn. Mỗi lần train được xuất vào một thư mục riêng; chạy lại cùng bundle sẽ cập nhật các file kết quả của bundle đó.

## Các file xuất ra

| File | Nội dung |
| --- | --- |
| `report.html` | Trang báo cáo tiếng Việt, mở offline, có bảng chỉ số và toàn bộ hình |
| `classification_report.png` | Bảng Precision, Recall, F1-score và số ảnh của từng địa điểm, Macro avg và Weighted avg |
| `classification_report.csv` | Cùng bảng chỉ số, mở được bằng Excel, giữ tiếng Việt |
| `confusion_matrix.png` | Ma trận nhầm lẫn dạng số lượng ảnh |
| `confusion_matrix_normalized.png` | Ma trận nhầm lẫn theo tỷ lệ trong từng lớp thực tế |
| `confusion_matrix.csv` | Số liệu ma trận, hàng là thực tế, cột là dự đoán |
| `training_curves.png` | Train/validation loss và validation Macro F1 theo epoch; đánh dấu fine-tune và checkpoint tốt nhất |
| `training_history.csv` | Lịch sử train dạng bảng |
| `summary.json` | Chỉ số đầy đủ và nguồn số liệu, bao gồm SHA256 của các file đầu vào |

Ảnh xuất ở 240 DPI. Precision, Recall và F1 trong bảng dùng thang **0–1**, Accuracy và Coverage trên trang báo cáo dùng **phần trăm**.

## Ghi đúng trong báo cáo

- Bảng Precision/Recall/F1 và ma trận nhầm lẫn dùng **toàn bộ tập test**, trước khi áp dụng bộ lọc từ chối. Chỉ số được tính lại từ `confusion_matrix` và đối chiếu với Accuracy/Macro F1 đã lưu.
- `Support` là số ảnh thực tế của mỗi lớp trong tập test. Macro avg coi trọng số các lớp bằng nhau; Weighted avg tính theo support. Mẫu số bằng 0 thì ghi chỉ số là 0.
- Coverage là tỷ lệ ảnh được bộ lọc chấp nhận. Accepted accuracy chỉ là độ chính xác trên phần ảnh được chấp nhận, không phải độ chính xác toàn bộ tập test.
- Không có bảng Precision/Recall/F1 **sau lọc** từ dữ liệu lưu hiện tại; không suy diễn bảng đó từ ma trận trước lọc.
- Không bao gồm nhánh OpenAI fallback và kết quả tìm tour. Chưa đánh giá OOD độc lập.
- Với chế độ `folders` mới, báo cáo ghi rõ test được dành riêng bằng thư mục và phần train được chia 75% / 12,5% / 12,5%. Với luồng legacy khởi tạo từ bundle cũ, pipeline giữ split theo manifest nguồn. Các tập test này thuộc bộ dữ liệu nội bộ, không được gọi là bộ test bên ngoài độc lập.
- Báo cáo dùng số liệu lưu trong bundle của lần train đó; thêm hoặc xóa ảnh trong `dataset/` sau khi train không thay đổi số liệu báo cáo.
- Công cụ mặc định chọn **lần train hoàn tất mới nhất**, có thể khác model đang được dịch vụ AI sử dụng. Tên bundle nguồn luôn được in trên terminal và trên báo cáo. Dùng `--bundle` nếu cần chọn cố định.

## Kiểm thử phép tính

```powershell
.\apps\ai\.venv\Scripts\python.exe -m unittest discover -s model_reports -p test_generate_report.py -v
```

Các bài kiểm tra kiểm chứng chiều ma trận, precision/recall, trọng số của F1, trường hợp mẫu số 0, thứ tự lớp và việc từ chối số liệu không nhất quán.
