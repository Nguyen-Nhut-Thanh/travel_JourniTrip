# AI và chatbot JourniTrip

Website gọi `POST /ai/chat` hoặc `POST /ai/chat/image` của NestJS. Python không quyết định giá bán hoặc điều kiện voucher trong luồng này.

## Luồng chính

1. Web gửi câu hỏi, tối đa 4 câu trước đó, danh sách tour gần nhất, tour đang chọn và `context` đã nhận từ backend.
2. NestJS xác thực đầu vào. Chào hỏi và thao tác nhanh từ thẻ tour có thể xử lý trực tiếp.
3. `/internal/interpret` của FastAPI trả `TourIntent` theo schema; NestJS kiểm tra lại bằng Zod.
4. NestJS đọc các lịch hợp lệ theo trang 100 bản ghi, kiểm tra hạn nhận khách/số chỗ và xếp hạng lịch phù hợp nhất của từng tour.
5. Giá, khuyến mãi và voucher dùng các service nghiệp vụ của backend. Giá trẻ em/em bé chưa công bố luôn được ghi rõ là tạm tính; chưa áp mã trên tổng giá còn thiếu.

Ngân sách mỗi người như “cỡ 10tr”, “khoảng 10 triệu” hoặc “có tour nào 10tr không” được tìm trong khoảng ±2,5 triệu, gồm cả hai đầu mút, rồi ưu tiên giá gần mức khách nêu nhất. Ví dụ 10 triệu tìm từ 7,5 đến 12,5 triệu. Yêu cầu “dưới/tối đa” và “đúng/chính xác” vẫn giữ giới hạn tương ứng; không nới ngân sách tổng của nhóm.

Ảnh đi qua `/internal/vision/recognize`. Ngân sách, ngày đi, thời lượng và số khách trong chú thích ảnh được áp dụng bằng cùng bộ lọc với tìm kiếm văn bản. Khi không có tour tham quan đúng địa danh nhưng có tour cùng khu vực, câu trả lời nêu rõ đó là phương án thay thế.

## Prompt và contracts

Thời lượng có các trường `duration_days`, `duration_days_until` (cuối khoảng), `duration_nights` và `duration_mode`. Backend hiểu trực tiếp `3n2đ`, `3n2d`, `3 ngày 2 đêm`, `3–4 ngày`. Một số ngày mặc định tìm lệch tối đa 1 ngày; khoảng được nêu rõ giữ nguyên hai đầu mút. Đêm ưu tiên gần mức khách nêu (±1), đồng thời chấp nhận lịch trình chuẩn chênh tối đa 1 giữa ngày/đêm trong cửa sổ ngày, để cách ghi như 5n6đ vẫn tìm được 4n3đ/6n5đ. Không mở rộng vô hạn khi không có kết quả. “Đúng/chính xác” giữ cả ngày và đêm; “tối đa/không quá” giữ trần. Kết quả ưu tiên thời lượng gần nhất và ghi thời lượng thật. Đổi thời lượng thay cả nhóm trường cũ, giữ bộ lọc điểm đến/giá/ngày khởi hành khi tiếp nối. Ngày lịch khởi hành vẫn là bộ lọc riêng, không tự nới ngày đi.

- `app/modules/chatbot/prompts.py`: nơi duy nhất định nghĩa prompt chatbot. `CHATBOT_RULES` chứa quy tắc chung; `INTENT_SYSTEM_PROMPT` phân tích JSON; `RESPONSE_SYSTEM_PROMPT` dành cho câu trả lời RAG tương thích. Hai prompt có nhiệm vụ khác nhau và không lặp trong `main.py`.
- `app/modules/chatbot/schemas.py`: schema Python cho yêu cầu phân tích và `TourIntent`.
- `app/modules/chatbot/intent_service.py`: chuẩn bị ngày Việt Nam/ngữ cảnh và gọi mô hình.
- `app/api/chatbot_internal_routes.py`: route nội bộ, kiểm tra token, giới hạn đồng thời và xử lý lỗi.
- `packages/shared/src/chat/ai-contracts.ts`: contracts web/API và schema Zod tương ứng.
- `app/clients/openai_client.py`: HTTP client dùng lại kết nối, chuẩn hóa URL, parse/validate JSON và che chi tiết lỗi upstream.

Prompt phân tích quyết định ngữ cảnh trước rồi mới phân loại yêu cầu và trích xuất. Với `refine`, các bộ lọc không đổi trả `null` để backend kế thừa; với `new`, không sao chép điều kiện cũ. Prompt giữ nguyên mức giá khách nêu, phần dung sai do backend áp dụng. Tìm tour gia đình được tách rõ khỏi hỏi chính sách trẻ em; câu hỏi phí visa bao gồm được tách khỏi thủ tục xin visa. Prompt RAG chỉ diễn đạt dữ liệu/công cụ hiện có, nêu rõ giá tạm tính và không tự khẳng định đã đặt/giữ chỗ.

`context_mode` có ba giá trị: `new` bắt đầu yêu cầu mới; `refine` sửa bộ lọc tìm kiếm; `followup` hỏi tiếp hoặc sửa số khách của tour/nhóm đang chọn. Không gửi giá hay quyền dùng voucher trong context: backend luôn đọc và kiểm tra lại dữ liệu hiện tại. `recentTours` giữ thứ tự danh sách khi khách chọn bằng số. `nextAction=party` yêu cầu bổ sung số khách.

Yêu cầu tìm kiếm mới có nội dung đầy đủ được gửi sang AI không kèm lịch sử/bộ lọc/lựa chọn cũ. Các câu hỏi loại tour đơn giản như “tour nước ngoài có ko”, “z có tour nước ngoài ko”, “có tour trong nước không” được xử lý trực tiếp từ catalog với bộ lọc mới, không gọi mô hình. Vì vậy hỏi lại loại tour mà không nhắc giá sẽ bỏ mức giá trước đó; “cùng ngân sách đó” hoặc “tháng sau thì sao” vẫn giữ ngữ cảnh để bổ sung bộ lọc.

Miền Bắc/Trung/Nam dùng `destination_region=north/central/south`, tách khỏi `departure_region` là miền khởi hành. Backend lấy toàn bộ cây địa điểm và mở rộng các nút `mien-bac`, `mien-trung`, `mien-nam` tới địa điểm con để lọc theo `tour_destinations.location_id`; không phân miền từ chữ trong tên tour hay nơi xuất phát. Tour liên miền có thể xuất hiện khi có điểm tham quan trong miền được hỏi. Không có địa điểm/tour phù hợp thì trả rỗng, không lấy tour khác miền thay thế. Câu hỏi đơn giản như “có tour miền trung ko” không cần gọi mô hình; yêu cầu kèm giá/ngày vẫn phân tích và áp dụng đủ bộ lọc. Đổi miền bằng “còn miền Bắc thì sao” thay điểm đến cũ nhưng giữ ngân sách/ngày/số khách; yêu cầu mới bắt đầu lại bộ lọc.

Tên tỉnh/thành sau sáp nhập và tên cũ nằm tại `packages/shared/src/locations/vietnam-provinces.json` (34 đơn vị), tên miền/biến thể tại `vietnam-regions.json` cùng thư mục. API, Python và công cụ import địa điểm đọc cùng nguồn này; không giữ thêm danh sách tỉnh theo miền trong `app/core/constants.py`. Ví dụ Quảng Nam → Đà Nẵng, Bình Dương → Hồ Chí Minh, Kiên Giang → An Giang; Đà Lạt/Hội An/Phú Quốc vẫn là địa danh du lịch riêng. Tên cũ chỉ phục vụ tìm kiếm; context và nhãn tỉnh/thành dùng tên hiện hành. Nếu catalog còn nút tỉnh cũ, API nối về tỉnh hiện hành khi lọc miền, không sửa dữ liệu tour. Khi triển khai AI riêng, phải mang theo hai JSON dùng chung ở đường dẫn trên. Danh sách được đối chiếu [Nghị quyết 202/2025/QH15](https://baochinhphu.vn/nghi-quyet-cua-quoc-hoi-ve-sap-xep-don-vi-hanh-chinh-cap-tinh-102250612191145158.htm).

Web giữ tối đa 40 lượt trong `sessionStorage`, tách theo tài khoản và phiên khách. Đổi tài khoản hoặc bấm icon làm mới cạnh nút thu nhỏ sẽ bắt đầu cuộc trò chuyện mới và hủy request đang chạy; ảnh preview được giải phóng khi không còn dùng. Định dạng đậm được render bằng React, không thực thi HTML do mô hình trả về. Bộ chọn hình thức tư vấn trên tiêu đề chuyển giữa AI và chat nhân viên.

## So sánh tour

Website dùng `POST /ai/compare-tours` của NestJS để đối chiếu 2–4 tour. Bảng giá, ngày đi, phương tiện, lưu trú, ăn uống, điểm nhấn và chính sách được tạo trực tiếp từ catalog. Giá dùng cùng nghiệp vụ booking; không có lịch hợp lệ thì chỉ hiển thị giá tham khảo hoặc yêu cầu xác nhận giá.

`POST /internal/compare-tours` nhận dữ liệu đã chuẩn hóa và mức chênh do NestJS tính. `app/modules/comparison/prompts.py` định nghĩa prompt; `analysis_service.py` gọi mô hình với schema `TourCompareAnalysis` và kiểm tra đủ đúng mã tour. AI chỉ bổ sung tóm tắt, gợi ý theo nhu cầu, ưu điểm và điểm cần cân nhắc. Không tự dựng lại bảng hoặc suy luận chất lượng dịch vụ từ giá. Lưu trú và ăn uống là hai trường riêng; dữ liệu thiếu phải được nêu rõ.

Luồng này dùng chung token và giới hạn đồng thời với chatbot. Timeout provider 12 giây, NestJS chờ 15 giây. Nếu AI không khả dụng hoặc trả dữ liệu không hợp lệ, NestJS giữ bảng và nhận xét từ catalog. Web hiển thị bảng trước rồi bổ sung nhận xét, có nhãn nguồn tương ứng. Chỉ nhận xét được cache theo nội dung tour trong 5 phút; dữ liệu giá/lịch luôn được đọc lại.

Route cũ `POST /api/tours/compare` được giữ tương thích, không phải luồng so sánh của website hiện tại.

## Cấu hình

Dùng `.env` ở gốc repository:

| Biến | Mục đích |
| --- | --- |
| `AI_SERVICE_URL` | Địa chỉ FastAPI để NestJS gọi, ví dụ `http://127.0.0.1:8000` |
| `AI_SERVICE_TOKEN` | Token riêng dùng chung giữa hai dịch vụ; không dùng tiền tố `NEXT_PUBLIC_` |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_CHAT_MODEL` | Provider tương thích OpenAI |
| `AI_MAX_CONCURRENT_REQUESTS` | Số tác vụ AI đồng thời mỗi process, mặc định 8 |
| `OPENAI_EMBEDDING_MODEL`, `AI_INDEX_TTL_SECONDS` | Mô hình embedding và thời gian làm mới index RAG, mặc định 300 giây |

Phân tích ý định có timeout 40 giây, NestJS chờ tối đa 50 giây. Web chờ tối đa 55 giây cho câu hỏi văn bản và 90 giây cho ảnh kèm phân tích bộ lọc. Token nội bộ sai/thiếu trả 401; đầy công suất trả 429; lỗi provider/JSON trả thông báo 503 chung, không đưa nội dung lỗi upstream ra khách.

## Nhánh RAG tương thích

`POST /api/chat` vẫn được giữ cho caller cũ, được đánh dấu deprecated và yêu cầu `Authorization: Bearer <AI_SERVICE_TOKEN>`. Website hiện dùng luồng NestJS phía trên. Không nối frontend mới trực tiếp vào route này vì nghiệp vụ tài khoản/voucher thuộc NestJS.

Nhánh tương thích dùng prompt cùng module, lọc theo số khách/ngày đi/ngân sách trước khi xếp hạng. Khi không có kết quả phù hợp, không tự trả tour khác điều kiện. Cache vector được ghi thay thế qua file tạm và tái sử dụng embedding đã lưu khi xây FAISS; không gọi embedding lại chỉ để nạp cache. FAISS không khả dụng thì dùng tìm kiếm L2 trên vector đã có.

`app/core/constants.py` chỉ còn biến thể tên cho caller cũ, sinh tên tỉnh/miền từ danh mục dùng chung. `app/search/catalog.py` lấy các cấp cha của điểm đến bằng truy vấn đệ quy; tìm miền chỉ đối chiếu `region_names` của catalog, không dùng từ trong tên tour hay danh sách tỉnh viết tay.

## Kiểm thử

Chạy từ gốc:

```powershell
npm run test:chatbot
npm run test:comparison
npm run typecheck --workspace=api
npm run typecheck --workspace=web
npm run test --workspace=ai
```

Test chatbot dùng dữ liệu giả và mock provider, không cần gọi API AI hoặc database thật. Chúng kiểm tra chuyển yêu cầu mới, bổ sung ngân sách/số khách, chọn tour bằng vị trí, lịch phù hợp ở trang sau, bộ lọc ảnh, giá thiếu, validation, lưu lịch sử, render an toàn và cache embedding. Kiểm thử tích hợp với provider và database triển khai cần cấu hình môi trường thực tế riêng.

### Đánh giá prompt với câu hỏi mẫu

`tests/fixtures/chatbot_intents.json` có 20 tình huống với trường kết quả mong đợi: viết tắt, bỏ ngân sách cũ, sửa bộ lọc, thêm khách, nhóm gia đình, visa/voucher, giới hạn giá, ngày đi và miền đến/khởi hành. Chạy từ `apps/ai`:

```powershell
.\.venv\Scripts\python.exe -m app.scripts.evaluate_chatbot --limit 20
```

Lệnh mặc định chỉ kiểm tra cấu trúc dữ liệu, không gọi provider. Thêm `--live` để gửi prompt và câu hỏi mẫu tới dịch vụ `OPENAI_BASE_URL` đã cấu hình; evaluator so sánh các trường quan trọng, giới hạn 2 request đồng thời và không truy cập database. `--prompt-file` cho phép đánh giá một bản prompt khác để so sánh. Kết quả kiểm thử cục bộ không thay thế kết quả đánh giá bằng mô hình thật.


## Train lại mô hình nhận dạng địa điểm

Dữ liệu đặt ở `dataset/` tại gốc repository, mỗi thư mục con là một `class_key`. Cấu hình tên hiển thị tại `apps/ai/training/landmarks.json` hiện có 20 địa điểm. Khi thêm địa điểm mới, thêm tên vào file này và tỉnh/thành, aliases vào `LANDMARK_CITY_MAP` trong `app/modules/vision/landmark_model.py` để chatbot tìm tour đúng khu vực.

Cấu trúc mặc định từ lần cấu hình ngày 07/12/2026:

```text
dataset/
  ben_thanh_market/
    train/
    test/
  golden_bridge/
    train/
    test/
  ...
```

Thư mục `test/` của từng địa điểm được giữ riêng để đánh giá cuối cùng. Chỉ các ảnh hợp lệ, độc lập trong `train/` được chia cố định theo seed và từng lớp: **75% train, 12,5% validation, 12,5% calibration**; số ảnh được làm tròn ở từng lớp. Tên file cũ có `_train_` hoặc `_test_` không quyết định tập nữa, thư mục chứa ảnh mới là nguồn quyết định. Không tự chuyển ảnh từ `train/` sang bổ sung `test/`. Mọi lớp cần có ảnh test và ít nhất 3 ảnh train độc lập.

Chạy từ gốc repository:

```powershell
# Chỉ đọc, kiểm tra ảnh và cách chia dữ liệu; không train hoặc ghi model.
npm run ai:dataset:check

# Train, xuất bộ model mới; model đang phục vụ giữ nguyên.
npm run ai:train

# Train rồi chọn bộ model vừa xuất để AI nạp sau khi khởi động lại.
npm run ai:train -- --activate

# Tùy chỉnh cho CPU hoặc GPU (CUDA cần bản PyTorch hỗ trợ CUDA).
npm run ai:train -- --device cpu --epochs 30 --fine-tune-epochs 10
npm run ai:train -- --device cuda --batch-size 16 --activate

# Chọn lại một bộ đã train, hoặc quay về bộ model cũ.
npm run ai:train -- --activate-bundle apps/ai/models/runs/<ten-lan-train>
npm run ai:train -- --activate-bundle apps/ai/models/resnet50-landmarks15-v2
```

Nếu chưa cài môi trường AI: `npm run setup --workspace=ai`. Lệnh train không gọi OpenAI hay database. **Mặc định khởi tạo mới từ `ResNet50_Weights.IMAGENET1K_V2` của torchvision**, tạo đầu phân loại địa điểm mới; không nạp checkpoint địa điểm đã train trước đó và không đọc manifest của model đang phục vụ. Trọng số ImageNet được tải lần đầu rồi cache tại `apps/ai/models/.torch-cache/checkpoints/`, được Git bỏ qua. Cần Internet ở lần tải đầu; không tự chuyển sang model địa điểm cũ nếu tải thất bại. `npm run ai:dataset:check` chỉ kiểm tra ảnh và cách chia, không tải trọng số.

Giai đoạn đầu chỉ train đầu phân loại bằng feature đã cache; giai đoạn sau fine-tune `layer4` và đầu phân loại. Chọn checkpoint theo macro F1 của validation, có early stopping. Mặc định tự chọn CUDA nếu PyTorch nhận GPU, nếu không dùng CPU. Các file model cũ và lựa chọn model đang phục vụ được giữ nguyên cho đến khi dùng `--activate` hoặc `--activate-bundle`.

`--init imagenet` và `--split-mode folders` là mặc định. `--init random` chỉ dành cho kiểm tra pipeline. `--dataset`, `--classes`, `--output` nhận đường dẫn tuyệt đối hoặc tương đối từ gốc repo. `--output` phải là thư mục chưa tồn tại để không ghi đè lần train trước.

Bộ chia đọc được JPEG/PNG/WebP, kiểm tra ảnh bằng cùng decoder với API. Trong `train/`, ảnh lỗi được ghi lý do loại, ảnh trùng được gom theo SHA256/pHash trước khi chia để không lọt sang nhiều tập; nhóm khác nhãn bị loại. Nếu ảnh lỗi hoặc nhóm trùng/gần trùng chạm vào `test/`, lệnh dừng và chỉ rõ đường dẫn để bạn sửa dữ liệu, không âm thầm bớt ảnh test hoặc đẩy ảnh train sang test. Dry-run in tổng số và số ảnh từng lớp/từng tập cùng danh sách ảnh lỗi; manifest ghi chi tiết lý do loại từng ảnh. Bộ chia không di chuyển hay xóa file gốc.

Luồng cũ chỉ còn dùng khi chọn rõ `--split-mode legacy`. Nếu cần tiếp tục một checkpoint địa điểm cũ, phải dùng cả `--split-mode legacy --init bundle`, có thể thêm `--initial-bundle <duong-dan>`; luồng này giữ split và những ảnh đã loại trong manifest nguồn khi hash còn khớp, kể cả ảnh đổi tên. Không dùng luồng legacy để đánh giá bộ test vừa chia lại. `--init bundle` bị từ chối trong chế độ thư mục mới để tránh dùng các ảnh checkpoint cũ từng học làm test.

Mỗi lần train xuất riêng vào `apps/ai/models/runs/<thoi-gian>-<id>/`: checkpoint, classes, preprocessing, cấu hình train, manifest, history, gallery chỉ từ tập train, calibration chỉ từ tập calibration, thresholds chỉ từ validation và metrics chỉ trên test. Bundle được nạp và thử dự đoán bằng `LandmarkPredictor` trước khi ghi `complete.json`. `--activate` chỉ cập nhật `models/active_model.json` sau khi bộ model được kiểm tra thành công; khởi động lại dịch vụ AI để dùng model mới. Các lần train và lựa chọn model cục bộ được Git bỏ qua.

`AI_VISION_BUNDLE` trong `.env` có thể chỉ định bundle riêng (đường dẫn tương đối từ gốc repo hoặc tuyệt đối), ưu tiên hơn `active_model.json`; để trống nếu muốn dùng model được chọn bằng lệnh activate. Nếu chưa chọn, AI dùng bundle 15 địa danh có sẵn. Checksum được kiểm tra cùng bộ, không chép riêng `best_model.pth` vào model cũ. Metrics là kết quả nhận dạng trong các lớp đã biết; chưa có bộ OOD độc lập nên vẫn giữ `ood_validated=false` và cơ chế fallback OpenAI hiện tại.

Kiểm thử pipeline train/xuất/nạp/activate và nhận diện: `npm run test:vision --workspace=ai`. Kiểm thử train tự động dùng mô hình nhỏ để chạy nhanh; lệnh train thực tế luôn dùng ResNet50.

### Xuất bảng và hình cho báo cáo

Mã xuất báo cáo nằm ở [`model_reports/`](../../model_reports/README.md) tại gốc dự án. Chạy `npm run ai:report:setup` một lần để cài thư viện vẽ, sau đó `npm run ai:report` để xuất Precision, Recall, F1 từng lớp, Macro/Weighted avg, ma trận nhầm lẫn và đường cong huấn luyện. Kết quả gồm trang HTML, bảng CSV và ảnh PNG trong `model_reports/output/<tên-lần-train>/`. Công cụ đọc kết quả lưu của lần train hoàn tất mới nhất, không train lại và không gọi provider. Dùng `--bundle` để chọn chính xác một lần train.

## Bộ lọc nhận diện ảnh (05/12/2026)

ResNet chỉ chấp nhận khi confidence ≥0,80, chênh lệch top-1/top-2 ≥0,20, độ giống gallery đạt ngưỡng riêng từng lớp và lớp gallery khớp top-1. Ngưỡng `models/resnet50-landmarks15-v2/thresholds.json` được lấy từ bundle tương ứng trong dự án `D:\AI`, fit bằng 77 ảnh validation, chưa đánh giá OOD độc lập. Checksum kiểm tra checkpoint, gallery, mapping, calibration và manifest; phải phát hành chúng cùng phiên bản. Không tự giảm ngưỡng nếu bundle không hợp lệ.

Ảnh bị ResNet từ chối được chuyển sang OpenAI Vision. Kết quả phải đúng schema, `identified` là boolean và khi nhận diện phải có tên cùng bằng chứng quan sát trong ảnh. Nội dung cảnh chung chung không đủ để đoán tên. Cơ chế này còn có thể sai; `ood_validated=false` ở cả hai nguồn.

Phản hồi AI có `status=recognized|unknown|uncertain`, `accepted`, `identified`, `source`, `landmark_name`, `confidence`, `resnet_confidence`, `rejection_reasons` và top candidates để chẩn đoán. Chỉ `recognized` với `accepted=true` mới được dùng tìm tour. Khi từ chối: tên và aliases rỗng, source=none. Confidence của kết quả OpenAI hoặc ảnh chưa xác định là null; điểm ResNet được lưu riêng, không đại diện cho kết quả OpenAI. Backend kiểm tra kiểu và tính nhất quán của JSON trước khi sử dụng, không lấy candidates[0] thay kết quả bị từ chối.

Giữ tuyến ảnh → NestJS `/ai/chat/image` → AI `/internal/vision/recognize`; frontend tiếp tục hiển thị phản hồi chatbot và không cần tự diễn giải ứng viên. Phần decode/inference chạy trong threadpool để tránh chặn event loop của chatbot. Khởi động lại AI và API sau khi cập nhật.

Chạy kiểm thử bằng `npm run test:vision` từ gốc repo. Kiểm thử provider dùng mock, không phát sinh gọi API trả phí. Các ca kiểm tra gồm ảnh đồng nhất với model thật, ảnh địa điểm known khi dữ liệu nguồn còn trên máy, ảnh lạ có softmax cao, nhánh fallback, JSON sai kiểu, provider thiếu key/lỗi và việc backend không tìm tour khi bị từ chối.

Số liệu bộ lọc tại dự án nguồn: chấp nhận 121/150 ảnh test, đúng 121 trong tập đó; từ chối 29 ảnh, gồm 21 ảnh vốn phân loại đúng. Đây là số liệu của ResNet kèm bộ lọc, không phải kết quả đo toàn bộ luồng OpenAI + tìm tour. Để đánh giá toàn luồng, cần bộ ảnh known và OOD độc lập (đặc biệt các cầu khác và cảnh không có địa danh), đo chấp nhận nhầm, coverage, thời gian và số lần gọi fallback. Không chỉnh ngưỡng theo OOD-test đã xem.


## Thử trang phục ảo

Luồng thử đồ chạy CatVTON trước, sau đó gửi cùng lúc ảnh CatVTON, ảnh người và ảnh trang phục tới `POST /images/edits`. `OPENAI_TRYON_MODEL` (hoặc `AI_TRYON_MODEL`) mặc định là `gpt-image-2.6-sunburst`; `OPENAI_TRYON_SIZE` (hoặc `AI_TRYON_SIZE`) mặc định `1024x1024`. Độ phân giải là cấu hình riêng, không thêm `-4k` vào tên model. Chọn kích thước được provider/model hỗ trợ.

Cần cấu hình `CATVTON_API_URL`, `OPENAI_API_KEY` và `OPENAI_BASE_URL`. Nếu bước tinh chỉnh lỗi hoặc thiếu key, trả ảnh CatVTON và thông báo chưa tinh chỉnh; không tự tạo ảnh chỉ từ prompt hoặc bỏ bớt ảnh tham chiếu. Khởi động lại dịch vụ AI để nạp cấu hình mới.

### Tác vụ nền và thời gian chờ

Web gọi `POST /ai/virtual-tryon/jobs` (NestJS), nhận HTTP 202 với `jobId` rồi gọi `GET /ai/virtual-tryon/jobs/:jobId` mỗi 3 giây. Route cũ `POST /ai/virtual-tryon` cũng trả 202 theo contract tác vụ nền, không còn trả ảnh trực tiếp. Các trạng thái: `queued`, `running`, `completed`, `failed`; `stage` cho biết đang chuẩn bị ảnh, ghép trang phục hay tinh chỉnh. Chỉ phản hồi hoàn tất mới có `resultImageUrl`.

NestJS chuyển tiếp sang FastAPI `POST /api/try-on/jobs` và `GET /api/try-on/jobs/{job_id}`, timeout từng HTTP request 15 giây. Các route thử đồ của FastAPI yêu cầu `AI_SERVICE_TOKEN` giống NestJS. Mã tác vụ là chuỗi ngẫu nhiên không thể liệt kê; với khách chưa đăng nhập, ai có mã này có thể lấy kết quả, vì vậy không chia sẻ mã. Phản hồi NestJS dùng `Cache-Control: no-store`.

AI gọi Colab `POST /try-on/jobs` qua Cloudflare để nhận mã tác vụ, rồi hỏi trạng thái bằng các GET ngắn. Không tự gọi lại POST khi lỗi và không fallback sang `/try-on` đồng bộ. Notebook cũ chưa có endpoint mới sẽ không chạy được luồng này: **mở `JourniTrip_Virtual_Try_On.ipynb`, chạy lại Mục 7 rồi dừng/khởi động lại server và tunnel ở Mục 8**, cập nhật `CATVTON_API_URL` nếu URL đổi. Mã server độc lập tại `apps/ai/colab/catvton_server.py` được nhúng nguyên văn trong cell Mục 7. Khi sửa phải cập nhật cả hai, test kiểm tra chúng giống nhau. Colab chạy inference trên một worker thread, xử lý từng tác vụ một, nên GPU bận không chặn endpoint hỏi trạng thái.

| Cấu hình | Mặc định | Phạm vi |
| --- | --- | --- |
| `TRYON_JOB_TIMEOUT_SECONDS` | 600 | Tổng thời gian tác vụ AI, gồm thời gian chờ hàng đợi |
| `CATVTON_TIMEOUT_SECONDS` | 300 | Tổng thời gian gửi và đợi tác vụ CatVTON |
| `OPENAI_TRYON_TIMEOUT_SECONDS` | 240 | Timeout mạng khi tinh chỉnh ảnh; tổng tác vụ vẫn bị giới hạn 600 giây |
| `TRYON_MAX_CONCURRENT_JOBS` | 2 | Tác vụ AI xử lý đồng thời mỗi process |
| `TRYON_MAX_JOBS` | 16 | Số tác vụ đang chờ/chạy và kết quả giữ trong bộ nhớ |
| `TRYON_JOB_TTL_SECONDS` | 1800 | Thời gian giữ kết quả sau khi xong; có thể loại kết quả cũ sớm hơn khi đầy |

Web lưu riêng mã tác vụ và hạn lưu trong `sessionStorage`, không lưu ảnh gốc tại đây. Tải lại cùng tab sẽ tiếp tục hỏi tác vụ cũ. Rời trang ngừng polling, tác vụ server tiếp tục. Lỗi mạng GET được thử lại tối đa 5 lần liên tiếp; có thể bấm tiếp tục kiểm tra mà không tạo lại ảnh. Khi quá hạn hoặc bị mất tác vụ, bỏ theo dõi để tạo yêu cầu khác. Không tự gửi lại POST khi không rõ kết quả tiếp nhận.

**Giới hạn triển khai:** hàng đợi và kết quả hiện ở RAM của FastAPI/Colab, chạy một process cho mỗi dịch vụ (không tăng `uvicorn --workers`). Tác vụ mất khi server/Colab khởi động lại, không bền vững qua restart và không chia sẻ giữa replica. Colab giữ tối đa 8 tác vụ/kết quả, một GPU worker; việc huỷ chờ phía AI không cưỡng chế dừng một lượt GPU đã chạy. Khi cần nhiều replica hoặc phục hồi qua restart, chuyển hàng đợi/kết quả sang kho dùng chung và worker riêng. Log lịch sử ở NestJS được cập nhật khi client lấy trạng thái cuối; nếu client không quay lại thì log có thể còn pending.

Khởi động lại AI/API/web sau cập nhật. Kiểm thử không gọi provider hoặc GPU thật: chạy `npm run test:tryon` từ gốc. Trên Windows trong sandbox, event loop asyncio cần quyền loopback nội bộ để chạy các test tác vụ nền.
