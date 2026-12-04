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
