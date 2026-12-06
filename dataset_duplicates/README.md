# Gom ảnh trùng để kiểm tra và xóa thủ công

Chạy từ gốc dự án:

```powershell
# Chỉ kiểm tra, chưa chuyển ảnh.
npm run ai:duplicates

# Giữ một ảnh đại diện mỗi nhóm trong dataset; chuyển ảnh dư ra thư mục riêng.
npm run ai:duplicates -- --move
```

Mỗi lần gom lưu trong `dataset_duplicates/runs/<thời-gian>-<id>/`:

- `review.html`: mở bằng trình duyệt để đối chiếu các nhóm.
- `previews/`: ảnh nhỏ xem trước; màu xanh là ảnh giữ trong dataset, màu cam là ảnh đã chuyển ra.
- `files/`: **các file ảnh gốc đã chuyển khỏi dataset**, giữ cấu trúc lớp/nhóm. Đây là nơi bạn xóa những ảnh dư sau khi xem lại. Thư mục này không chứa bản gốc của ảnh đại diện được giữ trong dataset.
- `manifest.json`: danh sách đường dẫn gốc, hash và đường dẫn mới, dùng để khôi phục.

Ảnh được so sánh bằng SHA256 và pHash (khoảng cách mặc định 6), cùng cách tính pHash với pipeline train. Nhóm có ảnh ở nhiều lớp địa điểm được ghi riêng trong manifest và giữ nguyên để tránh tự chọn nhãn. Ảnh không đọc được bằng decoder của AI cũng được ghi lại và giữ nguyên.

Ưu tiên giữ ảnh đại diện đang được dùng trong manifest của model hiện tại, ưu tiên tập test/validation/calibration; nếu không có thì chọn ảnh độ phân giải lớn nhất. pHash là bộ lọc gần giống, có thể gom các ảnh có bố cục tương tự; luôn xem lại trước khi xóa hẳn. Các nhóm có thể chứa ảnh gần trùng theo chuỗi liên kết.

Khôi phục toàn bộ ảnh chưa bị xóa khỏi một lần gom:

```powershell
npm run ai:duplicates -- --restore dataset_duplicates/runs/<ten-lan-gom>/manifest.json
```

Lệnh khôi phục kiểm tra hash và không ghi đè file đã tồn tại. Nếu đã xóa ảnh trong `files/`, không thể khôi phục ảnh đó bằng manifest. Có thể khôi phục thủ công từng ảnh về đường dẫn ghi trong manifest trước khi chạy lại lệnh.

Không có lệnh xóa tự động. Model và số liệu báo cáo của lần train trước không bị sửa; những lần train sau đọc dataset đã được làm gọn. Không chạy lệnh gom cùng lúc với một lượt train đang đọc dataset.
